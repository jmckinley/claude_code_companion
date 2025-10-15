# Deployment Guide

## Prerequisites

- Cloudflare account (Workers + Pages)
- Supabase account
- Stripe account
- Domain name (optional)

---

## 1. Supabase Setup

### Create Project

1. Go to https://supabase.com/dashboard
2. Create new project
3. Note your project URL and anon key

### Configure Authentication

1. Navigate to **Authentication → Providers**
2. Enable desired providers:
   - Email (enabled by default)
   - Google OAuth
   - GitHub OAuth
   - Apple OAuth

3. Set redirect URLs:
   - Development: `http://localhost:5173/auth/callback`
   - Production: `https://app.yourdomain.com/auth/callback`

### Database Schema

The relay will manage its own D1 database, so no additional Supabase schema is needed. Supabase handles auth only.

---

## 2. Stripe Setup

### Create Products

1. Go to https://dashboard.stripe.com/products
2. Create two products:

**Pro Plan:**
- Name: Claude Code Companion Pro
- Price: $29/month
- Billing: Recurring
- Save price ID as `STRIPE_PRICE_PRO`

**Team Plan:**
- Name: Claude Code Companion Team
- Price: $49/month per seat
- Billing: Recurring
- Save price ID as `STRIPE_PRICE_TEAM`

### Create Usage Metering Product

1. Create product: "AI Usage Overage"
2. Add metered price:
   - Unit: "$0.01 per unit"
   - Billing: Usage-based
   - Aggregation: Sum
   - Save price ID as `STRIPE_PRICE_USAGE`

### Configure Webhooks

1. Go to **Developers → Webhooks**
2. Add endpoint: `https://relay.yourdomain.com/webhooks/stripe`
3. Select events:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`
4. Save webhook secret as `STRIPE_WEBHOOK_SECRET`

### Enable Stripe Tax

1. Go to **Settings → Tax**
2. Enable Stripe Tax
3. Configure tax settings for your business location

---

## 3. Cloudflare Relay (Workers)

### Install Wrangler

```bash
npm install -g wrangler
wrangler login
```

### Create D1 Database

```bash
cd relay
wrangler d1 create claude-companion-db
```

Note the database ID from output.

### Run Migrations

```bash
wrangler d1 migrations apply claude-companion-db
```

### Create R2 Bucket

```bash
wrangler r2 bucket create claude-companion-storage
```

### Configure Secrets

```bash
cd relay

# Supabase
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_JWT_SECRET

# Stripe
wrangler secret put STRIPE_SECRET_KEY
wrangler secret put STRIPE_WEBHOOK_SECRET

# JWT signing
wrangler secret put JWT_SECRET  # Generate with: openssl rand -hex 32

# API keys
wrangler secret put ANTHROPIC_API_KEY
```

### Update wrangler.toml

Edit `relay/wrangler.toml`:

```toml
name = "claude-companion-relay"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[vars]
APP_URL = "https://app.yourdomain.com"
STRIPE_PRICE_PRO = "price_xxx"  # From Stripe dashboard
STRIPE_PRICE_TEAM = "price_xxx"
STRIPE_PRICE_USAGE = "price_xxx"

[[d1_databases]]
binding = "DB"
database_name = "claude-companion-db"
database_id = "your-database-id"

[[r2_buckets]]
binding = "STORAGE"
bucket_name = "claude-companion-storage"

[[durable_objects.bindings]]
name = "SESSION"
class_name = "Session"
script_name = "claude-companion-relay"

[[durable_objects.bindings]]
name = "ANALYTICS"
class_name = "Analytics"
script_name = "claude-companion-relay"
```

### Deploy

```bash
cd relay
npm install
npm run build
wrangler deploy
```

Your relay will be live at: `https://claude-companion-relay.your-subdomain.workers.dev`

### Custom Domain (Optional)

```bash
wrangler route add relay.yourdomain.com claude-companion-relay
```

---

## 4. Web PWA (Cloudflare Pages)

### Configure Environment Variables

Create `web/.env.production`:

```bash
VITE_SUPABASE_URL=https://yourproject.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_RELAY_URL=wss://relay.yourdomain.com/ws
VITE_API_URL=https://relay.yourdomain.com
```

### Build and Deploy

```bash
cd web
npm install
npm run build

# Deploy to Cloudflare Pages
npx wrangler pages deploy dist --project-name claude-companion
```

Your app will be live at: `https://claude-companion.pages.dev`

### Custom Domain

1. Go to Cloudflare Pages dashboard
2. Navigate to your project → Custom domains
3. Add domain: `app.yourdomain.com`
4. Update DNS records as instructed

### Update Supabase Redirects

After deploying, update Supabase redirect URLs:
1. Go to Supabase → Authentication → URL Configuration
2. Update redirect URLs to production domain

---

## 5. Companion Distribution

### Build Binaries

```bash
cd companion
make build

# Or build for all platforms
make build-all
```

This creates binaries in `companion/bin/`:
- `companion-darwin-amd64` (macOS Intel)
- `companion-darwin-arm64` (macOS Apple Silicon)
- `companion-linux-amd64` (Linux)
- `companion-linux-arm64` (Linux ARM)
- `companion-windows-amd64.exe` (Windows)

### Create Distribution Package

```bash
# macOS example
cd companion
mkdir -p dist/macos
cp bin/companion-darwin-arm64 dist/macos/companion
cp config.example.yaml dist/macos/config.yaml

# Edit config.yaml with production values
cat > dist/macos/config.yaml <<EOF
relay:
  url: wss://relay.yourdomain.com/ws
  reconnect: true
device:
  name: "My Mac"
claude:
  path: "/usr/local/bin/claude-code"
EOF

# Create installer script
cat > dist/macos/install.sh <<'EOF'
#!/bin/bash
set -e

echo "Installing Claude Code Companion..."

# Copy binary
sudo mkdir -p /usr/local/bin
sudo cp companion /usr/local/bin/
sudo chmod +x /usr/local/bin/companion

# Copy config
mkdir -p ~/.config/claude-companion
cp config.yaml ~/.config/claude-companion/

echo "Installation complete!"
echo "Run 'companion --help' to get started"
EOF

chmod +x dist/macos/install.sh

# Create .tar.gz
cd dist
tar -czf claude-companion-macos.tar.gz macos/
```

### Distribute

Options:
1. **GitHub Releases**: Upload binaries as release assets
2. **Homebrew**: Create Homebrew formula
3. **Direct Download**: Host on your domain

---

## 6. Testing End-to-End

### 1. Test Web App

1. Visit `https://app.yourdomain.com`
2. Sign up with email/password
3. Verify you can log in
4. Check dashboard loads

### 2. Test Device Pairing

1. In web app, go to "Pair Device"
2. Note the 6-digit code
3. On computer with companion installed:
   ```bash
   companion pair --code 123456
   ```
4. Verify pairing succeeds and token is saved

### 3. Test Session

1. Start companion:
   ```bash
   companion start
   ```
2. In terminal with companion running:
   ```bash
   claude-code
   ```
3. In web app, navigate to Sessions
4. Verify you see your active session
5. Click session to open terminal
6. Type in web terminal, verify it appears in local terminal
7. Type in local terminal, verify it appears in web terminal

### 4. Test Cost Tracking

1. In web terminal, send a message to Claude:
   ```
   What is 2 + 2?
   ```
2. Wait for response
3. Verify cost appears in session header
4. Check dashboard shows session with cost

### 5. Test Billing

1. In web app, go to "Billing"
2. Click "Upgrade to Pro"
3. Complete Stripe checkout (use test card: 4242 4242 4242 4242)
4. Verify redirect back to app
5. Verify subscription shows as active
6. Click "Manage Subscription"
7. Verify Stripe customer portal loads

### 6. Test Webhooks

1. In Stripe dashboard, go to test event
2. Trigger `invoice.payment_succeeded` event
3. Check Cloudflare Workers logs:
   ```bash
   wrangler tail
   ```
4. Verify webhook was received and processed

---

## 7. Monitoring

### Cloudflare Workers

```bash
# Tail logs
wrangler tail

# View analytics
wrangler analytics
```

### Check Health

```bash
curl https://relay.yourdomain.com/health
# Should return: OK

curl https://app.yourdomain.com
# Should return: 200
```

### Stripe Dashboard

- Monitor subscriptions: https://dashboard.stripe.com/subscriptions
- Check webhooks: https://dashboard.stripe.com/webhooks
- View usage: https://dashboard.stripe.com/usage

### Supabase Dashboard

- Monitor auth: https://supabase.com/dashboard/project/_/auth/users
- Check API usage: https://supabase.com/dashboard/project/_/settings/api

---

## 8. Environment Variables Reference

### Relay (Cloudflare Workers)

**Secrets (via `wrangler secret put`):**
- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_JWT_SECRET` - Supabase JWT secret (Settings → API)
- `STRIPE_SECRET_KEY` - Stripe secret key (sk_live_xxx)
- `STRIPE_WEBHOOK_SECRET` - Stripe webhook secret (whsec_xxx)
- `JWT_SECRET` - Random 32-byte hex string for device JWT signing
- `ANTHROPIC_API_KEY` - Anthropic API key

**Variables (in wrangler.toml):**
- `APP_URL` - Web app URL
- `STRIPE_PRICE_PRO` - Stripe Pro plan price ID
- `STRIPE_PRICE_TEAM` - Stripe Team plan price ID
- `STRIPE_PRICE_USAGE` - Stripe usage metering price ID

### Web (Cloudflare Pages)

**Build environment variables:**
- `VITE_SUPABASE_URL` - Supabase project URL
- `VITE_SUPABASE_ANON_KEY` - Supabase anon/public key
- `VITE_RELAY_URL` - Relay WebSocket URL (wss://...)
- `VITE_API_URL` - Relay HTTP API URL (https://...)

### Companion (Local Config)

**~/.config/claude-companion/config.yaml:**
```yaml
relay:
  url: wss://relay.yourdomain.com/ws
  reconnect: true
device:
  name: "My Computer"
claude:
  path: "/usr/local/bin/claude-code"
```

---

## 9. Security Checklist

- [ ] All secrets set via `wrangler secret put` (not in code)
- [ ] JWT_SECRET is strong random value (32+ bytes)
- [ ] Supabase RLS policies configured
- [ ] Stripe webhook signature verification enabled
- [ ] CORS configured correctly (APP_URL)
- [ ] Rate limiting enabled
- [ ] HTTPS enforced
- [ ] Device tokens expire (30 days)
- [ ] Supabase session refresh working

---

## 10. Troubleshooting

### Relay Not Responding

```bash
# Check deployment
wrangler deployments list

# Check logs
wrangler tail

# Test health
curl https://relay.yourdomain.com/health
```

### WebSocket Connection Failed

- Verify relay URL is `wss://` not `ws://`
- Check CORS settings in relay
- Verify auth token is valid
- Check Cloudflare Workers logs

### Stripe Webhooks Not Working

- Verify webhook secret is correct
- Check endpoint URL matches deployed relay
- Test with Stripe CLI:
  ```bash
  stripe listen --forward-to https://relay.yourdomain.com/webhooks/stripe
  ```

### Authentication Issues

- Clear browser storage: `localStorage.clear()`
- Verify Supabase redirect URLs match
- Check JWT_SECRET is set
- Verify SUPABASE_JWT_SECRET matches Supabase settings

### Database Errors

```bash
# Check D1 database
wrangler d1 execute claude-companion-db --command "SELECT * FROM user_profiles LIMIT 1"

# Re-run migrations
wrangler d1 migrations apply claude-companion-db
```

---

## 11. Production Checklist

- [ ] Supabase project created and configured
- [ ] Stripe products and prices created
- [ ] Stripe webhooks configured
- [ ] D1 database created and migrated
- [ ] R2 bucket created
- [ ] All secrets set in Cloudflare Workers
- [ ] Relay deployed to Cloudflare Workers
- [ ] Web app deployed to Cloudflare Pages
- [ ] Custom domains configured
- [ ] Companion binaries built for all platforms
- [ ] End-to-end testing complete
- [ ] Monitoring and logging enabled
- [ ] Security checklist verified

---

## 12. Next Steps After Deployment

1. **Create Landing Page**: Marketing site explaining the product
2. **Set Up Analytics**: Google Analytics or Plausible
3. **Add Support**: Help documentation, chat widget
4. **Monitoring**: Set up alerts for errors/downtime
5. **Backups**: Configure D1 backups
6. **CDN**: Use Cloudflare CDN for static assets
7. **Email**: Set up transactional emails (Supabase supports this)

---

## Support

For issues or questions:
- Check logs: `wrangler tail`
- Review documentation in `/docs`
- Test with Stripe test mode first
- Use Supabase test project for development

**Congratulations! Your Claude Code Companion Pro is now live! 🚀**
