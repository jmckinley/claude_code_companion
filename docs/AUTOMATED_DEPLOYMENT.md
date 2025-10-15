# Automated Deployment - Zero Manual Work

## Overview

This guide sets up **one-time account configuration**, then **everything else is automated**.

You do:
1. Create accounts (5 minutes)
2. Run setup wizard once (2 minutes)
3. Run deploy script (automated)

I do:
- Database migrations
- Secret management
- Cloudflare deployments
- Stripe product creation
- Webhook configuration
- Binary building and packaging
- Testing and validation

---

## Phase 1: One-Time Account Setup (You Do This Once)

### 1. Cloudflare Account

1. Sign up: https://dash.cloudflare.com/sign-up
2. Go to: https://dash.cloudflare.com/profile/api-tokens
3. Click "Create Token" → Use "Edit Cloudflare Workers" template
4. Save token → **Copy this**

### 2. Supabase Account

1. Sign up: https://supabase.com/dashboard
2. Create new project (choose region, set database password)
3. Go to: Settings → API
4. Copy:
   - **Project URL** (https://xxx.supabase.co)
   - **anon/public key** (starts with eyJ...)
   - **service_role key** (starts with eyJ...)
5. Go to: Settings → API → JWT Settings
6. Copy: **JWT Secret** (long string)

### 3. Stripe Account

1. Sign up: https://dashboard.stripe.com/register
2. Activate account (provide business details)
3. Go to: Developers → API keys
4. Copy:
   - **Publishable key** (pk_live_xxx or pk_test_xxx)
   - **Secret key** (sk_live_xxx or sk_test_xxx)

### 4. Anthropic Account (Optional)

1. Sign up: https://console.anthropic.com
2. Go to: API Keys
3. Copy: **API Key** (sk-ant-xxx)

---

## Phase 2: Run Setup Wizard (Automated Configuration)

Run this once to configure everything:

```bash
make setup
```

This will:
1. Prompt for all credentials (saved securely)
2. Validate all API keys
3. Create `.env` files
4. Test all connections
5. Generate deployment config

---

## Phase 3: Deploy Everything (Fully Automated)

```bash
make deploy-all
```

This single command:
1. Creates D1 database
2. Runs migrations
3. Creates R2 bucket
4. Sets all Cloudflare secrets
5. Deploys relay worker
6. Creates Stripe products
7. Configures Stripe webhooks
8. Builds web app
9. Deploys to Cloudflare Pages
10. Builds companion binaries (all platforms)
11. Generates installers
12. Runs end-to-end tests
13. Outputs URLs and status

---

## What You'll Have After Running `make deploy-all`

- ✅ Relay live at: `https://claude-companion-relay.your-subdomain.workers.dev`
- ✅ Web app live at: `https://claude-companion.pages.dev`
- ✅ Companion installers in: `./dist/`
- ✅ Stripe products configured
- ✅ Webhooks connected
- ✅ All tests passed
- ✅ Ready for users

---

## Optional: Custom Domain Setup

If you have a domain:

```bash
make setup-domain DOMAIN=yourdomain.com
```

This will:
1. Configure Cloudflare DNS
2. Add custom domain to Workers
3. Add custom domain to Pages
4. Update CORS settings
5. Update Supabase redirects
6. Update Stripe webhooks

---

## Updating After Changes

```bash
# Deploy just relay
make deploy-relay

# Deploy just web
make deploy-web

# Rebuild companion binaries
make build-companion

# Re-run tests
make test-e2e
```

---

## Rollback

```bash
# Rollback to previous deployment
make rollback
```

---

## Monitoring

```bash
# Watch live logs
make logs

# Check status
make status

# View analytics
make analytics
```

---

## Summary

**You do once:**
```bash
# 1. Create accounts (5 min)
# 2. Run setup
make setup

# 3. Deploy everything
make deploy-all
```

**That's it. Everything else is automated.**
