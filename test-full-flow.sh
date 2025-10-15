#!/bin/bash

set -e

echo "=========================================="
echo "Full Flow Test - john@greatfallsventures.com"
echo "=========================================="
echo ""

# Get token for john@greatfallsventures.com
echo "1. Getting auth token..."
TOKEN=$(node -e "
const https = require('https');
const data = JSON.stringify({
  email: 'john@greatfallsventures.com',
  password: 'testpassword123'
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
req.write(data);
req.end();
")

echo "Token: ${TOKEN:0:20}..."
echo ""

# Get device ID
echo "2. Getting device ID..."
DEVICE_RESPONSE=$(curl -s -X GET "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/devices" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json")

echo "Devices: $DEVICE_RESPONSE"
DEVICE_ID=$(echo $DEVICE_RESPONSE | jq -r '.devices[0].device_id')
echo "Using device: $DEVICE_ID"
echo ""

# Create session
echo "3. Creating session..."
SESSION_RESPONSE=$(curl -s -X POST "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/sessions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEVICE_ID\",\"recording\":true}")

echo "Session response: $SESSION_RESPONSE"
SESSION_ID=$(echo $SESSION_RESPONSE | jq -r '.sessionId')
echo "Session ID: $SESSION_ID"
echo ""

# Open browser
echo "4. Opening browser..."
URL="https://ab760812.claude-companion.pages.dev/session/$SESSION_ID"
echo "URL: $URL"
open "$URL"

echo ""
echo "✅ Test complete!"
echo "Now start companion with: cd companion && ./run-companion.sh \"$TOKEN\""
