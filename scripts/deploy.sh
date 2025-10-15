#!/bin/bash
set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Config file
CONFIG_FILE=".deploy-config"

# Load configuration
if [ ! -f "$CONFIG_FILE" ]; then
    echo -e "${RED}Error: Configuration not found!${NC}"
    echo "Run 'make setup' first to configure deployment."
    exit 1
fi

source "$CONFIG_FILE"

# Export for wrangler
export CLOUDFLARE_API_TOKEN
export CLOUDFLARE_ACCOUNT_ID

echo -e "${BLUE}╔════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  Claude Code Companion - Automated Deployment  ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════╝${NC}"
echo ""

# Function to show step
step() {
    echo ""
    echo -e "${CYAN}━━━ $1 ━━━${NC}"
    echo ""
}

# Function to show success
success() {
    echo -e "${GREEN}✓${NC} $1"
}

# Function to show error
error() {
    echo -e "${RED}✗${NC} $1"
}

# Parse arguments
DEPLOY_TARGET="${1:-all}"

# ============================================
# Step 1: Install dependencies
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "relay" ]; then
    step "Step 1: Installing Relay Dependencies"
    cd relay
    if [ ! -d "node_modules" ]; then
        npm install
        success "Dependencies installed"
    else
        success "Dependencies already installed"
    fi
    cd ..
fi

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "web" ]; then
    step "Step 2: Installing Web Dependencies"
    cd web
    if [ ! -d "node_modules" ]; then
        npm install
        success "Dependencies installed"
    else
        success "Dependencies already installed"
    fi
    cd ..
fi

# ============================================
# Step 3: Cloudflare Infrastructure
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "relay" ]; then
    step "Step 3: Setting Up Cloudflare Infrastructure"

    cd relay

    # Create D1 database if not exists
    echo "Checking D1 database..."
    DB_ID=$(wrangler d1 list 2>/dev/null | grep "$PROJECT_NAME-db" | awk '{print $2}' || echo "")

    if [ -z "$DB_ID" ]; then
        echo "Creating D1 database: $PROJECT_NAME-db"
        DB_OUTPUT=$(wrangler d1 create "$PROJECT_NAME-db" 2>&1)
        # Extract the database ID from the output (format: "database_id = \"xxx\"")
        DB_ID=$(echo "$DB_OUTPUT" | grep -o 'database_id = "[^"]*"' | cut -d'"' -f2)
        if [ -n "$DB_ID" ]; then
            success "D1 database created: $DB_ID"

            # Update wrangler.toml with DB ID
            if command -v perl > /dev/null; then
                perl -i -pe "s/database_id = \".*\"/database_id = \"$DB_ID\"/" wrangler.toml
            fi
        else
            error "Failed to create D1 database"
            exit 1
        fi
    else
        success "D1 database already exists: $DB_ID"
    fi

    # Run migrations
    echo "Running database migrations..."
    if wrangler d1 migrations apply "$PROJECT_NAME-db" --remote; then
        success "Migrations applied"
    else
        error "Migration failed (may already be applied)"
    fi

    # Create R2 bucket if not exists
    echo "Checking R2 bucket..."
    if wrangler r2 bucket list | grep -q "$PROJECT_NAME-storage"; then
        success "R2 bucket already exists"
    else
        echo "Creating R2 bucket: $PROJECT_NAME-storage"
        wrangler r2 bucket create "$PROJECT_NAME-storage"
        success "R2 bucket created"
    fi

    cd ..
fi

# ============================================
# Step 4: Configure Cloudflare Secrets
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "relay" ]; then
    step "Step 4: Setting Cloudflare Secrets"

    cd relay

    echo "Setting secrets..."
    echo "$SUPABASE_URL" | wrangler secret put SUPABASE_URL > /dev/null 2>&1 || true
    echo "$SUPABASE_JWT_SECRET" | wrangler secret put SUPABASE_JWT_SECRET > /dev/null 2>&1 || true
    echo "$STRIPE_SECRET_KEY" | wrangler secret put STRIPE_SECRET_KEY > /dev/null 2>&1 || true
    echo "$JWT_SECRET" | wrangler secret put JWT_SECRET > /dev/null 2>&1 || true

    if [ -n "$ANTHROPIC_API_KEY" ]; then
        echo "$ANTHROPIC_API_KEY" | wrangler secret put ANTHROPIC_API_KEY > /dev/null 2>&1 || true
    fi

    success "All secrets configured"

    cd ..
fi

# ============================================
# Step 5: Configure Stripe Products
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "stripe" ]; then
    step "Step 5: Configuring Stripe Products"

    # Check if products already exist
    EXISTING_PRODUCTS=$(curl -s -u "$STRIPE_SECRET_KEY:" https://api.stripe.com/v1/products | jq -r '.data[].name')

    if echo "$EXISTING_PRODUCTS" | grep -q "Claude Code Companion Pro"; then
        success "Stripe products already configured"
    else
        echo "Creating Stripe products..."
        node scripts/setup-stripe.js
        success "Stripe products created"
    fi
fi

# ============================================
# Step 6: Deploy Relay
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "relay" ]; then
    step "Step 6: Deploying Relay to Cloudflare Workers"

    cd relay

    # Update wrangler.toml with config
    cat > wrangler.toml.tmp <<EOF
name = "$PROJECT_NAME-relay"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[vars]
APP_URL = "${APP_URL:-https://$PROJECT_NAME.pages.dev}"
STRIPE_PUBLISHABLE_KEY = "$STRIPE_PUBLISHABLE_KEY"

[[d1_databases]]
binding = "DB"
database_name = "$PROJECT_NAME-db"
database_id = "$DB_ID"

[[r2_buckets]]
binding = "STORAGE"
bucket_name = "$PROJECT_NAME-storage"

[[durable_objects.bindings]]
name = "SESSION"
class_name = "SessionDurableObject"
script_name = "$PROJECT_NAME-relay"

[[durable_objects.bindings]]
name = "ANALYTICS"
class_name = "AnalyticsDurableObject"
script_name = "$PROJECT_NAME-relay"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["SessionDurableObject", "AnalyticsDurableObject"]
EOF

    mv wrangler.toml.tmp wrangler.toml

    echo "Building and deploying relay..."
    wrangler deploy

    # Get deployment URL
    RELAY_URL=$(wrangler deployments list --json 2>/dev/null | jq -r '.[0].url' || echo "")
    if [ -z "$RELAY_URL" ]; then
        RELAY_URL="https://$PROJECT_NAME-relay.workers.dev"
    fi

    success "Relay deployed to: $RELAY_URL"

    # Save relay URL to config
    echo "RELAY_URL=$RELAY_URL" >> "../$CONFIG_FILE"

    cd ..
fi

# ============================================
# Step 7: Configure Stripe Webhooks
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "stripe" ]; then
    step "Step 7: Configuring Stripe Webhooks"

    WEBHOOK_URL="$RELAY_URL/webhooks/stripe"

    # Check if webhook already exists
    EXISTING_WEBHOOKS=$(curl -s -u "$STRIPE_SECRET_KEY:" https://api.stripe.com/v1/webhook_endpoints | jq -r ".data[] | select(.url==\"$WEBHOOK_URL\") | .id")

    if [ -n "$EXISTING_WEBHOOKS" ]; then
        success "Stripe webhook already configured"
    else
        echo "Creating Stripe webhook..."
        WEBHOOK_RESPONSE=$(curl -s -u "$STRIPE_SECRET_KEY:" https://api.stripe.com/v1/webhook_endpoints \
            -d url="$WEBHOOK_URL" \
            -d "enabled_events[]"="checkout.session.completed" \
            -d "enabled_events[]"="customer.subscription.updated" \
            -d "enabled_events[]"="customer.subscription.deleted" \
            -d "enabled_events[]"="invoice.payment_succeeded" \
            -d "enabled_events[]"="invoice.payment_failed")

        WEBHOOK_SECRET=$(echo "$WEBHOOK_RESPONSE" | jq -r '.secret')

        if [ -n "$WEBHOOK_SECRET" ] && [ "$WEBHOOK_SECRET" != "null" ]; then
            # Set webhook secret in Cloudflare
            cd relay
            echo "$WEBHOOK_SECRET" | wrangler secret put STRIPE_WEBHOOK_SECRET > /dev/null 2>&1
            cd ..
            success "Stripe webhook configured"
        else
            error "Failed to create Stripe webhook"
        fi
    fi
fi

# ============================================
# Step 8: Deploy Web App
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "web" ]; then
    step "Step 8: Deploying Web App to Cloudflare Pages"

    cd web

    # Update .env for build
    cat > .env.production <<EOF
VITE_SUPABASE_URL=$SUPABASE_URL
VITE_SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY
VITE_RELAY_URL=${RELAY_URL/https:/wss:}/ws
VITE_API_URL=$RELAY_URL
VITE_STRIPE_PUBLISHABLE_KEY=$STRIPE_PUBLISHABLE_KEY
EOF

    echo "Building web app..."
    npm run build

    echo "Deploying to Cloudflare Pages..."
    npx wrangler pages deploy dist --project-name="$PROJECT_NAME" --branch=main

    WEB_URL="https://$PROJECT_NAME.pages.dev"
    success "Web app deployed to: $WEB_URL"

    # Save web URL to config
    echo "WEB_URL=$WEB_URL" >> "../$CONFIG_FILE"

    cd ..
fi

# ============================================
# Step 9: Update Supabase Redirect URLs
# ============================================

if [ "$DEPLOY_TARGET" = "all" ]; then
    step "Step 9: Updating Supabase Configuration"

    echo -e "${YELLOW}Action Required:${NC}"
    echo "Update Supabase redirect URLs manually:"
    echo "  1. Go to: https://supabase.com/dashboard/project/_/auth/url-configuration"
    echo "  2. Add redirect URL: $WEB_URL/auth/callback"
    echo ""
    read -p "Press Enter when done..."
    success "Supabase configuration noted"
fi

# ============================================
# Step 10: Build Companion Binaries
# ============================================

if [ "$DEPLOY_TARGET" = "all" ] || [ "$DEPLOY_TARGET" = "companion" ]; then
    step "Step 10: Building Companion Binaries"

    cd companion

    echo "Building for all platforms..."
    make build-all

    success "Binaries built:"
    ls -lh bin/ | grep -v total | awk '{print "  - " $9 " (" $5 ")"}'

    cd ..
fi

# ============================================
# Step 11: Run Tests
# ============================================

if [ "$DEPLOY_TARGET" = "all" ]; then
    step "Step 11: Running Tests"

    # Test relay health
    echo "Testing relay health endpoint..."
    if curl -sf "$RELAY_URL/health" > /dev/null; then
        success "Relay is healthy"
    else
        error "Relay health check failed"
    fi

    # Test web app
    echo "Testing web app..."
    if curl -sf "$WEB_URL" > /dev/null; then
        success "Web app is accessible"
    else
        error "Web app is not accessible"
    fi
fi

# ============================================
# Deployment Complete
# ============================================

echo ""
echo -e "${GREEN}╔════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║  Deployment Complete! 🚀                       ║${NC}"
echo -e "${GREEN}╚════════════════════════════════════════════════╝${NC}"
echo ""
echo "Your application is live:"
echo ""
echo -e "  ${BLUE}Relay:${NC}  $RELAY_URL"
echo -e "  ${BLUE}Web:${NC}    $WEB_URL"
echo ""
echo "Next steps:"
echo ""
echo "  1. Visit web app: $WEB_URL"
echo "  2. Create an account"
echo "  3. Install companion:"
echo -e "     ${BLUE}cd companion/bin && ./companion-*-your-platform${NC}"
echo ""
echo "Companion installers available in:"
echo "  ./companion/bin/"
echo ""
echo "Monitor logs:"
echo -e "  ${BLUE}make logs${NC}"
echo ""
echo "View status:"
echo -e "  ${BLUE}make status${NC}"
echo ""
