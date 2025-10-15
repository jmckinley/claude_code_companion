# Architecture Overview

## System Design

Claude Code Companion Pro is built as a distributed system with three main components:

### 1. Companion (Go Daemon)
Runs on the developer's machine alongside Claude Code.

**Responsibilities:**
- Manage PTY (pseudo-terminal) for Claude Code process
- Parse stdout for smart alerts (##OPT, errors, questions)
- Establish outbound-only WebSocket connection to Relay
- Record session data for replay
- Handle file uploads with sandboxing
- Git integration (hooks, secret detection)
- Voice command processing (mobile)

**Key Features:**
- Zero inbound ports (reverse connection only)
- Auto-start on system boot (LaunchAgent/systemd)
- Cross-platform (macOS, Linux, Windows)
- Device attestation with Ed25519 keypairs

### 2. Relay (Cloudflare Workers + Durable Objects)
Central control plane running on Cloudflare's edge network.

**Responsibilities:**
- WebSocket hub (multiplex companions ↔ web clients)
- Authentication & authorization (Supabase JWT)
- Session management & state
- Cost tracking & optimization analysis
- Web Push notifications
- Stripe billing integration
- Analytics event collection

**Key Features:**
- Global edge deployment (low latency)
- Durable Objects for stateful WebSocket connections
- D1 for device registry & preferences
- R2 for session recordings & file storage
- Queue for analytics pipeline

### 3. Web PWA (React + Vite)
Progressive Web App for accessing sessions from any device.

**Responsibilities:**
- Terminal UI (xterm.js)
- Authentication (Supabase)
- Multi-session management
- File upload/download
- Cost visualization
- Session replay controls
- Collaboration (multi-user presence)

**Key Features:**
- Mobile-first design
- Offline support
- iOS Files integration
- Web Push for alerts
- Voice commands (speech-to-text)

## Data Flow

### Session Start
```
1. User → Web: Click "Start Session"
2. Web → Relay: POST /api/sessions (JWT auth)
3. Relay → DB: Create session record
4. Relay → Companion: WebSocket message "start_session"
5. Companion → Local: Spawn `claude-code` in PTY
6. Companion → Relay: Session started, stream stdout
7. Relay → Web: Forward stdout via WebSocket
8. Web → xterm.js: Render terminal output
```

### Command Input
```
1. User → Web: Type command in terminal
2. Web → Relay: WebSocket stdin data
3. Relay → Companion: Forward stdin
4. Companion → PTY: Write to claude-code stdin
5. PTY → Companion: stdout/stderr
6. Companion → Relay: Forward output + parse for alerts
7. Relay → Web: Display output
8. Relay → Cost Service: Track tokens used
```

### Smart Alert
```
1. Companion: Detect ##OPT pattern in stdout
2. Companion → Relay: Alert event { type: "question", options: [...] }
3. Relay → Web Push: Send notification to user's devices
4. Relay → WebSocket: Broadcast alert to connected clients
5. Web: Show modal with options
6. User → Web: Select option
7. Web → Relay → Companion: Send selection as stdin
```

## Security Model

### Authentication
- Users authenticate with Supabase (email/password, OAuth, magic links, MFA)
- JWT tokens issued by Supabase (5-minute session, 15-minute user token)
- Companions authenticated via device pairing flow:
  1. User logs into web, gets pairing code
  2. Companion connects with pairing code
  3. Relay issues long-lived device JWT (30 days)
  4. Device JWT stored securely in OS keychain

### Authorization
- JWT scopes: `session:read`, `session:write`, `files:upload`, `billing:manage`
- Free tier: Rate limited (3 sessions/month, max 2 concurrent)
- Pro/Team: Higher limits based on subscription

### Network Security
- All connections TLS 1.3+
- Companion never opens inbound ports
- Certificate pinning for Relay endpoint
- Optional E2EE for session recordings

### Data Security
- Secrets redacted from stdout (regex + ML detection)
- File uploads sandboxed (temp directory, size limits)
- Session recordings encrypted at rest (R2)
- Audit logs for sensitive operations (immutable, D1)

## Scalability

### Capacity Planning
- **Relay**: 10,000 concurrent sessions per Durable Object region
- **WebSocket**: ~50ms added latency (global edge)
- **R2**: Unlimited storage for recordings
- **D1**: 10GB database (100k+ users)

### Performance Targets
- Latency: <100ms (LAN), <300ms (WAN)
- Throughput: 1MB/s per session
- Uptime: 99.9% SLA (Team tier)

### Cost Structure
- Infrastructure: $0.47/user/mo
- Third-party: $1.16/user/mo (Stripe, Supabase)
- **Total COGS: $1.63/user/mo**
- **Gross margin: 95.3%** at $35 ARPU

## Failure Modes

### Companion Crash
- Auto-restart via system service
- Session state preserved in Relay
- Reconnect with exponential backoff

### Relay Unavailable
- Companion queues stdin locally
- Web shows "Reconnecting..." overlay
- Resume from last cursor position

### Network Partition
- Companion detects disconnect
- Pause session recording
- Resume on reconnect with sync

### Data Loss Prevention
- Session recordings streamed to R2 (no local buffer)
- Git commits tracked separately
- File uploads checksummed + retry on failure

## Monitoring & Observability

### Metrics
- Session latency (p50, p95, p99)
- WebSocket connection duration
- Cost per session
- Error rates by component
- API response times

### Alerts
- High error rate (>1%)
- Latency spike (>500ms p95)
- Relay unavailable
- Stripe webhook failures
- Disk space low (Companion)

### Logs
- Structured JSON logs
- Sampling for high-volume events
- Retention: 7 days (dev), 30 days (prod)
- Sensitive data redacted

## Deployment

### Relay
- Deploy: `wrangler deploy`
- Zero-downtime: Cloudflare edge routing
- Rollback: `wrangler rollback`
- Preview: Branch previews for PRs

### Web
- Deploy: Cloudflare Pages
- CDN: Global edge cache
- Atomic deploys (no partial updates)

### Companion
- Distribute: GitHub releases
- Auto-update: Check on launch, prompt user
- Installers: macOS (pkg), Windows (msi), Linux (deb/rpm)

## Future Architecture

### Planned Enhancements
- Multi-region Relay (US, EU, APAC)
- Read replicas for D1 (analytics queries)
- ClickHouse for time-series data
- Redis for real-time collaboration state
- gRPC for Companion ↔ Relay (lower latency)
