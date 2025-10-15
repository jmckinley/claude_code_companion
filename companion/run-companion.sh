#!/bin/bash

# Claude Code Companion - Run Script
# Get your token from the web app by opening DevTools and running:
# localStorage.getItem('supabase.auth.token')

echo "==================================="
echo "Claude Code Companion Daemon"
echo "==================================="
echo ""

# Check if token is provided
if [ -z "$1" ]; then
    echo "Usage: ./run-companion.sh <YOUR_AUTH_TOKEN>"
    echo ""
    echo "To get your auth token:"
    echo "1. Open https://c50f6447.claude-companion.pages.dev in your browser"
    echo "2. Sign in"
    echo "3. Open DevTools (F12)"
    echo "4. Go to Console tab"
    echo "5. Run: JSON.parse(localStorage.getItem('sb-evuesugeogfpavotzwqc-auth-token')).access_token"
    echo "6. Copy the token and run: ./run-companion.sh <TOKEN>"
    echo ""
    exit 1
fi

TOKEN="$1"

echo "Starting companion daemon..."
echo "Relay: wss://claude-companion-relay.kyliemckinleydemo.workers.dev/ws"
echo "Log: /tmp/claude-companion.log"
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Add mock claude-code to PATH for testing
export PATH="/Users/johnmckinley/claude_code_companion/bin:$PATH"

./bin/companion \
    --relay-url "wss://claude-companion-relay.kyliemckinleydemo.workers.dev/ws" \
    --token "$TOKEN" \
    --log-level debug
