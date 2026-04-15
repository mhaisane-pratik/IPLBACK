CREATE DATABASE IF NOT EXISTS ipl_auction;
USE ipl_auction;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'team_owner') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  short_code VARCHAR(10) NOT NULL UNIQUE,
  logo_url VARCHAR(255),
  owner_user_id INT,
  purse_total DECIMAL(10,2) NOT NULL DEFAULT 90.00,
  purse_remaining DECIMAL(10,2) NOT NULL DEFAULT 90.00,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_teams_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  role ENUM('batsman', 'bowler', 'all_rounder', 'wicket_keeper') NOT NULL,
  base_price DECIMAL(10,2) NOT NULL,
  photo_url VARCHAR(500),
  added_by_user_id INT,
  nationality VARCHAR(60) DEFAULT 'India',
  rating DECIMAL(4,2) DEFAULT 0.00,
  status ENUM('available', 'sold', 'unsold') NOT NULL DEFAULT 'available',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_players_added_by FOREIGN KEY (added_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS auction_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  status ENUM('idle', 'running', 'paused', 'completed') NOT NULL DEFAULT 'idle',
  current_player_id INT,
  started_at DATETIME,
  ended_at DATETIME,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_auction_current_player FOREIGN KEY (current_player_id) REFERENCES players(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS bids (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_id INT NOT NULL,
  player_id INT NOT NULL,
  team_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bids_session FOREIGN KEY (session_id) REFERENCES auction_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_bids_player FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  CONSTRAINT fk_bids_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_id INT NOT NULL,
  player_id INT NOT NULL,
  team_id INT,
  sold_price DECIMAL(10,2),
  sale_status ENUM('sold', 'unsold') NOT NULL,
  sold_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sales_session FOREIGN KEY (session_id) REFERENCES auction_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_sales_player FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  CONSTRAINT fk_sales_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS auto_bid_rules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  team_id INT NOT NULL UNIQUE,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  max_bid DECIMAL(10,2) NOT NULL,
  increment_by DECIMAL(10,2) NOT NULL DEFAULT 0.10,
  created_by_user_id INT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_auto_bid_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT fk_auto_bid_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id VARCHAR(120) NOT NULL,
  user_id INT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

ALTER TABLE players ADD COLUMN IF NOT EXISTS photo_url VARCHAR(500);
ALTER TABLE players ADD COLUMN IF NOT EXISTS added_by_user_id INT NULL;
