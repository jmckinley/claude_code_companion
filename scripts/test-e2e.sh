#!/bin/bash
set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

CONFIG_FILE=".deploy-config"

if [ ! -f "$CONFIG_FILE" ]; then
    echo -e "${RED}Error: Configuration not found!${NC}"
    echo "Run 'make setup' first."
    exit 1
fi

source "$CONFIG_FILE"

echo -e "${BLUE}╔════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  End-to-End Testing                            ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════╝${NC}"
echo ""

TESTS_PASSED=0
TESTS_FAILED=0

# Test function
test() {
    local name=$1
    local command=$2

    echo -n "Testing: $name... "

    if eval "$command" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ PASS${NC}"
        ((TESTS_PASSED++))
        return 0
    else
        echo -e "${RED}✗ FAIL${NC}"
        ((TESTS_FAILED++))
        return 1
    fi
}

# Test with output
test_with_output() {
    local name=$1
    local command=$2
    local expected=$3

    echo -n "Testing: $name... "

    output=$(eval "$command" 2>&1)

    if echo "$output" | grep -q "$expected"; then
        echo -e "${GREEN}✓ PASS${NC}"
        ((TESTS_PASSED++))
        return 0
    else
        echo -e "${RED}✗ FAIL${NC}"
        echo "  Expected: $expected"
        echo "  Got: $output"
        ((TESTS_FAILED++))
        return 1
    fi
}

echo -e "${BLUE}━━━ Infrastructure Tests ━━━${NC}"
echo ""

test "Relay health endpoint" "curl -sf ${RELAY_URL}/health"
test "Web app accessibility" "curl -sf ${WEB_URL}"
test "Web app returns HTML" "curl -sf ${WEB_URL} | grep -q '<html'"

echo ""
echo -e "${BLUE}━━━ API Endpoint Tests ━━━${NC}"
echo ""

# Test auth endpoint (should require auth)
test "Auth endpoint exists" "curl -sf -X POST ${RELAY_URL}/api/auth/pair/request -H 'Content-Type: application/json' -d '{\"userId\":\"test\"}' | grep -q 'code\|error'"

# Test billing endpoint (should require auth)
test "Billing endpoint exists" "curl -sf ${RELAY_URL}/api/billing/usage -H 'Authorization: Bearer invalid' 2>&1 | grep -q 'Unauthorized\|error'"

echo ""
echo -e "${BLUE}━━━ Supabase Tests ━━━${NC}"
echo ""

test "Supabase project accessible" "curl -sf ${SUPABASE_URL}/rest/v1/ -H 'apikey: ${SUPABASE_ANON_KEY}'"
test "Supabase auth endpoint" "curl -sf ${SUPABASE_URL}/auth/v1/health -H 'apikey: ${SUPABASE_ANON_KEY}'"

echo ""
echo -e "${BLUE}━━━ Stripe Tests ━━━${NC}"
echo ""

test "Stripe API accessible" "curl -sf https://api.stripe.com/v1/customers?limit=1 -u ${STRIPE_SECRET_KEY}:"
test_with_output "Stripe webhook configured" "curl -sf https://api.stripe.com/v1/webhook_endpoints -u ${STRIPE_SECRET_KEY}: | jq -r '.data[].url'" "${RELAY_URL}"

# Check if products exist
if [ -n "$STRIPE_PRICE_PRO" ]; then
    test "Stripe Pro product exists" "curl -sf https://api.stripe.com/v1/prices/${STRIPE_PRICE_PRO} -u ${STRIPE_SECRET_KEY}:"
fi

if [ -n "$STRIPE_PRICE_TEAM" ]; then
    test "Stripe Team product exists" "curl -sf https://api.stripe.com/v1/prices/${STRIPE_PRICE_TEAM} -u ${STRIPE_SECRET_KEY}:"
fi

echo ""
echo -e "${BLUE}━━━ Database Tests ━━━${NC}"
echo ""

cd relay

test "D1 database accessible" "wrangler d1 execute ${PROJECT_NAME}-db --command 'SELECT 1' --remote"
test "User profiles table exists" "wrangler d1 execute ${PROJECT_NAME}-db --command 'SELECT COUNT(*) FROM user_profiles' --remote"
test "Sessions table exists" "wrangler d1 execute ${PROJECT_NAME}-db --command 'SELECT COUNT(*) FROM sessions' --remote"
test "Devices table exists" "wrangler d1 execute ${PROJECT_NAME}-db --command 'SELECT COUNT(*) FROM devices' --remote"

cd ..

echo ""
echo -e "${BLUE}━━━ Storage Tests ━━━${NC}"
echo ""

cd relay

test "R2 bucket accessible" "wrangler r2 bucket list | grep -q ${PROJECT_NAME}-storage"

cd ..

echo ""
echo -e "${BLUE}━━━ Companion Tests ━━━${NC}"
echo ""

cd companion

test "Companion binary exists" "[ -f bin/companion-darwin-arm64 ] || [ -f bin/companion-darwin-amd64 ] || [ -f bin/companion-linux-amd64 ]"
test "Companion help works" "./bin/companion-* --help 2>&1 | grep -q 'Usage:'"
test "Go tests pass" "go test ./..."

cd ..

echo ""
echo -e "${BLUE}━━━ Build Tests ━━━${NC}"
echo ""

test "Relay builds" "cd relay && npm run build && cd .."
test "Web builds" "cd web && npm run build && cd .."

echo ""
echo -e "${BLUE}━━━ Configuration Tests ━━━${NC}"
echo ""

test "Relay .env exists" "[ -f relay/.env ]"
test "Web .env.local exists" "[ -f web/.env.local ]"
test "Companion config template exists" "[ -f companion/dist/config.yaml ]"

echo ""
echo -e "${BLUE}━━━ Security Tests ━━━${NC}"
echo ""

test "JWT secret is strong" "[ ${#JWT_SECRET} -ge 32 ]"
test "Secrets not in git" "! git ls-files | grep -q .env"
test "Config not in git" "! git ls-files | grep -q .deploy-config"

echo ""
echo -e "${BLUE}━━━ Integration Tests ━━━${NC}"
echo ""

# Create test user (if Supabase service key available)
if [ -n "$SUPABASE_SERVICE_KEY" ]; then
    echo "Creating test user..."
    TEST_EMAIL="test-$(date +%s)@example.com"
    TEST_PASSWORD="TestPass123!"

    SIGNUP_RESPONSE=$(curl -sf -X POST "${SUPABASE_URL}/auth/v1/signup" \
        -H "apikey: ${SUPABASE_ANON_KEY}" \
        -H "Content-Type: application/json" \
        -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASSWORD}\"}" 2>&1)

    if echo "$SIGNUP_RESPONSE" | grep -q "id"; then
        echo -e "${GREEN}✓${NC} Test user created"
        ((TESTS_PASSED++))

        # Extract access token
        ACCESS_TOKEN=$(echo "$SIGNUP_RESPONSE" | jq -r '.access_token')

        if [ -n "$ACCESS_TOKEN" ] && [ "$ACCESS_TOKEN" != "null" ]; then
            # Test authenticated endpoint
            test_with_output "Authenticated API call" \
                "curl -sf ${RELAY_URL}/api/sessions -H 'Authorization: Bearer ${ACCESS_TOKEN}'" \
                "sessions\|error"
        fi
    else
        echo -e "${YELLOW}⚠${NC}  Could not create test user (may already exist)"
    fi
fi

echo ""
echo -e "${BLUE}━━━ Performance Tests ━━━${NC}"
echo ""

# Test relay response time
echo -n "Testing: Relay response time... "
RELAY_TIME=$(curl -o /dev/null -sf -w "%{time_total}" ${RELAY_URL}/health)
if (( $(echo "$RELAY_TIME < 1.0" | bc -l) )); then
    echo -e "${GREEN}✓ PASS${NC} (${RELAY_TIME}s)"
    ((TESTS_PASSED++))
else
    echo -e "${YELLOW}⚠ SLOW${NC} (${RELAY_TIME}s)"
fi

# Test web app response time
echo -n "Testing: Web app response time... "
WEB_TIME=$(curl -o /dev/null -sf -w "%{time_total}" ${WEB_URL})
if (( $(echo "$WEB_TIME < 2.0" | bc -l) )); then
    echo -e "${GREEN}✓ PASS${NC} (${WEB_TIME}s)"
    ((TESTS_PASSED++))
else
    echo -e "${YELLOW}⚠ SLOW${NC} (${WEB_TIME}s)"
fi

echo ""
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

# Summary
TOTAL_TESTS=$((TESTS_PASSED + TESTS_FAILED))

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}╔════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║  All Tests Passed! ✓                           ║${NC}"
    echo -e "${GREEN}╚════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "  ${GREEN}${TESTS_PASSED}/${TOTAL_TESTS} tests passed${NC}"
    echo ""
    echo "Your deployment is working correctly!"
    echo ""
else
    echo -e "${RED}╔════════════════════════════════════════════════╗${NC}"
    echo -e "${RED}║  Some Tests Failed                             ║${NC}"
    echo -e "${RED}╚════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "  ${GREEN}${TESTS_PASSED} passed${NC}"
    echo -e "  ${RED}${TESTS_FAILED} failed${NC}"
    echo -e "  ${BLUE}${TOTAL_TESTS} total${NC}"
    echo ""
    echo "Review the failures above and re-run tests after fixing."
    echo ""
    exit 1
fi
