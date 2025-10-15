# Testing Guide

This guide explains how to test the Claude Code Companion system end-to-end.

## Prerequisites

1. **Companion daemon** running on your local machine
2. **Relay** deployed to Cloudflare Workers
3. **Web app** deployed to Cloudflare Pages
4. **Supabase** account with verified email

## Automated Testing Setup

### Option 1: Using Environment Variables (Recommended)

1. Sign up or log in to the web app at one of these URLs:
   - Production: `https://claude-companion.pages.dev`
   - Latest: `https://2edb1f27.claude-companion.pages.dev`

2. Verify your email address via the confirmation email

3. Set your credentials as environment variables:
   ```bash
   export TEST_EMAIL='your-email@example.com'
   export TEST_PASSWORD='your-password'
   ```

4. Run the test script:
   ```bash
   ./test-session-creation.sh
   ```

The test script will automatically:
- Fetch a fresh auth token
- Cache it for subsequent runs (valid for ~1 hour)
- Auto-refresh when the token expires
- Test session creation and listing

### Option 2: Manual Token from Browser

If you prefer not to store credentials in environment variables:

1. Log in to the web app in your browser
2. Open browser DevTools (F12)
3. Go to Application → Local Storage → select the site
4. Copy the `supabase.auth.token` value
5. Extract the `access_token` from the JSON
6. Create a cache file:
   ```bash
   echo '{"access_token": "YOUR_TOKEN_HERE", "expires_at": 9999999999}' > /tmp/claude-companion-token.json
   ```

## Running Tests

### Test Session Creation

```bash
./test-session-creation.sh
```

This will:
1. Create a new session via POST /api/sessions
2. List all sessions via GET /api/sessions
3. Show HTTP status codes and responses

### Setup New Test User

```bash
./setup-test-user.sh
```

Note: The user must verify their email before they can log in.

## Token Management

Tokens are automatically managed by `get-token.sh`:

- **Cached**: Tokens are cached in `/tmp/claude-companion-token.json`
- **Auto-refresh**: Expired tokens are automatically refreshed
- **Validity**: Tokens expire after ~1 hour
- **Reuse**: Cached tokens are reused if they have >5 minutes remaining

## Troubleshooting

### "Invalid login credentials"

The user account needs email verification. Check your email for the confirmation link from Supabase.

### "Authentication failed"

The auth token has expired. Delete the cache and try again:
```bash
rm /tmp/claude-companion-token.json
./test-session-creation.sh
```

### "401 Unauthorized"

Either:
1. Token is expired (handled automatically by scripts)
2. TEST_PASSWORD environment variable is not set
3. Email is not verified

### "500 Internal Server Error"

Check the relay logs:
```bash
cd relay
npx wrangler tail claude-companion-relay
```

## Manual Testing

You can also test manually with curl:

```bash
# Get a token
TOKEN=$(./get-token.sh)

# Create a session
curl -X POST \
  "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/sessions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"deviceId": "test-device", "recording": true}'

# List sessions
curl "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/sessions" \
  -H "Authorization: Bearer $TOKEN"
```
