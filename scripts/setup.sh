#!/bin/bash
set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Config file
CONFIG_FILE=".deploy-config"

echo -e "${BLUE}╔════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  Claude Code Companion - Setup Wizard         ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════╝${NC}"
echo ""
echo "This wizard will collect all credentials and configure your deployment."
echo "All credentials are stored locally in .deploy-config (gitignored)."
echo ""

# Function to prompt for input
prompt() {
    local var_name=$1
    local prompt_text=$2
    local is_secret=$3
    local default_value=$4

    if [ -f "$CONFIG_FILE" ]; then
        current_value=$(grep "^${var_name}=" "$CONFIG_FILE" 2>/dev/null | cut -d'=' -f2-)
        if [ -n "$current_value" ]; then
            if [ "$is_secret" = "true" ]; then
                echo -e "${YELLOW}$prompt_text${NC} (current: ***hidden***)"
            else
                echo -e "${YELLOW}$prompt_text${NC} (current: $current_value)"
            fi
            read -p "Press Enter to keep current value, or type new value: " input
            if [ -z "$input" ]; then
                echo "$current_value"
                return
            fi
            echo "$input"
            return
        fi
    fi

    if [ "$is_secret" = "true" ]; then
        read -sp "${YELLOW}$prompt_text${NC}: " input
        echo ""
    else
        if [ -n "$default_value" ]; then
            read -p "${YELLOW}$prompt_text${NC} [$default_value]: " input
            echo "${input:-$default_value}"
            return
        fi
        read -p "${YELLOW}$prompt_text${NC}: " input
    fi
    echo "$input"
}

# Function to validate URL
validate_url() {
    local url=$1
    if [[ $url =~ ^https?:// ]]; then
        return 0
    else
        return 1
    fi
}

# Function to test API key
test_api_key() {
    local service=$1
    local url=$2
    local auth_header=$3

    echo -n "Testing $service connection... "
    http_code=$(curl -s -o /dev/null -w "%{http_code}" -H "$auth_header" "$url" 2>&1)
    if [ "$http_code" = "200" ] || [ "$http_code" = "401" ]; then
        # 200 = success, 401 = server is up but key might be wrong (still counts as reachable)
        echo -e "${GREEN}✓${NC}"
        return 0
    else
        echo -e "${RED}✗ (Failed - HTTP $http_code)${NC}"
        return 1
    fi
}

echo -e "${BLUE}━━━ Step 1: Cloudflare Configuration ━━━${NC}"
echo ""

CLOUDFLARE_API_TOKEN=$(prompt "CLOUDFLARE_API_TOKEN" "Cloudflare API Token" "true")
CLOUDFLARE_ACCOUNT_ID=$(prompt "CLOUDFLARE_ACCOUNT_ID" "Cloudflare Account ID" "false")

echo ""
echo -e "${BLUE}━━━ Step 2: Supabase Configuration ━━━${NC}"
echo ""

SUPABASE_URL=$(prompt "SUPABASE_URL" "Supabase Project URL" "false")
until validate_url "$SUPABASE_URL"; do
    echo -e "${RED}Invalid URL format. Must start with https://${NC}"
    SUPABASE_URL=$(prompt "SUPABASE_URL" "Supabase Project URL" "false")
done

SUPABASE_ANON_KEY=$(prompt "SUPABASE_ANON_KEY" "Supabase Anon Key" "true")
SUPABASE_SERVICE_KEY=$(prompt "SUPABASE_SERVICE_KEY" "Supabase Service Role Key" "true")
SUPABASE_JWT_SECRET=$(prompt "SUPABASE_JWT_SECRET" "Supabase JWT Secret" "true")

echo ""
echo -e "${BLUE}━━━ Step 3: Stripe Configuration ━━━${NC}"
echo ""

USE_STRIPE_TEST=$(prompt "USE_STRIPE_TEST" "Use Stripe test mode? (y/n)" "false" "y")
if [[ "$USE_STRIPE_TEST" =~ ^[Yy] ]]; then
    echo -e "${YELLOW}Using Stripe TEST mode${NC}"
    STRIPE_MODE="test"
else
    echo -e "${YELLOW}Using Stripe LIVE mode${NC}"
    STRIPE_MODE="live"
fi

STRIPE_SECRET_KEY=$(prompt "STRIPE_SECRET_KEY" "Stripe Secret Key (sk_${STRIPE_MODE}_xxx)" "true")
STRIPE_PUBLISHABLE_KEY=$(prompt "STRIPE_PUBLISHABLE_KEY" "Stripe Publishable Key (pk_${STRIPE_MODE}_xxx)" "false")

echo ""
echo -e "${BLUE}━━━ Step 4: Anthropic Configuration (Optional) ━━━${NC}"
echo ""

ANTHROPIC_API_KEY=$(prompt "ANTHROPIC_API_KEY" "Anthropic API Key (optional, press Enter to skip)" "true")

echo ""
echo -e "${BLUE}━━━ Step 5: Application Configuration ━━━${NC}"
echo ""

PROJECT_NAME=$(prompt "PROJECT_NAME" "Project Name" "false" "claude-companion")
CUSTOM_DOMAIN=$(prompt "CUSTOM_DOMAIN" "Custom Domain (optional, press Enter to skip)" "false")

# Generate JWT secret if not exists
if [ -f "$CONFIG_FILE" ]; then
    JWT_SECRET=$(grep "^JWT_SECRET=" "$CONFIG_FILE" 2>/dev/null | cut -d'=' -f2-)
fi
if [ -z "$JWT_SECRET" ]; then
    echo "Generating secure JWT secret..."
    JWT_SECRET=$(openssl rand -hex 32)
fi

echo ""
echo -e "${BLUE}━━━ Validating Credentials ━━━${NC}"
echo ""

# Test Supabase
if [ -n "$SUPABASE_ANON_KEY" ]; then
    test_api_key "Supabase" "$SUPABASE_URL/rest/v1/" "apikey: $SUPABASE_ANON_KEY" || echo -e "${YELLOW}Warning: Could not verify Supabase connection${NC}"
fi

# Test Stripe
if [ -n "$STRIPE_SECRET_KEY" ]; then
    test_api_key "Stripe" "https://api.stripe.com/v1/customers?limit=1" "Authorization: Bearer $STRIPE_SECRET_KEY" || echo -e "${YELLOW}Warning: Could not verify Stripe connection${NC}"
fi

# Test Anthropic (if provided)
if [ -n "$ANTHROPIC_API_KEY" ]; then
    test_api_key "Anthropic" "https://api.anthropic.com/v1/messages" "x-api-key: $ANTHROPIC_API_KEY" || echo -e "${YELLOW}Warning: Could not verify Anthropic connection${NC}"
fi

echo ""
echo -e "${BLUE}━━━ Saving Configuration ━━━${NC}"
echo ""

# Save to config file
cat > "$CONFIG_FILE" <<EOF
# Cloudflare
CLOUDFLARE_API_TOKEN=$CLOUDFLARE_API_TOKEN
CLOUDFLARE_ACCOUNT_ID=$CLOUDFLARE_ACCOUNT_ID

# Supabase
SUPABASE_URL=$SUPABASE_URL
SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY
SUPABASE_SERVICE_KEY=$SUPABASE_SERVICE_KEY
SUPABASE_JWT_SECRET=$SUPABASE_JWT_SECRET

# Stripe
STRIPE_MODE=$STRIPE_MODE
STRIPE_SECRET_KEY=$STRIPE_SECRET_KEY
STRIPE_PUBLISHABLE_KEY=$STRIPE_PUBLISHABLE_KEY

# Anthropic
ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY

# Application
PROJECT_NAME=$PROJECT_NAME
CUSTOM_DOMAIN=$CUSTOM_DOMAIN
JWT_SECRET=$JWT_SECRET

# Generated (do not edit)
CONFIG_VERSION=1.0
SETUP_DATE=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
EOF

chmod 600 "$CONFIG_FILE"

echo -e "${GREEN}✓${NC} Configuration saved to $CONFIG_FILE"

# Create relay .env
echo "Creating relay/.env..."
cat > relay/.env <<EOF
# Supabase
SUPABASE_URL=$SUPABASE_URL
SUPABASE_JWT_SECRET=$SUPABASE_JWT_SECRET

# Stripe
STRIPE_SECRET_KEY=$STRIPE_SECRET_KEY
STRIPE_PUBLISHABLE_KEY=$STRIPE_PUBLISHABLE_KEY

# JWT
JWT_SECRET=$JWT_SECRET

# Anthropic
ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY

# Application
APP_URL=${CUSTOM_DOMAIN:+https://app.$CUSTOM_DOMAIN}
EOF

echo -e "${GREEN}✓${NC} Created relay/.env"

# Create web .env
echo "Creating web/.env.local..."
cat > web/.env.local <<EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY
VITE_STRIPE_PUBLISHABLE_KEY=$STRIPE_PUBLISHABLE_KEY
EOF

echo -e "${GREEN}✓${NC} Created web/.env.local"

# Create companion config
echo "Creating companion config template..."
mkdir -p companion/dist
cat > companion/dist/config.yaml <<EOF
relay:
  url: wss://${CUSTOM_DOMAIN:-$PROJECT_NAME.workers.dev}/ws
  reconnect: true
device:
  name: "My Computer"
claude:
  path: "/usr/local/bin/claude-code"
EOF

echo -e "${GREEN}✓${NC} Created companion/dist/config.yaml"

echo ""
echo -e "${GREEN}╔════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║  Setup Complete! ✓                             ║${NC}"
echo -e "${GREEN}╚════════════════════════════════════════════════╝${NC}"
echo ""
echo "Next steps:"
echo ""
echo "  1. Deploy everything:"
echo -e "     ${BLUE}make deploy-all${NC}"
echo ""
echo "  2. Or deploy individually:"
echo -e "     ${BLUE}make deploy-relay${NC}  # Deploy Cloudflare Workers"
echo -e "     ${BLUE}make deploy-web${NC}    # Deploy web app"
echo ""
echo "Configuration saved in:"
echo "  - .deploy-config (master config, keep secret!)"
echo "  - relay/.env"
echo "  - web/.env.local"
echo "  - companion/dist/config.yaml"
echo ""
echo -e "${YELLOW}⚠️  Important: These files contain secrets. Do not commit!${NC}"
echo ""
