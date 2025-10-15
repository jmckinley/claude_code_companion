# Simple Test Plan for Session-Based Routing

## Current State
- Relay is deployed with session-based routing (routes by `sessionId` parameter)
- Companion still uses old deviceId-based connection (failing to connect)

## Simplest Test Approach

**Manually pass sessionId to companion for testing:**

### Step 1: Create a session via API
```bash
TOKEN="<your-token>"
curl -X POST "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/sessions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"recording":true}'
```

This returns: `{"sessionId":"abc-123-...",`,"status":"active","createdAt":...}`

### Step 2: Modify companion to accept sessionId parameter

The companion needs a quick hack to connect with sessionId instead of deviceId.

### Step 3: Start companion with sessionId
```bash
./companion --session-id="abc-123-..."  --token="$TOKEN"
```

### Step 4: Open browser to that session
Navigate to: `https://YOUR_APP_URL/session/abc-123-...`

### Step 5: Type in browser terminal
Browser stdin should flow: Browser → Session DO → Companion PTY

## What This Proves

If stdin works with this manual approach, it proves:
1. ✅ Session-based routing works correctly
2. ✅ Session DO properly routes stdin/stdout
3. ✅ The architecture is sound

The ONLY remaining piece is **how companion learns the sessionId automatically**.

## Solutions for Auto-Discovery (in order of simplicity)

### Option A: Device-level Durable Object (Recommended)
- Companion connects to `/ws?deviceId=XXX` (a device-specific DO)
- When session created, API notifies device DO
- Device DO forwards `start_session` to companion
- Companion connects NEW websocket to `/ws?sessionId=YYY`

### Option B: Polling
- Companion polls `/api/devices/XXX/pending-sessions` every 5 seconds
- Returns any new sessions waiting for that device
- Simple but not real-time

### Option C: Webhook/HTTP callback
- Companion exposes HTTP endpoint at startup
- Registers callback URL with relay
- When session created, relay POSTs to companion's endpoint
- Requires companion to be network-accessible

## Next Steps

1. Implement quick CLI parameter for session ID
2. Test manually to prove stdin works
3. Then implement proper device DO for production
