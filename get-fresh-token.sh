#!/bin/bash

# Get fresh auth token from Supabase
# This script authenticates with email/password and returns a fresh token

SUPABASE_URL="https://evuesugeogfpavotzwqc.supabase.co"
ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2dWVzdWdlb2dmcGF2b3R6d3FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAxMDY3ODYsImV4cCI6MjA3NTY4Mjc4Nn0.GyzcSb6HalEQYZLD0CTpesovWd8ktWozSMkM738q0sY"

echo "=== Getting Fresh Auth Token ==="
echo ""
echo "Enter your email:"
read EMAIL

echo "Enter your password:"
read -s PASSWORD

echo ""
echo "Authenticating..."

RESPONSE=$(curl -s -X POST \
  "${SUPABASE_URL}/auth/v1/token?grant_type=password" \
  -H "apikey: ${ANON_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"${EMAIL}\",
    \"password\": \"${PASSWORD}\"
  }")

TOKEN=$(echo "$RESPONSE" | jq -r '.access_token')

if [ "$TOKEN" = "null" ] || [ -z "$TOKEN" ]; then
  echo "❌ Authentication failed"
  echo ""
  echo "Response:"
  echo "$RESPONSE" | jq '.'
  exit 1
fi

echo "✅ Authentication successful!"
echo ""
echo "Access Token:"
echo "$TOKEN"
echo ""

# Decode and show expiration
EXPIRY=$(node -e "
const token = '$TOKEN';
const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
console.log('Expires:', new Date(payload.exp * 1000).toLocaleString());
console.log('Valid for:', Math.round((payload.exp * 1000 - Date.now()) / 1000 / 60), 'minutes');
")

echo "$EXPIRY"
echo ""
echo "Copy this token to use in test-session-creation.sh"
