#!/bin/bash

# Automated token management for testing
# Fetches and caches a fresh auth token

SUPABASE_URL="https://evuesugeogfpavotzwqc.supabase.co"
ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2dWVzdWdlb2dmcGF2b3R6d3FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAxMDY3ODYsImV4cCI6MjA3NTY4Mjc4Nn0.GyzcSb6HalEQYZLD0CTpesovWd8ktWozSMkM738q0sY"
TOKEN_CACHE="/tmp/claude-companion-token.json"
EMAIL="${TEST_EMAIL:-john@greatfallsventures.com}"
PASSWORD="${TEST_PASSWORD}"

# Check if cached token is still valid
if [ -f "$TOKEN_CACHE" ]; then
  CACHED_TOKEN=$(cat "$TOKEN_CACHE" | jq -r '.access_token')
  CACHED_EXPIRY=$(cat "$TOKEN_CACHE" | jq -r '.expires_at')

  if [ "$CACHED_TOKEN" != "null" ] && [ "$CACHED_EXPIRY" != "null" ]; then
    NOW=$(date +%s)
    # If token expires in more than 5 minutes, use it
    if [ $CACHED_EXPIRY -gt $((NOW + 300)) ]; then
      echo "$CACHED_TOKEN"
      exit 0
    fi
  fi
fi

# Need to fetch a new token
if [ -z "$PASSWORD" ]; then
  echo "ERROR: No cached token and TEST_PASSWORD not set" >&2
  echo "Set TEST_PASSWORD environment variable or provide credentials:" >&2
  echo "  export TEST_PASSWORD='your-password'" >&2
  echo "  $0" >&2
  exit 1
fi

# Authenticate with Supabase
RESPONSE=$(curl -s -X POST \
  "${SUPABASE_URL}/auth/v1/token?grant_type=password" \
  -H "apikey: ${ANON_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"${EMAIL}\",
    \"password\": \"${PASSWORD}\"
  }")

TOKEN=$(echo "$RESPONSE" | jq -r '.access_token')
REFRESH_TOKEN=$(echo "$RESPONSE" | jq -r '.refresh_token')
EXPIRES_IN=$(echo "$RESPONSE" | jq -r '.expires_in')

if [ "$TOKEN" = "null" ] || [ -z "$TOKEN" ]; then
  echo "ERROR: Authentication failed" >&2
  echo "$RESPONSE" | jq '.' >&2
  exit 1
fi

# Calculate expiry timestamp
NOW=$(date +%s)
EXPIRES_AT=$((NOW + EXPIRES_IN))

# Cache the token
echo "{
  \"access_token\": \"$TOKEN\",
  \"refresh_token\": \"$REFRESH_TOKEN\",
  \"expires_in\": $EXPIRES_IN,
  \"expires_at\": $EXPIRES_AT,
  \"fetched_at\": $NOW
}" > "$TOKEN_CACHE"

echo "$TOKEN"
