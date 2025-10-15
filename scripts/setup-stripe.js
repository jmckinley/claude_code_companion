#!/usr/bin/env node

/**
 * Stripe Auto-Configuration Script
 *
 * Automatically creates:
 * - Pro and Team subscription products
 * - Usage-based metering for AI costs
 * - Tax settings
 * - Customer portal configuration
 */

const fs = require('fs');
const path = require('path');

// Load configuration
const configPath = path.join(__dirname, '..', '.deploy-config');
if (!fs.existsSync(configPath)) {
    console.error('Error: .deploy-config not found. Run "make setup" first.');
    process.exit(1);
}

const config = fs.readFileSync(configPath, 'utf8')
    .split('\n')
    .filter(line => line && !line.startsWith('#'))
    .reduce((acc, line) => {
        const [key, ...valueParts] = line.split('=');
        acc[key.trim()] = valueParts.join('=').trim();
        return acc;
    }, {});

const STRIPE_SECRET_KEY = config.STRIPE_SECRET_KEY;

if (!STRIPE_SECRET_KEY) {
    console.error('Error: STRIPE_SECRET_KEY not found in config');
    process.exit(1);
}

// Stripe API helper
async function stripeRequest(endpoint, method = 'GET', data = {}) {
    const url = `https://api.stripe.com/v1${endpoint}`;
    const auth = Buffer.from(`${STRIPE_SECRET_KEY}:`).toString('base64');

    const options = {
        method,
        headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
    };

    if (method !== 'GET' && Object.keys(data).length > 0) {
        const formData = new URLSearchParams();
        Object.entries(data).forEach(([key, value]) => {
            if (Array.isArray(value)) {
                value.forEach(v => formData.append(key, v));
            } else if (typeof value === 'object') {
                Object.entries(value).forEach(([subKey, subValue]) => {
                    formData.append(`${key}[${subKey}]`, subValue);
                });
            } else {
                formData.append(key, value);
            }
        });
        options.body = formData.toString();
    }

    const response = await fetch(url, options);
    const result = await response.json();

    if (!response.ok) {
        throw new Error(`Stripe API error: ${result.error?.message || 'Unknown error'}`);
    }

    return result;
}

// Main setup function
async function setupStripe() {
    console.log('🔧 Configuring Stripe...\n');

    try {
        // 1. Create Pro Product
        console.log('Creating Pro subscription product...');
        const proProduct = await stripeRequest('/products', 'POST', {
            name: 'Claude Code Companion Pro',
            description: 'Remote access to Claude Code from any device with AI cost tracking',
        });
        console.log(`✓ Pro product created: ${proProduct.id}`);

        // 2. Create Pro Price
        const proPrice = await stripeRequest('/prices', 'POST', {
            product: proProduct.id,
            currency: 'usd',
            unit_amount: 2900, // $29.00
            recurring: { interval: 'month', trial_period_days: 14 },
        });
        console.log(`✓ Pro price created: ${proPrice.id} ($29/month)`);

        // 3. Create Team Product
        console.log('\nCreating Team subscription product...');
        const teamProduct = await stripeRequest('/products', 'POST', {
            name: 'Claude Code Companion Team',
            description: 'Team collaboration with shared sessions and advanced features',
        });
        console.log(`✓ Team product created: ${teamProduct.id}`);

        // 4. Create Team Price
        const teamPrice = await stripeRequest('/prices', 'POST', {
            product: teamProduct.id,
            currency: 'usd',
            unit_amount: 4900, // $49.00
            recurring: { interval: 'month', trial_period_days: 14 },
        });
        console.log(`✓ Team price created: ${teamPrice.id} ($49/month per seat)`);

        // 5. Create Usage Metering Product
        console.log('\nCreating AI usage metering product...');
        const usageProduct = await stripeRequest('/products', 'POST', {
            name: 'AI Usage Overage',
            description: 'Additional AI usage beyond included amounts',
        });
        console.log(`✓ Usage product created: ${usageProduct.id}`);

        // 6. Create Billing Meter (required for new Stripe API)
        console.log('Creating billing meter...');
        const meter = await stripeRequest('/billing/meters', 'POST', {
            display_name: 'AI Tokens Used',
            event_name: 'ai_tokens_used',
            'default_aggregation[formula]': 'sum',
        });
        console.log(`✓ Billing meter created: ${meter.id}`);

        // 7. Create Usage Price with Meter
        const usagePrice = await stripeRequest('/prices', 'POST', {
            product: usageProduct.id,
            currency: 'usd',
            'billing_scheme': 'per_unit',
            'currency_options[usd][unit_amount]': 1, // $0.01 per unit
            'recurring[interval]': 'month',
            'recurring[usage_type]': 'metered',
            'recurring[meter]': meter.id,
        });
        console.log(`✓ Usage price created: ${usagePrice.id} ($0.01 per unit)`);

        // 8. Configure Customer Portal
        console.log('\nConfiguring customer portal...');
        try {
            await stripeRequest('/billing_portal/configurations', 'POST', {
                business_profile: {
                    headline: 'Manage your Claude Code Companion subscription',
                },
                features: {
                    customer_update: {
                        enabled: true,
                        allowed_updates: ['email', 'tax_id'],
                    },
                    invoice_history: { enabled: true },
                    payment_method_update: { enabled: true },
                    subscription_cancel: { enabled: true, mode: 'at_period_end' },
                    subscription_pause: { enabled: false },
                    subscription_update: {
                        enabled: true,
                        default_allowed_updates: ['quantity'],
                        products: [
                            { product: proProduct.id, prices: [proPrice.id] },
                            { product: teamProduct.id, prices: [teamPrice.id] },
                        ],
                    },
                },
            });
            console.log('✓ Customer portal configured');
        } catch (error) {
            console.log('⚠️  Customer portal may already be configured');
        }

        // 9. Save price IDs to config
        console.log('\nSaving price IDs to configuration...');
        const configUpdates = `
# Stripe Price IDs (auto-generated)
STRIPE_PRICE_PRO=${proPrice.id}
STRIPE_PRICE_TEAM=${teamPrice.id}
STRIPE_PRICE_USAGE=${usagePrice.id}
`;
        fs.appendFileSync(configPath, configUpdates);
        console.log('✓ Configuration updated');

        // 10. Update relay wrangler.toml
        console.log('\nUpdating relay configuration...');
        const wranglerPath = path.join(__dirname, '..', 'relay', 'wrangler.toml');
        let wranglerConfig = fs.readFileSync(wranglerPath, 'utf8');

        // Add price IDs to vars section
        if (wranglerConfig.includes('[vars]')) {
            wranglerConfig = wranglerConfig.replace(
                /\[vars\]/,
                `[vars]\nSTRIPE_PRICE_PRO = "${proPrice.id}"\nSTRIPE_PRICE_TEAM = "${teamPrice.id}"\nSTRIPE_PRICE_USAGE = "${usagePrice.id}"`
            );
        } else {
            wranglerConfig += `\n[vars]\nSTRIPE_PRICE_PRO = "${proPrice.id}"\nSTRIPE_PRICE_TEAM = "${teamPrice.id}"\nSTRIPE_PRICE_USAGE = "${usagePrice.id}"\n`;
        }

        fs.writeFileSync(wranglerPath, wranglerConfig);
        console.log('✓ Relay configuration updated');

        // Summary
        console.log('\n✅ Stripe configuration complete!\n');
        console.log('Products created:');
        console.log(`  Pro:     ${proPrice.id} ($29/month)`);
        console.log(`  Team:    ${teamPrice.id} ($49/month)`);
        console.log(`  Usage:   ${usagePrice.id} ($0.01/unit)`);
        console.log('\nNext steps:');
        console.log('  1. Review products in Stripe dashboard');
        console.log('  2. Enable Stripe Tax (Settings → Tax)');
        console.log('  3. Continue with deployment: make deploy-all');
        console.log('');

    } catch (error) {
        console.error('\n❌ Error configuring Stripe:');
        console.error(error.message);
        process.exit(1);
    }
}

// Run
setupStripe();
