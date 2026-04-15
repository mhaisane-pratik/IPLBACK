"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const db_1 = __importDefault(require("../config/db"));
const DEFAULT_TIMER = 30;
const MIN_INCREMENT = 0.1;
const MAX_AUTO_BID_STEPS = 30;
class AuctionEngine {
    constructor(io) {
        this.timerRef = null;
        this.state = {
            sessionId: null,
            status: 'idle',
            currentPlayer: null,
            highestBid: null,
            timerSeconds: DEFAULT_TIMER,
        };
        this.io = io;
    }
    getState() {
        return this.state;
    }
    emitState() {
        this.io.emit('auction:state', this.state);
    }
    resetTimer() {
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
    async getOrCreateSessionId() {
        if (this.state.sessionId) {
            return this.state.sessionId;
        }
        const [result] = await db_1.default.query('INSERT INTO auction_sessions (status, started_at) VALUES (?, NOW())', ['running']);
        const sessionId = result.insertId;
        this.state.sessionId = sessionId;
        return sessionId;
    }
    async pickNextAvailablePlayer() {
        const [rows] = await db_1.default.query("SELECT id, name, role, base_price, photo_url, nationality, rating FROM players WHERE status = 'available' ORDER BY id ASC LIMIT 1");
        if (rows.length === 0) {
            return null;
        }
        const player = rows[0];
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
    async markSale(saleStatus) {
        if (!this.state.currentPlayer || !this.state.sessionId) {
            return;
        }
        const currentPlayerId = this.state.currentPlayer.id;
        const highestBid = this.state.highestBid;
        if (saleStatus === 'sold' && highestBid) {
            await db_1.default.query('UPDATE players SET status = ? WHERE id = ?', ['sold', currentPlayerId]);
            await db_1.default.query('UPDATE teams SET purse_remaining = purse_remaining - ? WHERE id = ?', [
                highestBid.amount,
                highestBid.teamId,
            ]);
            await db_1.default.query('INSERT INTO player_sales (session_id, player_id, team_id, sold_price, sale_status) VALUES (?, ?, ?, ?, ?)', [this.state.sessionId, currentPlayerId, highestBid.teamId, highestBid.amount, 'sold']);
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
        await db_1.default.query('UPDATE players SET status = ? WHERE id = ?', ['unsold', currentPlayerId]);
        await db_1.default.query('INSERT INTO player_sales (session_id, player_id, sale_status) VALUES (?, ?, ?)', [this.state.sessionId, currentPlayerId, 'unsold']);
        this.io.emit('auction:notification', {
            type: 'unsold',
            message: `${this.state.currentPlayer.name} marked unsold.`,
            sound: 'unsold',
        });
    }
    async applyBid(teamId, teamName, amount, isAutoBid = false) {
        if (!this.state.currentPlayer || !this.state.sessionId) {
            throw new Error('No active player in auction.');
        }
        this.state.highestBid = {
            teamId,
            teamName,
            amount,
        };
        await db_1.default.query('INSERT INTO bids (session_id, player_id, team_id, amount) VALUES (?, ?, ?, ?)', [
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
    async runAutoBidSequence(lastBidTeamId) {
        for (let step = 0; step < MAX_AUTO_BID_STEPS; step += 1) {
            if (!this.state.currentPlayer || this.state.status !== 'running') {
                return;
            }
            const nextRequiredBid = Number((this.state.highestBid?.amount || this.state.currentPlayer.basePrice) + MIN_INCREMENT);
            const [rows] = await db_1.default.query(`SELECT abr.team_id, abr.max_bid, abr.increment_by, t.name, t.purse_remaining
         FROM auto_bid_rules abr
         JOIN teams t ON t.id = abr.team_id
         WHERE abr.is_enabled = 1
           AND abr.max_bid >= ?
           AND t.purse_remaining >= ?
           AND abr.team_id <> ?
         ORDER BY abr.max_bid DESC, abr.increment_by DESC
         LIMIT 1`, [nextRequiredBid, nextRequiredBid, lastBidTeamId]);
            if (rows.length === 0) {
                return;
            }
            const rule = rows[0];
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
    async validateBidRules(teamId, amount, userId) {
        const [teamRows] = await db_1.default.query(`SELECT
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
      LIMIT 1`, [teamId]);
        if (teamRows.length === 0) {
            throw new Error('Team not found.');
        }
        const team = teamRows[0];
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
        const isCurrentPlayerOverseas = this.state.currentPlayer &&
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
    async startAuction() {
        if (this.state.status === 'running') {
            return this.state;
        }
        await this.getOrCreateSessionId();
        if (!this.state.currentPlayer) {
            const nextPlayer = await this.pickNextAvailablePlayer();
            this.state.currentPlayer = nextPlayer;
            this.state.highestBid = null;
            if (this.state.sessionId) {
                await db_1.default.query('UPDATE auction_sessions SET current_player_id = ?, status = ? WHERE id = ?', [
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
    pauseAuction() {
        if (this.state.status !== 'running') {
            return this.state;
        }
        this.state.status = 'paused';
        this.emitState();
        return this.state;
    }
    resumeAuction() {
        if (this.state.status !== 'paused') {
            return this.state;
        }
        this.state.status = 'running';
        this.emitState();
        return this.state;
    }
    async placeBid(teamId, amount, userId) {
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
    async hammerSold() {
        if (!this.state.currentPlayer) {
            throw new Error('No active player to hammer sold.');
        }
        if (!this.state.highestBid) {
            throw new Error('Cannot hammer sold without any valid bid.');
        }
        const nextState = await this.finalizeCurrentPlayer();
        return nextState;
    }
    async startRecallRound() {
        await db_1.default.query("UPDATE players SET status = 'available' WHERE status = 'unsold'");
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
    async finalizeCurrentPlayer() {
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
                await db_1.default.query('UPDATE auction_sessions SET status = ?, ended_at = NOW(), current_player_id = NULL WHERE id = ?', [
                    'completed',
                    this.state.sessionId,
                ]);
            }
            this.emitState();
            return this.state;
        }
        if (this.state.sessionId) {
            await db_1.default.query('UPDATE auction_sessions SET current_player_id = ?, status = ? WHERE id = ?', [
                nextPlayer.id,
                this.state.status,
                this.state.sessionId,
            ]);
        }
        this.emitState();
        return this.state;
    }
}
exports.default = AuctionEngine;
//# sourceMappingURL=auctionEngine.js.map