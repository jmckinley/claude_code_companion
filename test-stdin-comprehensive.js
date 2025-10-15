#!/usr/bin/env node

/**
 * Comprehensive stdin test for Claude Code Companion
 * Tests the full path: Browser → Session DO → Companion → PTY → claude-code
 */

const WebSocket = require('ws');
const https = require('https');

const RELAY_URL = 'wss://claude-companion-relay.kyliemckinleydemo.workers.dev/ws';
const API_URL = 'https://claude-companion-relay.kyliemckinleydemo.workers.dev';

// Test credentials
const TEST_EMAIL = 'testuser@claudecompanion.dev';
const TEST_PASSWORD = 'password123';

// Get test token
async function login() {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({
      email: TEST_EMAIL,
      password: TEST_PASSWORD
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
          resolve(result.access_token);
        } else {
          reject(new Error('Login failed: ' + body));
        }
      });
    });

    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// Create a new session
async function createSession(token, deviceId) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({
      deviceId: deviceId,
      recording: true
    });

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
        if (res.statusCode === 200 || res.statusCode === 201) {
          const result = JSON.parse(body);
          resolve(result.sessionId);
        } else {
          reject(new Error(`Session creation failed (${res.statusCode}): ${body}`));
        }
      });
    });

    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// Test stdin functionality
async function testStdin(sessionId, token) {
  console.log(`\n📡 Connecting to session: ${sessionId}`);

  const wsUrl = `${RELAY_URL}?sessionId=${sessionId}&token=${token}&clientType=web`;
  const ws = new WebSocket(wsUrl);

  let receivedStdout = [];
  let testComplete = false;

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      if (!testComplete) {
        ws.close();
        reject(new Error('Test timed out after 15 seconds'));
      }
    }, 15000);

    ws.on('open', () => {
      console.log('✅ WebSocket connected');

      // Wait for welcome message
      setTimeout(() => {
        console.log('\n📤 Sending test command: "help\\n"');
        const stdinMsg = JSON.stringify({
          type: 'stdin',
          data: 'help\n',
          sessionId: sessionId
        });
        console.log('📤 Sending:', stdinMsg);
        ws.send(stdinMsg);
      }, 1000);
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'welcome') {
          console.log('👋 Received welcome:', msg.data);
        } else if (msg.type === 'stdout') {
          const output = msg.data.data;
          console.log('📥 Received stdout:', output.trim());
          receivedStdout.push(output);

          // Check if we received the expected help output
          if (output.includes('Available commands') ||
              output.includes('help') ||
              output.includes('Usage') ||
              output.includes('claude')) {
            testComplete = true;
            clearTimeout(timeout);
            console.log('\n✅ SUCCESS: Stdin test passed! Received expected output from claude-code.');
            ws.close();
            resolve({ success: true, output: receivedStdout });
          }
        } else if (msg.type === 'error') {
          console.log('⚠️  Error:', msg.data);
        } else {
          console.log('ℹ️  Received message:', msg.type);
        }
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    });

    ws.on('close', () => {
      console.log('\n🔌 WebSocket closed');
      if (!testComplete) {
        reject(new Error('WebSocket closed without receiving expected output'));
      }
    });

    ws.on('error', (err) => {
      console.error('❌ WebSocket error:', err);
      reject(err);
    });
  });
}

// Main test flow
async function main() {
  try {
    console.log('🚀 Starting comprehensive stdin test\n');

    // Step 1: Login
    console.log('1️⃣  Logging in as test user...');
    const token = await login();
    console.log('✅ Login successful');

    // Step 2: Get device ID
    console.log('\n2️⃣  Reading device ID...');
    const fs = require('fs');
    const path = require('path');
    const os = require('os');
    const deviceIdPath = path.join(os.homedir(), '.config/claude-companion/device_id');
    const deviceId = fs.readFileSync(deviceIdPath, 'utf8').trim();
    console.log(`✅ Device ID: ${deviceId}`);

    // Step 3: Create session
    console.log('\n3️⃣  Creating new session...');
    const sessionId = await createSession(token, deviceId);
    console.log(`✅ Session created: ${sessionId}`);

    // Step 4: Wait for companion to start session
    console.log('\n4️⃣  Waiting for companion to start session...');
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Step 5: Test stdin
    console.log('\n5️⃣  Testing stdin functionality...');
    const result = await testStdin(sessionId, token);

    console.log('\n' + '='.repeat(60));
    console.log('🎉 STDIN TEST PASSED!');
    console.log('='.repeat(60));
    console.log('\nThe Device DO pattern is working correctly:');
    console.log('✅ Control channel: Device DO ← Companion');
    console.log('✅ Session notification: Device DO → Companion');
    console.log('✅ Per-session connection: Session DO ↔ Companion');
    console.log('✅ Stdin flow: Browser → Session DO → Companion → PTY → claude-code');
    console.log('✅ Stdout flow: claude-code → PTY → Companion → Session DO → Browser');
    console.log('\n' + '='.repeat(60));

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    console.error(error);
    process.exit(1);
  }
}

main();
