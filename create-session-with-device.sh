#!/bin/bash

# Create Session with Specific Device ID
# Usage: ./create-session-with-device.sh [email] [password] [deviceId]

EMAIL="${1:-testuser@claudecompanion.dev}"
PASSWORD="${2:-password123}"
DEVICE_ID="${3:-42bdd962bbb92b97d869d6afd8388515}"

echo "============================================"
echo "Create Session with Device ID"
echo "============================================"
echo "Email: $EMAIL"
echo "Device ID: $DEVICE_ID"
echo ""

# Get auth token
echo "🔐 Getting auth token..."
TOKEN=$(node -e "
const https = require('https');
const data = JSON.stringify({
  email: '$EMAIL',
  password: '$PASSWORD'
});
const options = {
  hostname: 'evuesugeogfpavotzwqc.supabase.co',
  path: '/auth/v1/token?grant_type=password',
  method: 'POST',
  headers: {
    'apikey': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2dWVzdWdlb2dmcGF2b3R6d3FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAxMDY3ODYsImV4cCI6MjA3NTY4Mjc4Nn0.GyzcSb6HalEQYZLD0CTpesovWd8ktWozSMkM738q0sY',
    'Content-Type': 'application/json'
  }
};
const req = https.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => body += chunk);
  res.on('end', () => console.log(JSON.parse(body).access_token));
});
req.on('error', (e) => { console.error(e); process.exit(1); });
req.write(data);
req.end();
")

if [ -z "$TOKEN" ]; then
  echo "❌ Failed to get token"
  exit 1
fi

echo "✅ Got token"
echo ""

# Create session
echo "📦 Creating session with device ID: $DEVICE_ID..."
RESPONSE=$(curl -s -X POST "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/sessions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEVICE_ID\",\"recording\":true}")

SESSION_ID=$(echo "$RESPONSE" | node -e "const data=require('fs').readFileSync(0,'utf-8'); try { console.log(JSON.parse(data).sessionId); } catch(e) { process.exit(1); }")

if [ -z "$SESSION_ID" ]; then
  echo "❌ Failed to create session"
  echo "Response: $RESPONSE"
  exit 1
fi

echo "✅ Session created: $SESSION_ID"
echo ""
echo "🌐 Opening browser..."
echo "URL: https://0dad5848.claude-companion.pages.dev/session/$SESSION_ID"
echo ""

open "https://0dad5848.claude-companion.pages.dev/session/$SESSION_ID"

echo "✅ Done! Check the companion daemon for start_session message."
