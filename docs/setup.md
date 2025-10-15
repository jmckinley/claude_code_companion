# Setup Guide

Complete guide to getting Claude Code Companion Pro running locally.

## Prerequisites

### Required
- **Go 1.21+** - [Download](https://go.dev/dl/)
- **Node.js 20+** - [Download](https://nodejs.org/)
- **Claude Code** - [Install](https://claude.com/claude-code)
- **Wrangler CLI** - `npm install -g wrangler`

### Accounts Needed
- **Supabase** - [Sign up](https://supabase.com) (free tier OK)
- **Stripe** - [Sign up](https://stripe.com) (test mode)
- **Cloudflare** - [Sign up](https://cloudflare.com) (Workers free tier)

## Step 1: Clone & Install

```bash
# Clone the repository
git clone https://github.com/yourorg/claude-companion
cd claude-companion

# Install all dependencies
make install

# This will:
# - Download Go modules
# - Install npm packages for relay
# - Install npm packages for web
```

## Step 2: Supabase Setup

### Create Project
1. Go to [supabase.com/dashboard](https://supabase.com/dashboard)
2. Click "New Project"
3. Name: "claude-companion"
4. Generate a strong database password
5. Choose region closest to you

### Get Credentials
1. Go to Project Settings → API
2. Copy:
   - Project URL: `https://xxxxx.supabase.co`
   - `anon` public key
   - `service_role` secret key (keep this safe!)

### Run Database Migrations
```bash
# Install Supabase CLI
brew install supabase/tap/supabase

# Link to your project
supabase link --project-ref YOUR_PROJECT_REF

# Run migrations
supabase db push
```

Or manually run the SQL in `docs/sql/supabase-schema.sql` via the Supabase dashboard.

### Enable Auth Providers
1. Go to Authentication → Providers
2. Enable:
   - Email (default)
   - Google OAuth ([setup guide](https://supabase.com/docs/guides/auth/social-login/auth-google))
   - GitHub OAuth ([setup guide](https://supabase.com/docs/guides/auth/social-login/auth-github))
   - Apple ([setup guide](https://supabase.com/docs/guides/auth/social-login/auth-apple))
3. Set redirect URLs:
   - `http://localhost:5173/auth/callback` (dev)
   - `https://app.claudecompanion.com/auth/callback` (prod)

## Step 3: Stripe Setup

### Create Products
1. Go to [dashboard.stripe.com/test/products](https://dashboard.stripe.com/test/products)
2. Create "Pro Monthly":
   - Name: "Claude Code Companion Pro"
   - Price: $29/month
   - Recurring billing
   - Add lookup key: `pro_monthly`
3. Create "Team Monthly":
   - Name: "Claude Code Companion Team"
   - Price: $49/month
   - Recurring billing
   - Add lookup key: `team_monthly`
4. Create "AI Usage":
   - Name: "AI Usage Overage"
   - Usage-based pricing
   - Price: $0.01 per unit
   - Billing scheme: Tiered
   - Add lookup key: `ai_usage`

### Enable Stripe Tax
1. Go to Settings → Tax
2. Click "Enable Stripe Tax"
3. Configure your business address
4. Stripe will automatically calculate tax for all jurisdictions

### Setup Customer Portal
1. Go to Settings → Billing → Customer Portal
2. Enable portal
3. Configure allowed actions:
   - ✅ Update payment method
   - ✅ View invoices
   - ✅ Cancel subscription
   - ✅ Update quantity (for Team plan)

### Get API Keys
1. Go to Developers → API keys
2. Copy "Publishable key" (starts with `pk_test_`)
3. Copy "Secret key" (starts with `sk_test_`) - **Keep this safe!**

### Setup Webhook
1. Go to Developers → Webhooks
2. Click "Add endpoint"
3. URL: `http://localhost:8787/webhooks/stripe` (dev) or `https://relay.claudecompanion.com/webhooks/stripe` (prod)
4. Select events:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`
5. Copy webhook secret (starts with `whsec_`)

## Step 4: Cloudflare Setup

### Create D1 Database
```bash
cd relay

# Create database
wrangler d1 create companion-db

# Copy the database_id from output, add to wrangler.toml
# [[d1_databases]]
# binding = "DB"
# database_name = "companion-db"
# database_id = "xxxxx"

# Run migrations
wrangler d1 migrations apply companion-db
```

### Create R2 Buckets
```bash
# Recordings bucket
wrangler r2 bucket create companion-recordings

# Uploads bucket
wrangler r2 bucket create companion-uploads
```

### Create Queue
```bash
wrangler queues create analytics-events
```

## Step 5: Environment Configuration

### Relay
```bash
cd relay
cp .env.example .env

# Edit .env with your values
nano .env
```

Fill in:
```bash
SUPABASE_URL=https://xxxxx.supabase.co
SUPABASE_ANON_KEY=eyJhbGc...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGc... # Keep secret!

STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_PRO=price_...
STRIPE_PRICE_TEAM=price_...
STRIPE_PRICE_AI_USAGE=price_...

JWT_SECRET=$(openssl rand -hex 32)
```

Set Cloudflare secrets:
```bash
echo "your-supabase-service-role-key" | wrangler secret put SUPABASE_SERVICE_ROLE_KEY
echo "sk_test_..." | wrangler secret put STRIPE_SECRET_KEY
echo "whsec_..." | wrangler secret put STRIPE_WEBHOOK_SECRET
```

### Web
```bash
cd ../web
cp .env.example .env.local

# Edit .env.local
nano .env.local
```

Fill in:
```bash
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGc...

VITE_RELAY_URL=ws://localhost:8787
VITE_API_URL=http://localhost:8787

VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
```

### Companion
```bash
cd ../companion
cp .env.example .env

# Companion will auto-configure on first run
# You'll pair it via the web interface
```

## Step 6: Generate VAPID Keys (Web Push)

```bash
cd relay
npx web-push generate-vapid-keys

# Copy output to .env:
# VAPID_PUBLIC_KEY=...
# VAPID_PRIVATE_KEY=...
# VAPID_SUBJECT=mailto:support@claudecompanion.com

# Also add public key to web/.env.local:
# VITE_VAPID_PUBLIC_KEY=...
```

## Step 7: Run Development Servers

Open 3 terminal windows:

### Terminal 1: Relay
```bash
cd relay
npm run dev

# Should see:
# ⛅️ wrangler 3.22.1
# ⎔ Starting local server...
# ⎔ Ready on http://localhost:8787
```

### Terminal 2: Web
```bash
cd web
npm run dev

# Should see:
# VITE v5.0.8  ready in 234 ms
# ➜  Local:   http://localhost:5173/
```

### Terminal 3: Companion
```bash
cd companion
go run cmd/companion/main.go --dev --log-level=debug

# Should see:
# [INFO] Companion starting (dev mode)
# [INFO] Connecting to relay: ws://localhost:8787
# [INFO] Connected successfully
# [WARN] Device not paired. Visit http://localhost:5173/pair
```

## Step 8: Pair Your Device

1. Open browser: http://localhost:5173
2. Sign up / log in with Supabase auth
3. Go to "Add Device"
4. You'll see a pairing code (6 digits)
5. In Companion terminal, enter the code when prompted
6. Device paired! ✅

## Step 9: Start Your First Session

1. In web app, click "New Session"
2. Companion will spawn `claude-code` process
3. Terminal should appear in browser
4. Type commands, see live output
5. Watch cost tracker update in real-time

## Verification Checklist

- [ ] Relay running on :8787
- [ ] Web running on :5173
- [ ] Companion connected (green status)
- [ ] Can authenticate (Supabase)
- [ ] Can start session
- [ ] Terminal input/output works
- [ ] Cost tracking updates
- [ ] File upload works
- [ ] Notifications enabled (browser permission)

## Troubleshooting

### Companion won't connect
```bash
# Check relay is running
curl http://localhost:8787/health

# Check WebSocket endpoint
websocat ws://localhost:8787/ws

# Check logs
cd companion && cat companion.log
```

### Auth not working
- Verify Supabase URL/keys in web/.env.local
- Check redirect URLs in Supabase dashboard
- Clear browser localStorage: `localStorage.clear()`

### Stripe webhook failing
```bash
# Use Stripe CLI for local testing
stripe listen --forward-to localhost:8787/webhooks/stripe

# Use webhook secret from CLI output
# Add to relay/.env as STRIPE_WEBHOOK_SECRET
```

### Database errors
```bash
# Check D1 migrations ran
cd relay
wrangler d1 migrations list companion-db

# Re-run if needed
wrangler d1 migrations apply companion-db --remote
```

## Next Steps

- [Architecture Overview](./architecture.md)
- [Security Model](./security.md)
- [API Reference](./api/README.md)
- [Mobile Guide](./mobile-guide.md)

## Getting Help

- GitHub Issues: [yourorg/claude-companion/issues](https://github.com/yourorg/claude-companion/issues)
- Discord: [discord.gg/claude-companion](https://discord.gg/claude-companion)
- Email: support@claudecompanion.com
