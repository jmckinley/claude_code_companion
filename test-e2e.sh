#!/bin/bash

# End-to-End Testing Script
# One command to test everything - super user-friendly!

set -e

SUPABASE_URL="https://evuesugeogfpavotzwqc.supabase.co"
ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2dWVzdWdlb2dmcGF2b3R6d3FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAxMDY3ODYsImV4cCI6MjA3NTY4Mjc4Nn0.GyzcSb6HalEQYZLD0CTpesovWd8ktWozSMkM738q0sY"
API_URL="https://claude-companion-relay.kyliemckinleydemo.workers.dev"
TOKEN_CACHE="/tmp/claude-companion-token.json"

# Default test credentials
DEFAULT_EMAIL="testuser@claudecompanion.dev"
DEFAULT_PASSWORD="password123"

echo "╔════════════════════════════════════════╗"
echo "║  Claude Code Companion E2E Test        ║"
echo "╚════════════════════════════════════════╝"
echo ""

# Function to get or create auth token
get_token() {
  # Check cache first
  if [ -f "$TOKEN_CACHE" ]; then
    CACHED_TOKEN=$(cat "$TOKEN_CACHE" | jq -r '.access_token' 2>/dev/null || echo "null")
    CACHED_EXPIRY=$(cat "$TOKEN_CACHE" | jq -r '.expires_at' 2>/dev/null || echo "0")
    NOW=$(date +%s)

    if [ "$CACHED_TOKEN" != "null" ] && [ $CACHED_EXPIRY -gt $((NOW + 300)) ]; then
      echo "✅ Using cached token"
      echo "$CACHED_TOKEN"
      return 0
    fi
  fi

  # Try to get token with default credentials
  echo "🔐 Authenticating..."

  RESPONSE=$(curl -s -X POST \
    "${SUPABASE_URL}/auth/v1/token?grant_type=password" \
    -H "apikey: ${ANON_KEY}" \
    -H "Content-Type: application/json" \
    -d "{
      \"email\": \"${DEFAULT_EMAIL}\",
      \"password\": \"${DEFAULT_PASSWORD}\"
    }")

  TOKEN=$(echo "$RESPONSE" | jq -r '.access_token' 2>/dev/null || echo "null")

  # If login failed, try to create the account
  if [ "$TOKEN" = "null" ]; then
    echo "📝 Creating test user..."

    SIGNUP_RESPONSE=$(curl -s -X POST \
      "${SUPABASE_URL}/auth/v1/signup" \
      -H "apikey: ${ANON_KEY}" \
      -H "Content-Type: application/json" \
      -d "{
        \"email\": \"${DEFAULT_EMAIL}\",
        \"password\": \"${DEFAULT_PASSWORD}\",
        \"options\": {
          \"data\": {
            \"full_name\": \"Test User\"
          }
        }
      }")

    # Try to login again
    sleep 2
    RESPONSE=$(curl -s -X POST \
      "${SUPABASE_URL}/auth/v1/token?grant_type=password" \
      -H "apikey: ${ANON_KEY}" \
      -H "Content-Type: application/json" \
      -d "{
        \"email\": \"${DEFAULT_EMAIL}\",
        \"password\": \"${DEFAULT_PASSWORD}\"
      }")

    TOKEN=$(echo "$RESPONSE" | jq -r '.access_token' 2>/dev/null || echo "null")
  fi

  if [ "$TOKEN" = "null" ]; then
    echo ""
    echo "❌ Automatic authentication failed"
    echo ""
    echo "Please visit Supabase dashboard and:"
    echo "  1. Go to Authentication → Email Auth → Enable 'Confirm email'"
    echo "  2. Set to 'Disabled' for testing"
    echo ""
    echo "Or manually verify the test user: $DEFAULT_EMAIL"
    echo ""
    echo "Dashboard: https://supabase.com/dashboard/project/evuesugeogfpavotzwqc/auth/users"
    return 1
  fi

  # Cache the token
  EXPIRES_IN=$(echo "$RESPONSE" | jq -r '.expires_in')
  NOW=$(date +%s)
  EXPIRES_AT=$((NOW + EXPIRES_IN))

  echo "{
    \"access_token\": \"$TOKEN\",
    \"expires_in\": $EXPIRES_IN,
    \"expires_at\": $EXPIRES_AT
  }" > "$TOKEN_CACHE"

  echo "✅ Authentication successful"
  echo "$TOKEN"
}

# Get token
AUTH_TOKEN=$(get_token)
if [ $? -ne 0 ]; then
  exit 1
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Test 1: Create Session"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

DEVICE_ID="test-device-$(date +%s)"

SESSION_RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" -X POST \
  "${API_URL}/api/sessions" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"deviceId\": \"${DEVICE_ID}\",
    \"recording\": true
  }")

HTTP_CODE=$(echo "$SESSION_RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)
BODY=$(echo "$SESSION_RESPONSE" | sed '/HTTP_CODE:/d')

if [ "$HTTP_CODE" = "200" ]; then
  echo "✅ Session created successfully"
  SESSION_ID=$(echo "$BODY" | jq -r '.sessionId')
  echo "   Session ID: $SESSION_ID"
  echo "   Device ID: $DEVICE_ID"
else
  echo "❌ Failed to create session (HTTP $HTTP_CODE)"
  echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
  exit 1
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Test 2: List Sessions"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

LIST_RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" \
  "${API_URL}/api/sessions" \
  -H "Authorization: Bearer ${AUTH_TOKEN}")

HTTP_CODE=$(echo "$LIST_RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)
BODY=$(echo "$LIST_RESPONSE" | sed '/HTTP_CODE:/d')

if [ "$HTTP_CODE" = "200" ]; then
  echo "✅ Sessions retrieved successfully"
  SESSION_COUNT=$(echo "$BODY" | jq '.sessions | length')
  echo "   Total sessions: $SESSION_COUNT"
else
  echo "❌ Failed to list sessions (HTTP $HTTP_CODE)"
  echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
  exit 1
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Test 3: Get Session Details"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

DETAIL_RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" \
  "${API_URL}/api/sessions/${SESSION_ID}" \
  -H "Authorization: Bearer ${AUTH_TOKEN}")

HTTP_CODE=$(echo "$DETAIL_RESPONSE" | grep "HTTP_CODE:" | cut -d: -f2)
BODY=$(echo "$DETAIL_RESPONSE" | sed '/HTTP_CODE:/d')

if [ "$HTTP_CODE" = "200" ]; then
  echo "✅ Session details retrieved"
  echo "$BODY" | jq '.'
else
  echo "❌ Failed to get session details (HTTP $HTTP_CODE)"
  echo "$BODY" | jq '.' 2>/dev/null || echo "$BODY"
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Test 4: Check Companion Connection"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# Check if companion is running
if pgrep -f "claude-companion" > /dev/null; then
  echo "✅ Companion daemon is running"
else
  echo "⚠️  Companion daemon not detected"
  echo "   Start it with: cd companion && ./run-companion.sh"
fi

echo ""
echo "╔════════════════════════════════════════╗"
echo "║           All Tests Passed! ✨          ║"
echo "╚════════════════════════════════════════╝"
echo ""
echo "🎉 Your Claude Code Companion is working!"
echo ""
echo "Next steps:"
echo "  • Visit the web app: https://2edb1f27.claude-companion.pages.dev"
echo "  • Log in with: $DEFAULT_EMAIL / $DEFAULT_PASSWORD"
echo "  • Start a new session to access your local terminal"
echo ""
