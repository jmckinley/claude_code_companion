#!/bin/bash

# Setup test user for automated testing
# Creates a test user account if it doesn't exist

SUPABASE_URL="https://evuesugeogfpavotzwqc.supabase.co"
ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2dWVzdWdlb2dmcGF2b3R6d3FjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAxMDY3ODYsImV4cCI6MjA3NTY4Mjc4Nn0.GyzcSb6HalEQYZLD0CTpesovWd8ktWozSMkM738q0sY"

EMAIL="${TEST_EMAIL:-test@claudecompanion.local}"
PASSWORD="${TEST_PASSWORD:-testpassword123}"

echo "=== Setting Up Test User ==="
echo ""
echo "Email: $EMAIL"
echo ""

# Try to sign up
echo "Attempting to create user..."
RESPONSE=$(curl -s -X POST \
  "${SUPABASE_URL}/auth/v1/signup" \
  -H "apikey: ${ANON_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"${EMAIL}\",
    \"password\": \"${PASSWORD}\"
  }")

ERROR=$(echo "$RESPONSE" | jq -r '.error // empty')

if [ -n "$ERROR" ]; then
  if echo "$ERROR" | grep -q "already registered"; then
    echo "✅ User already exists"
  else
    echo "❌ Error creating user:"
    echo "$RESPONSE" | jq '.'
    exit 1
  fi
else
  echo "✅ User created successfully"
fi

# Try to login
echo ""
echo "Testing login..."
LOGIN_RESPONSE=$(curl -s -X POST \
  "${SUPABASE_URL}/auth/v1/token?grant_type=password" \
  -H "apikey: ${ANON_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"${EMAIL}\",
    \"password\": \"${PASSWORD}\"
  }")

TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.access_token')

if [ "$TOKEN" = "null" ] || [ -z "$TOKEN" ]; then
  echo "❌ Login failed"
  echo "$LOGIN_RESPONSE" | jq '.'
  exit 1
fi

echo "✅ Login successful"
echo ""
echo "Test credentials configured:"
echo "  Email: $EMAIL"
echo "  Password: $PASSWORD"
echo ""
echo "To use these credentials in tests, export:"
echo "  export TEST_EMAIL='$EMAIL'"
echo "  export TEST_PASSWORD='$PASSWORD'"
