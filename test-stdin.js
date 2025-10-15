const WebSocket = require('ws');

// Configuration
const SESSION_ID = process.argv[2] || '7945ece2-15ee-4b4a-af91-ca5d40f44643';
const TOKEN = 'eyJhbGciOiJIUzI1NiIsImtpZCI6IlFPZUptUGE1eThDSituUEUiLCJ0eXAiOiJKV1QifQ.eyJpc3MiOiJodHRwczovL2V2dWVzdWdlb2dmcGF2b3R6d3FjLnN1cGFiYXNlLmNvL2F1dGgvdjEiLCJzdWIiOiI3MDVhYThkNi05MGZiLTQzOGEtYTUxMS0xYjY4MzI4MzM4NjQiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoxNzYwMzgzMDQ0LCJpYXQiOjE3NjAzNzk0NDQsImVtYWlsIjoidGVzdHVzZXJAY2xhdWRlY29tcGFuaW9uLmRldiIsInBob25lIjoiIiwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiZW1haWwiLCJwcm92aWRlcnMiOlsiZW1haWwiXX0sInVzZXJfbWV0YWRhdGEiOnsiZW1haWwiOiJ0ZXN0dXNlckBjbGF1ZGVjb21wYW5pb24uZGV2IiwiZW1haWxfdmVyaWZpZWQiOnRydWUsInBob25lX3ZlcmlmaWVkIjpmYWxzZSwic3ViIjoiNzA1YWE4ZDYtOTBmYi00MzhhLWE1MTEtMWI2ODMyODMzODY0In0sInJvbGUiOiJhdXRoZW50aWNhdGVkIiwiYWFsIjoiYWFsMSIsImFtciI6W3sibWV0aG9kIjoicGFzc3dvcmQiLCJ0aW1lc3RhbXAiOjE3NjAzNzk0NDR9XSwic2Vzc2lvbl9pZCI6IjdmNWQ1MWUyLTNmNmQtNDA5OS1hODk3LThmZTEzMjEzYWMyOCIsImlzX2Fub255bW91cyI6ZmFsc2V9.JJMHTMPY0B-4AQzZ6TrLc5umopBRzI9pWBdVl8Kjd7Q';
const RELAY_URL = 'wss://claude-companion-relay.kyliemckinleydemo.workers.dev';

console.log(`Connecting to session: ${SESSION_ID}`);
console.log(`WebSocket URL: ${RELAY_URL}/ws?sessionId=${SESSION_ID}&token=${TOKEN}&clientType=web`);

const ws = new WebSocket(`${RELAY_URL}/ws?sessionId=${SESSION_ID}&token=${TOKEN}&clientType=web`);

ws.on('open', () => {
  console.log('✅ WebSocket connected!');

  // Wait 2 seconds then send stdin
  setTimeout(() => {
    const stdinMessage = {
      type: 'stdin',
      timestamp: Date.now(),
      data: {
        data: 'h',
        sessionId: SESSION_ID
      }
    };

    console.log('📤 Sending stdin message:', JSON.stringify(stdinMessage, null, 2));
    ws.send(JSON.stringify(stdinMessage));

    // Send a few more characters
    setTimeout(() => {
      const msg2 = { type: 'stdin', timestamp: Date.now(), data: { data: 'e', sessionId: SESSION_ID } };
      console.log('📤 Sending:', msg2.data.data);
      ws.send(JSON.stringify(msg2));
    }, 500);

    setTimeout(() => {
      const msg3 = { type: 'stdin', timestamp: Date.now(), data: { data: 'l', sessionId: SESSION_ID } };
      console.log('📤 Sending:', msg3.data.data);
      ws.send(JSON.stringify(msg3));
    }, 1000);

    setTimeout(() => {
      const msg4 = { type: 'stdin', timestamp: Date.now(), data: { data: 'p', sessionId: SESSION_ID } };
      console.log('📤 Sending:', msg4.data.data);
      ws.send(JSON.stringify(msg4));
    }, 1500);

    setTimeout(() => {
      const msg5 = { type: 'stdin', timestamp: Date.now(), data: { data: '\r', sessionId: SESSION_ID } };
      console.log('📤 Sending: <enter>');
      ws.send(JSON.stringify(msg5));
    }, 2000);

  }, 2000);
});

ws.on('message', (data) => {
  const message = JSON.parse(data.toString());
  console.log('📥 Received:', message.type, message.data ? `data: ${JSON.stringify(message.data).substring(0, 100)}` : '');
});

ws.on('error', (error) => {
  console.error('❌ WebSocket error:', error);
  process.exit(1);
});

ws.on('close', () => {
  console.log('🔌 WebSocket closed');
  setTimeout(() => process.exit(0), 1000);
});

// Keep alive for 10 seconds
setTimeout(() => {
  console.log('⏱️  Test complete, closing...');
  ws.close();
}, 10000);
