#!/bin/bash

# Test Devices API

EMAIL="testuser@claudecompanion.dev"
PASSWORD="password123"

echo "============================================"
echo "Test Devices API"
echo "============================================"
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

# Test GET /api/devices
echo "📋 Testing GET /api/devices..."
echo ""
curl -s -X GET "https://claude-companion-relay.kyliemckinleydemo.workers.dev/api/devices" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq .

echo ""
echo "✅ Devices API test complete"
