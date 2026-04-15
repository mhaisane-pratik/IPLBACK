import { Server } from 'socket.io';
import pool from '../config/db';

type AuctionStatus = 'idle' | 'running' | 'paused' | 'completed';

interface BidState {
  teamId: number;
  teamName: string;
  amount: number;
}

interface AuctionState {
  sessionId: number | null;
  status: AuctionStatus;
  currentPlayer: null | {
    id: number;
    name: string;
    role: string;
    basePrice: number;
    photoUrl?: string | null;
    nationality: string;
    rating: number;
  };
  highestBid: BidState | null;
  timerSeconds: number;
}

const DEFAULT_TIMER = 30;
const MIN_INCREMENT = 0.1;
const MAX_AUTO_BID_STEPS = 30;

class AuctionEngine {
  private io: Server;

  private timerRef: NodeJS.Timeout | null = null;

  private state: AuctionState = {
    sessionId: null,
    status: 'idle',
    currentPlayer: null,
    highestBid: null,
    timerSeconds: DEFAULT_TIMER,
  };

  constructor(io: Server) {
    this.io = io;
  }

  public getState() {
    return this.state;
  }

  private emitState() {
    this.io.emit('auction:state', this.state);
  }

  private resetTimer() {
    if (this.timerRef) {
      clearInterval(this.timerRef);
    }

    this.state.timerSeconds = DEFAULT_TIMER;

    this.timerRef = setInterval(() => {
      if (this.state.status !== 'running') {
        return;
      }

      this.state.timerSeconds -= 1;
      this.emitState();

      if (this.state.timerSeconds <= 0) {
        this.finalizeCurrentPlayer().catch(() => {
          // Prevent interval crash; API route can report errors in detail.
        });
      }
    }, 1000);
  }

  private async getOrCreateSessionId() {
    if (this.state.sessionId) {
      return this.state.sessionId;
    }

    const [result] = await pool.query(
      'INSERT INTO auction_sessions (status, started_at) VALUES (?, NOW())',
      ['running'],
    );

    const sessionId = (result as any).insertId as number;
    this.state.sessionId = sessionId;
    return sessionId;
  }

  private async pickNextAvailablePlayer() {
    const [rows] = await pool.query(
      "SELECT id, name, role, base_price, photo_url, nationality, rating FROM players WHERE status = 'available' ORDER BY id ASC LIMIT 1",
    );

    if ((rows as any[]).length === 0) {
      return null;
    }

    const player = (rows as any[])[0];

    return {
      id: Number(player.id),
      name: String(player.name),
      role: String(player.role),
      basePrice: Number(player.base_price),
      photoUrl: player.photo_url ? String(player.photo_url) : null,
      nationality: String(player.nationality || 'India'),
      rating: Number(player.rating || 0),
    };
  }

  private async markSale(saleStatus: 'sold' | 'unsold') {
    if (!this.state.currentPlayer || !this.state.sessionId) {
      return;
    }

    const currentPlayerId = this.state.currentPlayer.id;
    const highestBid = this.state.highestBid;

    if (saleStatus === 'sold' && highestBid) {
      await pool.query('UPDATE players SET status = ? WHERE id = ?', ['sold', currentPlayerId]);
      await pool.query('UPDATE teams SET purse_remaining = purse_remaining - ? WHERE id = ?', [
        highestBid.amount,
        highestBid.teamId,
      ]);

      await pool.query(
        'INSERT INTO player_sales (session_id, player_id, team_id, sold_price, sale_status) VALUES (?, ?, ?, ?, ?)',
        [this.state.sessionId, currentPlayerId, highestBid.teamId, highestBid.amount, 'sold'],
      );

      this.io.emit('auction:notification', {
        type: 'sold',
        message: `${this.state.currentPlayer.name} sold to ${highestBid.teamName} for ${highestBid.amount.toFixed(2)} Cr`,
        sound: 'sold',
        teamId: highestBid.teamId,
        teamName: highestBid.teamName,
        amount: highestBid.amount,
      });
      return;
    }

    await pool.query('UPDATE players SET status = ? WHERE id = ?', ['unsold', currentPlayerId]);
    await pool.query(
      'INSERT INTO player_sales (session_id, player_id, sale_status) VALUES (?, ?, ?)',
      [this.state.sessionId, currentPlayerId, 'unsold'],
    );

    this.io.emit('auction:notification', {
      type: 'unsold',
      message: `${this.state.currentPlayer.name} marked unsold.`,
      sound: 'unsold',
    });
  }

  private async applyBid(teamId: number, teamName: string, amount: number, isAutoBid = false) {
    if (!this.state.currentPlayer || !this.state.sessionId) {
      throw new Error('No active player in auction.');
    }

    this.state.highestBid = {
      teamId,
      teamName,
      amount,
    };

    await pool.query('INSERT INTO bids (session_id, player_id, team_id, amount) VALUES (?, ?, ?, ?)', [
      this.state.sessionId,
      this.state.currentPlayer.id,
      teamId,
      amount,
    ]);

    this.state.timerSeconds = DEFAULT_TIMER;
    this.io.emit('auction:notification', {
      type: isAutoBid ? 'auto_bid' : 'bid',
      message: `${isAutoBid ? 'Auto-bid' : 'New bid'} ${amount.toFixed(2)} Cr by ${teamName}`,
      sound: 'bid',
      teamId,
      teamName,
      amount,
    });

    this.emitState();
  }

  private async runAutoBidSequence(lastBidTeamId: number) {
    for (let step = 0; step < MAX_AUTO_BID_STEPS; step += 1) {
      if (!this.state.currentPlayer || this.state.status !== 'running') {
        return;
      }

      const nextRequiredBid = Number((this.state.highestBid?.amount || this.state.currentPlayer.basePrice) + MIN_INCREMENT);

      const [rows] = await pool.query(
        `SELECT abr.team_id, abr.max_bid, abr.increment_by, t.name, t.purse_remaining
         FROM auto_bid_rules abr
         JOIN teams t ON t.id = abr.team_id
         WHERE abr.is_enabled = 1
           AND abr.max_bid >= ?
           AND t.purse_remaining >= ?
           AND abr.team_id <> ?
         ORDER BY abr.max_bid DESC, abr.increment_by DESC
         LIMIT 1`,
        [nextRequiredBid, nextRequiredBid, lastBidTeamId],
      );

      if ((rows as any[]).length === 0) {
        return;
      }

      const rule = (rows as any[])[0];
      const incrementBy = Number(rule.increment_by || MIN_INCREMENT);
      const candidateBid = Number(((this.state.highestBid?.amount || this.state.currentPlayer.basePrice) + incrementBy).toFixed(2));
      const maxBid = Number(rule.max_bid);

      if (candidateBid > maxBid) {
        return;
      }

      await this.applyBid(Number(rule.team_id), String(rule.name), candidateBid, true);
      lastBidTeamId = Number(rule.team_id);
    }
  }

  private async validateBidRules(teamId: number, amount: number, userId?: number) {
    const [teamRows] = await pool.query(
      `SELECT
        t.id,
        t.name,
        t.owner_user_id,
        t.purse_remaining,
        (
          SELECT COUNT(*)
          FROM player_sales ps
          WHERE ps.team_id = t.id AND ps.sale_status = 'sold'
        ) AS squad_count,
        (
          SELECT COUNT(*)
          FROM player_sales ps
          JOIN players p ON p.id = ps.player_id
          WHERE ps.team_id = t.id
            AND ps.sale_status = 'sold'
            AND LOWER(COALESCE(p.nationality, 'india')) <> 'india'
        ) AS overseas_count
      FROM teams t
      WHERE t.id = ?
      LIMIT 1`,
      [teamId],
    );

    if ((teamRows as any[]).length === 0) {
      throw new Error('Team not found.');
    }

    const team = (teamRows as any[])[0];

    if (userId && team.owner_user_id && Number(team.owner_user_id) !== userId) {
      throw new Error('You can bid only for your own team.');
    }

    if (Number(team.purse_remaining) < amount) {
      throw new Error('Insufficient purse balance for this bid.');
    }

    const squadCount = Number(team.squad_count || 0);
    if (squadCount >= 25) {
      throw new Error('Bid blocked: team already has maximum 25 players.');
    }

    const isCurrentPlayerOverseas =
      this.state.currentPlayer &&
      String(this.state.currentPlayer.nationality || 'India').toLowerCase() !== 'india';
    const overseasCount = Number(team.overseas_count || 0);

    if (isCurrentPlayerOverseas && overseasCount >= 8) {
      throw new Error('Bid blocked: team already has maximum 8 overseas players.');
    }

    return {
      id: Number(team.id),
      name: String(team.name),
    };
  }

  public async startAuction() {
    if (this.state.status === 'running') {
      return this.state;
    }

    await this.getOrCreateSessionId();

    if (!this.state.currentPlayer) {
      const nextPlayer = await this.pickNextAvailablePlayer();
      this.state.currentPlayer = nextPlayer;
      this.state.highestBid = null;

      if (this.state.sessionId) {
        await pool.query('UPDATE auction_sessions SET current_player_id = ?, status = ? WHERE id = ?', [
          nextPlayer?.id || null,
          'running',
          this.state.sessionId,
        ]);
      }
    }

    if (!this.state.currentPlayer) {
      this.state.status = 'completed';
      this.emitState();
      return this.state;
    }

    this.state.status = 'running';
    this.resetTimer();
    this.emitState();
    return this.state;
  }

  public pauseAuction() {
    if (this.state.status !== 'running') {
      return this.state;
    }

    this.state.status = 'paused';
    this.emitState();
    return this.state;
  }

  public resumeAuction() {
    if (this.state.status !== 'paused') {
      return this.state;
    }

    this.state.status = 'running';
    this.emitState();
    return this.state;
  }

  public async placeBid(teamId: number, amount: number, userId?: number) {
    if (!this.state.currentPlayer || this.state.status !== 'running' || !this.state.sessionId) {
      throw new Error('Auction is not in active state.');
    }

    const currentMin = this.state.highestBid
      ? this.state.highestBid.amount + MIN_INCREMENT
      : this.state.currentPlayer.basePrice;

    if (amount < currentMin) {
      throw new Error(`Bid must be at least ${currentMin.toFixed(2)} Cr`);
    }

    const team = await this.validateBidRules(teamId, amount, userId);

    await this.applyBid(Number(team.id), String(team.name), amount, false);
    await this.runAutoBidSequence(Number(team.id));
    return this.state;
  }

  public async hammerSold() {
    if (!this.state.currentPlayer) {
      throw new Error('No active player to hammer sold.');
    }

    if (!this.state.highestBid) {
      throw new Error('Cannot hammer sold without any valid bid.');
    }

    const nextState = await this.finalizeCurrentPlayer();
    return nextState;
  }

  public async startRecallRound() {
    await pool.query("UPDATE players SET status = 'available' WHERE status = 'unsold'");

    this.state.currentPlayer = null;
    this.state.highestBid = null;
    this.state.timerSeconds = DEFAULT_TIMER;

    this.io.emit('auction:notification', {
      type: 'recall',
      message: 'Recall round started. Unsold pool is now back in auction.',
      sound: 'bid',
    });

    return this.startAuction();
  }

  public async finalizeCurrentPlayer() {
    if (!this.state.currentPlayer) {
      throw new Error('No active player in auction.');
    }

    await this.markSale(this.state.highestBid ? 'sold' : 'unsold');

    const nextPlayer = await this.pickNextAvailablePlayer();
    this.state.currentPlayer = nextPlayer;
    this.state.highestBid = null;
    this.state.timerSeconds = DEFAULT_TIMER;

    if (!nextPlayer) {
      this.state.status = 'completed';
      if (this.timerRef) {
        clearInterval(this.timerRef);
        this.timerRef = null;
      }

      if (this.state.sessionId) {
        await pool.query('UPDATE auction_sessions SET status = ?, ended_at = NOW(), current_player_id = NULL WHERE id = ?', [
          'completed',
          this.state.sessionId,
        ]);
      }

      this.emitState();
      return this.state;
    }

    if (this.state.sessionId) {
      await pool.query('UPDATE auction_sessions SET current_player_id = ?, status = ? WHERE id = ?', [
        nextPlayer.id,
        this.state.status,
        this.state.sessionId,
      ]);
    }

    this.emitState();
    return this.state;
  }
}

export default AuctionEngine;
