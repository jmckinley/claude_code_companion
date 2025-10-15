#!/bin/bash

# Simple E2E Test - Gets token via Node.js and tests API

echo "╔════════════════════════════════════════╗"
echo "║  Claude Code Companion E2E Test        ║"
echo "╚════════════════════════════════════════╝"
echo ""

# Get token using Node.js
echo "🔐 Getting auth token..."

TOKEN=$(node -e "
const https = require('https');

const login = () => new Promise((resolve, reject) => {
  const data = JSON.stringify({
    email: 'testuser@claudecompanion.dev',
    password: 'password123'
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
    res.on('end', () => {
      const result = JSON.parse(body);
      if (result.access_token) {
        console.log(result.access_token);
        resolve();
      } else {
        reject(new Error('No token'));
      }
    });
  });

  req.on('error', reject);
  req.write(data);
  req.end();
});

login().catch(() => process.exit(1));
")

if [ -z "$TOKEN" ]; then
  echo "❌ Failed to get auth token"
  exit 1
fi

echo "✅ Got auth token"
echo ""

API_URL="https://claude-companion-relay.kyliemckinleydemo.workers.dev"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Test 1: Create Session"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

DEVICE_ID="test-device-$(date +%s)"

RESPONSE=$(node -e "
const https = require('https');

const data = JSON.stringify({
  deviceId: '$DEVICE_ID',
  recording: true
});

const options = {
  hostname: 'claude-companion-relay.kyliemckinleydemo.workers.dev',
  path: '/api/sessions',
  method: 'POST',
  headers: {
    'Authorization': 'Bearer $TOKEN',
    'Content-Type': 'application/json'
  }
};

const req = https.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => body += chunk);
  res.on('end', () => {
    console.log('STATUS:' + res.statusCode);
    console.log(body);
  });
});

req.write(data);
req.end();
")

STATUS=$(echo "$RESPONSE" | grep "STATUS:" | cut -d: -f2)
BODY=$(echo "$RESPONSE" | grep -v "STATUS:")

if [ "$STATUS" = "200" ]; then
  echo "✅ Session created successfully"
  echo "$BODY" | node -e "
    let input = '';
    process.stdin.on('data', chunk => input += chunk);
    process.stdin.on('end', () => {
      const data = JSON.parse(input);
      console.log('   Session ID:', data.sessionId);
      console.log('   Device ID: $DEVICE_ID');
    });
  "
else
  echo "❌ Failed to create session (HTTP $STATUS)"
  echo "$BODY"
  exit 1
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Test 2: List Sessions"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

RESPONSE=$(node -e "
const https = require('https');

const options = {
  hostname: 'claude-companion-relay.kyliemckinleydemo.workers.dev',
  path: '/api/sessions',
  method: 'GET',
  headers: {
    'Authorization': 'Bearer $TOKEN'
  }
};

const req = https.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => body += chunk);
  res.on('end', () => {
    console.log('STATUS:' + res.statusCode);
    console.log(body);
  });
});

req.end();
")

STATUS=$(echo "$RESPONSE" | grep "STATUS:" | cut -d: -f2)
BODY=$(echo "$RESPONSE" | grep -v "STATUS:")

if [ "$STATUS" = "200" ]; then
  echo "✅ Sessions retrieved successfully"
  echo "$BODY" | node -e "
    let input = '';
    process.stdin.on('data', chunk => input += chunk);
    process.stdin.on('end', () => {
      const data = JSON.parse(input);
      console.log('   Total sessions:', data.sessions.length);
    });
  "
else
  echo "❌ Failed to list sessions (HTTP $STATUS)"
  echo "$BODY"
  exit 1
fi

echo ""
echo "╔════════════════════════════════════════╗"
echo "║           All Tests Passed! ✨          ║"
echo "╚════════════════════════════════════════╝"
echo ""
echo "🎉 Your Claude Code Companion is working!"
echo ""
