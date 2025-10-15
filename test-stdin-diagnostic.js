#!/usr/bin/env node

const WebSocket = require('ws');
const https = require('https');

const API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2dWVzdWdlb2dmcGF2b3R6d3FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAxMDY3ODYsImV4cCI6MjA3NTY4Mjc4Nn0.GyzcSb6HalEQYZLD0CTpesovWd8ktWozSMkM738q0sY';
const RELAY_URL = 'wss://claude-companion-relay.kyliemckinleydemo.workers.dev/ws';

async function login() {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({
      email: 'testuser@claudecompanion.dev',
      password: 'password123'
    });

    const options = {
      hostname: 'evuesugeogfpavotzwqc.supabase.co',
      path: '/auth/v1/token?grant_type=password',
      method: 'POST',
      headers: {
        'apikey': API_KEY,
        'Content-Type': 'application/json'
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        const result = JSON.parse(body);
        if (result.access_token) {
          resolve(result.access_token);
        } else {
          reject(new Error('No token'));
        }
      });
    });

    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function createSession(token) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'claude-companion-relay.kyliemckinleydemo.workers.dev',
      path: '/api/sessions',
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        const result = JSON.parse(body);
        if (result.sessionId) {
          resolve(result.sessionId);
        } else {
          reject(new Error('No session ID'));
        }
      });
    });

    req.on('error', reject);
    req.write(JSON.stringify({ deviceId: '42bdd962bbb92b97d869d6afd8388515', recording: true }));
    req.end();
  });
}

async function main() {
  console.log('🔍 Message Diagnostic Test\n');

  // Login
  console.log('1️⃣  Logging in...');
  const token = await login();
  console.log('✅ Got token\n');

  // Create session
  console.log('2️⃣  Creating session...');
  const sessionId = await createSession(token);
  console.log(`✅ Session: ${sessionId}\n`);

  // Wait for companion to start
  console.log('3️⃣  Waiting 3 seconds for companion to start session...');
  await new Promise(resolve => setTimeout(resolve, 3000));

  // Connect to WebSocket
  console.log('4️⃣  Connecting to WebSocket...\n');
  const ws = new WebSocket(`${RELAY_URL}?sessionId=${sessionId}`, {
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  ws.on('open', () => {
    console.log('✅ WebSocket connected\n');
  });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      console.log('📩 Received message:');
      console.log(`   Type: ${msg.type}`);
      console.log(`   Data type: ${typeof msg.data}`);
      console.log(`   Data value: ${JSON.stringify(msg.data, null, 2)}`);
      console.log('');
    } catch (err) {
      console.error('❌ Failed to parse message:', err.message);
      console.error('   Raw data:', data.toString());
    }
  });

  ws.on('error', (err) => {
    console.error('❌ WebSocket error:', err);
  });

  ws.on('close', () => {
    console.log('Connection closed');
    process.exit(0);
  });

  // Let it run for 10 seconds
  setTimeout(() => {
    console.log('\n⏱️  Test complete, closing...');
    ws.close();
  }, 10000);
}

main().catch(err => {
  console.error('❌ Error:', err);
  process.exit(1);
});
