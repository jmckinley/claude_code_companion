-- Initial Database Schema for Claude Code Companion Relay
-- SQLite (D1) database

-- User profiles (synced from Supabase)
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,

  -- Subscription info (synced from Stripe)
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  stripe_subscription_item_id TEXT, -- For usage metering
  tier TEXT DEFAULT 'free' CHECK(tier IN ('free', 'pro', 'team')),
  status TEXT DEFAULT 'active' CHECK(status IN ('active', 'trialing', 'past_due', 'cancelled')),
  seats INTEGER DEFAULT 1,

  -- Usage limits for free tier
  sessions_this_month INTEGER DEFAULT 0,
  sessions_limit INTEGER DEFAULT 3,
  last_usage_reset DATE DEFAULT CURRENT_DATE,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_profiles_email ON user_profiles(email);
CREATE INDEX idx_user_profiles_stripe_customer ON user_profiles(stripe_customer_id);

-- Devices (computers running Companion daemon)
CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  device_type TEXT DEFAULT 'desktop', -- 'desktop', 'server', 'laptop'
  os TEXT, -- 'macos', 'linux', 'windows'
  last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES user_profiles(user_id) ON DELETE CASCADE
);

CREATE INDEX idx_devices_user_id ON devices(user_id);
CREATE INDEX idx_devices_last_seen ON devices(last_seen);

-- Pairing codes (for device authentication)
CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  used INTEGER DEFAULT 0,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES user_profiles(user_id) ON DELETE CASCADE
);

CREATE INDEX idx_pairing_codes_user_id ON pairing_codes(user_id);
CREATE INDEX idx_pairing_codes_expires_at ON pairing_codes(expires_at);

-- Sessions (Claude Code sessions)
CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  status TEXT DEFAULT 'active' CHECK(status IN ('active', 'paused', 'stopped')),
  recording INTEGER DEFAULT 1, -- Boolean: 0 or 1
  cost_so_far REAL DEFAULT 0.0,
  tokens_used INTEGER DEFAULT 0,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  stopped_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  FOREIGN KEY (device_id) REFERENCES devices(device_id) ON DELETE CASCADE
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_device_id ON sessions(device_id);
CREATE INDEX idx_sessions_started_at ON sessions(started_at DESC);
CREATE INDEX idx_sessions_status ON sessions(status);

-- File uploads
CREATE TABLE IF NOT EXISTS uploads (
  file_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  r2_key TEXT NOT NULL, -- Key in R2 bucket
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
);

CREATE INDEX idx_uploads_user_id ON uploads(user_id);
CREATE INDEX idx_uploads_session_id ON uploads(session_id);
CREATE INDEX idx_uploads_created_at ON uploads(created_at DESC);

-- Rate limits (for anti-abuse)
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY, -- Format: "ratelimit:{userId}:{minuteKey}"
  count INTEGER DEFAULT 1,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_rate_limits_expires_at ON rate_limits(expires_at);

-- Cleanup expired rate limits periodically
-- (Will be triggered via cron or manually)

-- Cost tracking (for detailed analytics)
CREATE TABLE IF NOT EXISTS cost_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  cost REAL NOT NULL,
  tokens INTEGER NOT NULL,
  event_type TEXT DEFAULT 'usage', -- 'usage', 'threshold', 'alert'
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
);

CREATE INDEX idx_cost_events_user_id ON cost_events(user_id);
CREATE INDEX idx_cost_events_session_id ON cost_events(session_id);
CREATE INDEX idx_cost_events_timestamp ON cost_events(timestamp DESC);

-- Alerts (for notifications)
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT,
  alert_type TEXT NOT NULL, -- 'question', 'error', 'completion', 'cost_threshold'
  alert_data TEXT, -- JSON
  sent INTEGER DEFAULT 0, -- Boolean: 0 or 1
  read INTEGER DEFAULT 0, -- Boolean: 0 or 1
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE
);

CREATE INDEX idx_alerts_user_id ON alerts(user_id);
CREATE INDEX idx_alerts_session_id ON alerts(session_id);
CREATE INDEX idx_alerts_sent ON alerts(sent);
CREATE INDEX idx_alerts_created_at ON alerts(created_at DESC);
