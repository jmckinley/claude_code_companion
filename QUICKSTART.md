# Quick Start - Automated Deployment

Get Claude Code Companion Pro deployed in **under 10 minutes** with minimal manual work.

---

## What You'll Have

After following this guide:
- ✅ Live web app on Cloudflare Pages
- ✅ Relay API on Cloudflare Workers
- ✅ Stripe subscriptions configured ($29/mo Pro, $49/mo Team)
- ✅ Companion installers for all platforms
- ✅ Ready to accept paying customers

---

## Prerequisites (5 minutes)

Create these accounts (free tiers available for testing):

### 1. Cloudflare
- Sign up: https://dash.cloudflare.com/sign-up
- Create API token: https://dash.cloudflare.com/profile/api-tokens
  - Use "Edit Cloudflare Workers" template
  - Save token (starts with `...`)

### 2. Supabase
- Sign up: https://supabase.com/dashboard
- Create new project
- Go to Settings → API, copy:
  - Project URL
  - anon/public key
  - service_role key
  - JWT Secret (Settings → API → JWT Settings)

### 3. Stripe
- Sign up: https://dashboard.stripe.com/register
- Use test mode for now
- Go to Developers → API keys, copy:
  - Publishable key (pk_test_xxx)
  - Secret key (sk_test_xxx)

### 4. Anthropic (optional)
- Sign up: https://console.anthropic.com
- Create API key: https://console.anthropic.com/settings/keys

---

## Step 1: Clone Repository

```bash
git clone https://github.com/yourorg/claude-companion.git
cd claude-companion
```

---

## Step 2: Install Dependencies

```bash
# Install Node.js dependencies
make install

# Install Wrangler (Cloudflare CLI)
npm install -g wrangler

# Login to Cloudflare
wrangler login
```

---

## Step 3: Run Setup Wizard (2 minutes)

This collects all your credentials **once** and configures everything:

```bash
make setup
```

The wizard will:
1. ✅ Prompt for all API keys and credentials
2. ✅ Validate connections to all services
3. ✅ Create `.deploy-config` (saved locally, never committed)
4. ✅ Generate `.env` files for all components
5. ✅ Test all API connections

**Example interaction:**

```
╔════════════════════════════════════════════════╗
║  Claude Code Companion - Setup Wizard         ║
╚════════════════════════════════════════════════╝

━━━ Step 1: Cloudflare Configuration ━━━

Cloudflare API Token: ************************************
Cloudflare Account ID: abc123...

Testing Cloudflare connection... ✓

━━━ Step 2: Supabase Configuration ━━━

Supabase Project URL: https://xxx.supabase.co
Supabase Anon Key: ************************************
Supabase Service Role Key: ************************************
Supabase JWT Secret: ************************************

Testing Supabase connection... ✓

━━━ Step 3: Stripe Configuration ━━━

Use Stripe test mode? (y/n) [y]: y
Stripe Secret Key (sk_test_xxx): ************************************
Stripe Publishable Key (pk_test_xxx): pk_test_...

Testing Stripe connection... ✓

━━━ Step 4: Anthropic Configuration (Optional) ━━━

Anthropic API Key (optional, press Enter to skip): ************************************

Testing Anthropic connection... ✓

━━━ Step 5: Application Configuration ━━━

Project Name [claude-companion]:
Custom Domain (optional, press Enter to skip):

━━━ Saving Configuration ━━━

✓ Configuration saved to .deploy-config
✓ Created relay/.env
✓ Created web/.env.local
✓ Created companion/dist/config.yaml

╔════════════════════════════════════════════════╗
║  Setup Complete! ✓                             ║
╚════════════════════════════════════════════════╝

Next steps:

  1. Deploy everything:
     make deploy-all

  2. Or deploy individually:
     make deploy-relay  # Deploy Cloudflare Workers
     make deploy-web    # Deploy web app
```

---

## Step 4: Deploy Everything (Fully Automated)

```bash
make deploy-all
```

This **single command** does:

1. ✅ Creates D1 database in Cloudflare
2. ✅ Runs database migrations (8 tables)
3. ✅ Creates R2 bucket for file storage
4. ✅ Sets all secrets in Cloudflare Workers
5. ✅ Creates Stripe products (Pro $29/mo, Team $49/mo)
6. ✅ Creates Stripe usage metering product
7. ✅ Configures Stripe webhooks automatically
8. ✅ Builds and deploys relay to Cloudflare Workers
9. ✅ Builds and deploys web app to Cloudflare Pages
10. ✅ Builds companion binaries (macOS, Linux, Windows)
11. ✅ Generates installers for all platforms
12. ✅ Runs end-to-end tests
13. ✅ Outputs URLs and status

**Output:**

```
╔════════════════════════════════════════════════╗
║  Claude Code Companion - Automated Deployment  ║
╚════════════════════════════════════════════════╝

━━━ Step 1: Installing Relay Dependencies ━━━
✓ Dependencies installed

━━━ Step 2: Installing Web Dependencies ━━━
✓ Dependencies installed

━━━ Step 3: Setting Up Cloudflare Infrastructure ━━━
Creating D1 database: claude-companion-db
✓ D1 database created: abc123...
Running database migrations...
✓ Migrations applied
Creating R2 bucket: claude-companion-storage
✓ R2 bucket created

━━━ Step 4: Setting Cloudflare Secrets ━━━
✓ All secrets configured

━━━ Step 5: Configuring Stripe Products ━━━
Creating Stripe products...
✓ Pro product created: prod_xxx ($29/month)
✓ Team product created: prod_yyy ($49/month)
✓ Usage product created: prod_zzz ($0.01/unit)

━━━ Step 6: Deploying Relay to Cloudflare Workers ━━━
Building and deploying relay...
✓ Relay deployed to: https://claude-companion-relay.your-subdomain.workers.dev

━━━ Step 7: Configuring Stripe Webhooks ━━━
Creating Stripe webhook...
✓ Stripe webhook configured

━━━ Step 8: Deploying Web App to Cloudflare Pages ━━━
Building web app...
Deploying to Cloudflare Pages...
✓ Web app deployed to: https://claude-companion.pages.dev

━━━ Step 9: Updating Supabase Configuration ━━━
Action Required:
Update Supabase redirect URLs manually:
  1. Go to: https://supabase.com/dashboard/project/_/auth/url-configuration
  2. Add redirect URL: https://claude-companion.pages.dev/auth/callback

Press Enter when done...

━━━ Step 10: Building Companion Binaries ━━━
Building for all platforms...
✓ Binaries built:
  - companion-darwin-arm64 (7.9M)
  - companion-darwin-amd64 (8.1M)
  - companion-linux-amd64 (7.8M)
  - companion-linux-arm64 (7.6M)
  - companion-windows-amd64.exe (8.0M)

━━━ Step 11: Running Tests ━━━
Testing relay health endpoint... ✓
Testing web app... ✓

╔════════════════════════════════════════════════╗
║  Deployment Complete! 🚀                       ║
╚════════════════════════════════════════════════╝

Your application is live:

  Relay:  https://claude-companion-relay.your-subdomain.workers.dev
  Web:    https://claude-companion.pages.dev

Next steps:

  1. Visit web app: https://claude-companion.pages.dev
  2. Create an account
  3. Install companion:
     cd companion/bin && ./companion-*-your-platform

Companion installers available in:
  ./companion/bin/

Monitor logs:
  make logs

View status:
  make status
```

---

## Step 5: Test Your Deployment

```bash
# Run comprehensive end-to-end tests
make test-e2e
```

This tests:
- ✅ Relay health endpoints
- ✅ Web app accessibility
- ✅ API endpoints
- ✅ Supabase authentication
- ✅ Stripe integration
- ✅ Database connectivity
- ✅ R2 storage
- ✅ Companion binaries
- ✅ Build processes
- ✅ Security configuration

---

## Step 6: Use Your Application

### Create an Account

1. Visit your web app URL (from deployment output)
2. Click "Sign Up"
3. Enter email and password
4. Verify email (check inbox)
5. Log in

### Install Companion

On your development machine:

```bash
# macOS
cd companion/dist
tar -xzf macos-installer.tar.gz
cd macos
./install.sh

# Linux
cd companion/dist
tar -xzf linux-installer.tar.gz
cd linux
./install.sh

# Windows
cd companion/dist
unzip windows-installer.zip
cd windows
# Right-click install.bat → Run as administrator
```

### Pair Your Device

1. In web app, go to "Pair Device"
2. Copy the 6-digit code
3. In terminal:
   ```bash
   claude-companion pair --code 123456
   ```
4. Start companion:
   ```bash
   claude-companion start
   ```

### Start a Session

1. In your terminal (where companion is running):
   ```bash
   claude-code
   ```
2. In web app, go to "Sessions"
3. Click your active session
4. You'll see your terminal in the browser!
5. Type in either location, see it in both

---

## Optional: Custom Domain

If you have a domain:

```bash
make setup-domain DOMAIN=yourdomain.com
```

This will:
- Configure Cloudflare DNS
- Add custom domains to Workers and Pages
- Update CORS settings
- Update Supabase redirects
- Update Stripe webhooks

---

## Monitoring & Management

### View Live Logs

```bash
make logs
```

### Check Deployment Status

```bash
make status
```

Output:
```
Relay: https://claude-companion-relay.workers.dev ✓
Web:   https://claude-companion.pages.dev ✓
```

### View Analytics

```bash
make analytics
```

---

## Troubleshooting

### Deployment Failed

```bash
# Check configuration
cat .deploy-config

# Re-run setup
make setup

# Try deploying again
make deploy-all
```

### Tests Failing

```bash
# Check individual services
curl https://your-relay-url.workers.dev/health
curl https://your-web-url.pages.dev

# View logs
make logs
```

### Stripe Not Working

- Verify webhook URL in Stripe dashboard matches relay URL
- Check webhook secret is set: `cd relay && wrangler secret list`
- Test with Stripe CLI:
  ```bash
  stripe listen --forward-to https://your-relay-url.workers.dev/webhooks/stripe
  ```

### Companion Won't Connect

- Check relay URL in `~/.config/claude-companion/config.yaml`
- Verify device is paired: `claude-companion status`
- Check logs: `tail -f /tmp/claude-companion.out`

---

## Updating After Code Changes

```bash
# Deploy just relay
make deploy-relay

# Deploy just web
make deploy-web

# Rebuild companion
make build-companion

# Re-run all tests
make test-e2e
```

---

## Going to Production

### Switch Stripe to Live Mode

1. Re-run setup:
   ```bash
   make setup
   ```
2. When asked "Use Stripe test mode?", answer `n`
3. Enter live API keys
4. Re-deploy:
   ```bash
   make deploy-all
   ```

### Enable Stripe Tax

1. Go to: https://dashboard.stripe.com/settings/tax
2. Click "Enable Stripe Tax"
3. Configure your business location
4. Tax will be calculated automatically

### Activate Account

Complete Stripe account activation:
- Business details
- Bank account
- Identity verification

---

## Commands Reference

```bash
# Setup (one time)
make setup                # Interactive setup wizard

# Deployment
make deploy-all           # Deploy everything
make deploy-relay         # Deploy relay only
make deploy-web           # Deploy web only
make deploy-stripe        # Configure Stripe only

# Building
make build                # Build all
make build-companion      # Build binaries
make build-installers     # Build platform installers

# Testing
make test                 # Run all tests
make test-e2e             # Run end-to-end tests

# Monitoring
make logs                 # Tail live logs
make status               # Check status
make analytics            # View analytics

# Development
make dev                  # Start all services locally
make clean                # Clean build artifacts
```

---

## What You Did vs What Was Automated

### You Did (5-10 minutes total):
1. ✅ Created accounts (Cloudflare, Supabase, Stripe)
2. ✅ Ran `make setup` once (answered prompts)
3. ✅ Ran `make deploy-all` once (clicked Enter)
4. ✅ Updated Supabase redirect URL (one click)

### Automation Did (everything else):
- Created all infrastructure
- Configured all services
- Set all secrets
- Created Stripe products
- Configured webhooks
- Built all binaries
- Generated installers
- Deployed everything
- Ran all tests

---

## Next Steps

1. **Distribute companion**: Upload installers to GitHub Releases
2. **Marketing**: Create landing page
3. **Analytics**: Add Google Analytics
4. **Support**: Set up help docs
5. **Monitoring**: Configure alerts
6. **Scale**: Add more features!

---

## Support

If something goes wrong:

1. Check logs: `make logs`
2. Check status: `make status`
3. Run tests: `make test-e2e`
4. Review configuration: `cat .deploy-config`
5. Re-run setup: `make setup`

---

**Congratulations! You're live with minimal manual work! 🚀**

Total time: **~10 minutes**
Manual steps: **~5 actions**
Everything else: **Fully automated**
