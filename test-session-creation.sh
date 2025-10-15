#!/bin/bash

# Test session creation endpoint with automatic token refresh

echo "=== Testing Session Creation API ==="
echo ""

# Get fresh auth token (with caching and auto-refresh)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
AUTH_TOKEN=$("${SCRIPT_DIR}/get-token.sh")

if [ $? -ne 0 ]; then
  echo "❌ Failed to get auth token"
  exit 1
fi

echo "✅ Got auth token (expires in ~1 hour)"
echo ""

API_URL="https://claude-companion-relay.kyliemckinleydemo.workers.dev"

echo "Step 1: Testing POST /api/sessions"
echo "-----------------------------------"

RESPONSE=$(curl -s -w "\n%{http_code}" -X POST \
  "${API_URL}/api/sessions" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "deviceId": "test-device-'$(date +%s)'",
    "recording": true
  }')

HTTP_CODE=$(echo "$RESPONSE" | tail -n 1)
BODY=$(echo "$RESPONSE" | head -n -1)

echo "HTTP Status: $HTTP_CODE"
echo "Response Body:"
echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
echo ""

if [ "$HTTP_CODE" = "200" ]; then
    echo "✅ Session creation successful!"
    SESSION_ID=$(echo "$BODY" | jq -r '.sessionId')
    echo "Session ID: $SESSION_ID"
elif [ "$HTTP_CODE" = "500" ]; then
    echo "❌ 500 Internal Server Error"
    echo ""
    echo "Let's check the Cloudflare logs..."
    echo "Run: npx wrangler tail claude-companion-relay"
fi

echo ""
echo "Step 2: Testing GET /api/sessions"
echo "----------------------------------"

RESPONSE=$(curl -s -w "\n%{http_code}" \
  "${API_URL}/api/sessions" \
  -H "Authorization: Bearer ${AUTH_TOKEN}")

HTTP_CODE=$(echo "$RESPONSE" | tail -n 1)
BODY=$(echo "$RESPONSE" | head -n -1)

echo "HTTP Status: $HTTP_CODE"
echo "Response Body:"
echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
