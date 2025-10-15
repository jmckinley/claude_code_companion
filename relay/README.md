# Claude Code Companion - Relay

Cloudflare Workers-based relay (control plane) for Claude Code Companion.

## Architecture

The relay consists of:

- **Worker** (`src/index.ts`) - HTTP/WebSocket router
- **Durable Objects**:
  - `SessionDurableObject` - Manages WebSocket connections and session state
  - `AnalyticsDurableObject` - Batches analytics events
- **D1 Database** - User profiles, devices, sessions, uploads
- **R2 Storage** - Session recordings, file uploads
- **Queue** - Analytics event pipeline

## Local Development

```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# The relay will be available at http://localhost:8787
```

## Testing

```bash
# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Type check
npm run typecheck

# Lint
npm run lint
```

## Database Setup

```bash
# Create D1 database
wrangler d1 create companion-db

# Add database_id to wrangler.toml

# Run migrations
npm run db:migrate

# Reset database (caution!)
npm run db:reset
```

## R2 Buckets

```bash
# Create R2 buckets
wrangler r2 bucket create companion-recordings
wrangler r2 bucket create companion-uploads
```

## Secrets

Set secrets using Wrangler:

```bash
echo "your-supabase-service-key" | wrangler secret put SUPABASE_SERVICE_ROLE_KEY
echo "sk_test_..." | wrangler secret put STRIPE_SECRET_KEY
echo "whsec_..." | wrangler secret put STRIPE_WEBHOOK_SECRET
echo "your-random-jwt-secret" | wrangler secret put JWT_SECRET
```

## Deployment

```bash
# Deploy to Cloudflare
npm run deploy

# Deploy with environment
wrangler deploy --env production
```

## API Endpoints

### Public Routes

- `GET /health` - Health check
- `POST /api/auth/pair/request` - Request device pairing code
- `POST /api/auth/pair/confirm` - Confirm pairing with code
- `POST /webhooks/stripe` - Stripe webhook receiver

### Protected Routes (Require Auth)

- `GET /ws` - WebSocket upgrade (for sessions)
- `GET /api/sessions` - List sessions
- `POST /api/sessions` - Create new session
- `GET /api/sessions/:id` - Get session details
- `DELETE /api/sessions/:id` - Stop session
- `POST /api/upload` - Upload file
- `GET /api/upload/:id` - Get file metadata
- `GET /api/upload/:id/download` - Download file
- `DELETE /api/upload/:id` - Delete file

## WebSocket Protocol

### Client → Server Messages

```json
{
  "type": "start_session",
  "sessionId": "uuid",
  "deviceId": "uuid",
  "recording": true
}
```

```json
{
  "type": "stdin",
  "data": "command input"
}
```

### Server → Client Messages

```json
{
  "type": "welcome",
  "clientId": "uuid",
  "sessionId": "uuid",
  "timestamp": 1234567890
}
```

```json
{
  "type": "stdout",
  "data": "terminal output",
  "timestamp": 1234567890
}
```

```json
{
  "type": "cost_update",
  "cost": 4.25,
  "tokens": 12500,
  "timestamp": 1234567890
}
```

```json
{
  "type": "alert",
  "alertType": "question",
  "optionNumber": 1,
  "optionText": "Create new file",
  "timestamp": 1234567890
}
```

## Cost Tracking

The relay tracks AI usage costs in real-time:

- `CostTracker` service calculates costs based on token usage
- Costs stored in D1 (`cost_events` table)
- Aggregated by session and user
- Supports budget alerts and monthly totals

## Rate Limiting

- Free tier: 60 requests/minute
- Pro tier: 300 requests/minute
- Team tier: 1000 requests/minute

Rate limits stored in D1 with automatic expiration.

## Error Handling

All endpoints return JSON error responses:

```json
{
  "error": "Error type",
  "message": "Human-readable message",
  "details": {}
}
```

HTTP status codes:
- `400` - Bad Request
- `401` - Unauthorized
- `402` - Payment Required (subscription)
- `404` - Not Found
- `413` - Payload Too Large
- `429` - Rate Limited
- `500` - Internal Server Error

## Monitoring

Key metrics to monitor:
- WebSocket connection count
- Session duration
- Cost per session
- API latency (p50, p95, p99)
- Error rates
- D1 query performance
- R2 storage usage

## Security

- All routes use HTTPS/WSS (TLS 1.3+)
- JWT authentication via Supabase
- Rate limiting per user/tier
- CORS protection
- Input validation on all endpoints
- Secrets stored in Cloudflare secrets manager

## Performance

- Worker CPU limit: 50ms
- Durable Object per-region capacity: 10k concurrent sessions
- D1 database size: 10GB
- R2 storage: Unlimited
- Global edge deployment: <50ms routing latency
