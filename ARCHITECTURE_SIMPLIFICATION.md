# Architecture Simplification Proposal

## Current Problem

We've been fighting with stdin routing for 2 days. The root issue is overly complex routing based on deviceId:

```
Browser → sessionId → [D1 lookup] → deviceId → DO
Companion → deviceId → DO
```

This requires:
- Device registration in devices table
- D1 queries on every WebSocket connection
- Complex auto-selection logic
- Multiple failure points

## Simpler Solution: Session-Based Routing

**Use sessionId for ALL WebSocket routing:**

```
Browser → sessionId → DO
Companion → sessionId → DO
```

### Changes Required

#### 1. Relay WebSocket Handler (`relay/src/index.ts`)

**Current:**
```typescript
// Complex deviceId lookup and routing
const id = env.SESSION.idFromName(`device-${deviceId}`);
```

**Simplified:**
```typescript
// Direct session-based routing
const id = env.SESSION.idFromName(`session-${sessionId}`);
```

#### 2. Companion WebSocket Connection (`companion/internal/wsclient/client.go`)

**Current:**
```go
// Connects with deviceId
q.Set("deviceId", c.deviceID)
q.Set("token", c.token)
q.Set("clientType", "companion")
```

**Simplified:**
```go
// Connects with sessionId (received in start_session message)
q.Set("sessionId", c.sessionID)
q.Set("token", c.token)
q.Set("clientType", "companion")
```

#### 3. Companion Main (`companion/cmd/companion/main.go`)

**Current:**
```go
// Companion connects once at startup
// Later receives start_session messages
```

**Simplified:**
```go
// Companion connects AFTER receiving start_session
// Creates new WebSocket connection per session
// Or reconnects existing WebSocket with new sessionId parameter
```

### Benefits

1. **No D1 queries on WebSocket connections** - removes latency and failure point
2. **No device registration required** - devices table only for listing, not routing
3. **Simpler debugging** - one session ID to track through entire system
4. **Natural isolation** - each session gets its own DO instance
5. **Easier to understand** - session → DO is direct mapping

### Trade-offs

1. **Multiple DOs per device** - if device runs multiple sessions simultaneously, each gets own DO
   - This is actually fine - each session is independent
   - DOs are cheap and scale automatically

2. **Companion needs to reconnect** - when starting new session, must connect with sessionId
   - Small implementation change
   - Could keep single connection and add session routing in DO

### Implementation Steps

1. Update relay WebSocket handler to route by sessionId
2. Update companion to connect with sessionId parameter
3. Remove deviceId-based routing logic
4. Remove device lookup from WebSocket connection
5. Test end-to-end

### Why This Fixes Our Problem

The current issue is that browser and companion connect to different DOs because:
- Browser doesn't know deviceId
- Device auto-selection is fragile (requires device in table, correct user, etc.)

With session-based routing:
- Browser creates session, gets sessionId
- Browser connects with sessionId
- Companion receives start_session with sessionId
- Companion connects with same sessionId
- Both connect to same DO automatically, no lookups needed

## Decision

Should we pivot to this simpler architecture? It would:
- Fix the stdin routing issue definitively
- Make the system more maintainable
- Remove several failure points

The implementation would take ~1-2 hours but would resolve the 2-day debugging cycle.
