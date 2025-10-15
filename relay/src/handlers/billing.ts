/**
 * Billing Handler
 *
 * Complete Stripe integration for subscriptions and usage metering
 */

import type { Env } from '../index';
import Stripe from 'stripe';

export async function handleBilling(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const userId = request.headers.get('x-user-id')!;
  const email = request.headers.get('x-user-email')!;

  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: '2024-11-20.acacia',
    httpClient: Stripe.createFetchHttpClient(),
  });

  // POST /api/billing/checkout - Create checkout session
  if (url.pathname === '/api/billing/checkout' && request.method === 'POST') {
    const { tier, seats = 1 } = await request.json<{ tier: 'pro' | 'team'; seats?: number }>();

    try {
      // Get or create Stripe customer
      let customerId = await getStripeCustomerId(userId, env);

      if (!customerId) {
        const customer = await stripe.customers.create({
          email,
          metadata: { userId },
        });
        customerId = customer.id;

        // Save customer ID
        await env.DB.prepare(
          'UPDATE user_profiles SET stripe_customer_id = ? WHERE user_id = ?'
        )
          .bind(customerId, userId)
          .run();
      }

      // Create checkout session
      const priceId = tier === 'pro' ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_TEAM;

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        mode: 'subscription',
        line_items: [
          {
            price: priceId,
            quantity: seats,
          },
        ],
        success_url: `${env.APP_URL}/billing?success=true`,
        cancel_url: `${env.APP_URL}/billing?canceled=true`,
        subscription_data: {
          trial_period_days: 14,
          metadata: {
            userId,
            tier,
          },
        },
        automatic_tax: {
          enabled: true,
        },
        allow_promotion_codes: true,
      });

      return Response.json({ checkoutUrl: session.url });
    } catch (error: any) {
      console.error('Checkout error:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }
  }

  // POST /api/billing/portal - Create customer portal session
  if (url.pathname === '/api/billing/portal' && request.method === 'POST') {
    try {
      const customerId = await getStripeCustomerId(userId, env);

      if (!customerId) {
        return Response.json({ error: 'No customer found' }, { status: 404 });
      }

      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${env.APP_URL}/billing`,
      });

      return Response.json({ portalUrl: session.url });
    } catch (error: any) {
      console.error('Portal error:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }
  }

  // GET /api/billing/usage - Get current usage
  if (url.pathname === '/api/billing/usage' && request.method === 'GET') {
    try {
      const subscriptionItemId = await getSubscriptionItemId(userId, env);

      if (!subscriptionItemId) {
        return Response.json({
          total: 0,
          includedAmount: 0,
          overageAmount: 0,
          estimatedCost: 0,
        });
      }

      const usageRecords = await stripe.subscriptionItems.listUsageRecordSummaries(
        subscriptionItemId,
        { limit: 1 }
      );

      const totalUnits = usageRecords.data[0]?.total_usage || 0;
      const includedUnits = 1000; // First $10 included
      const overageUnits = Math.max(0, totalUnits - includedUnits);

      return Response.json({
        total: totalUnits / 100,
        includedAmount: Math.min(totalUnits, includedUnits) / 100,
        overageAmount: overageUnits / 100,
        estimatedCost: overageUnits / 100,
      });
    } catch (error: any) {
      console.error('Usage error:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }
  }

  // POST /api/billing/report-usage - Report AI usage (internal)
  if (url.pathname === '/api/billing/report-usage' && request.method === 'POST') {
    const { cost, sessionId } = await request.json<{ cost: number; sessionId: string }>();

    try {
      const subscriptionItemId = await getSubscriptionItemId(userId, env);

      if (subscriptionItemId) {
        // Convert $4.50 → 450 units (1 unit = $0.01)
        const quantity = Math.round(cost * 100);

        await stripe.subscriptionItems.createUsageRecord(
          subscriptionItemId,
          {
            quantity,
            timestamp: Math.floor(Date.now() / 1000),
            action: 'increment',
          },
          {
            idempotencyKey: `${sessionId}-${Date.now()}`,
          }
        );
      }

      return Response.json({ success: true });
    } catch (error: any) {
      console.error('Report usage error:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }
  }

  return new Response('Not Found', { status: 404 });
}

/**
 * Handle Stripe webhook events
 */
export async function handleStripeWebhook(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const sig = request.headers.get('stripe-signature');

  if (!sig) {
    return new Response('No signature', { status: 400 });
  }

  const body = await request.text();
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: '2024-11-20.acacia',
  });

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, sig, env.STRIPE_WEBHOOK_SECRET);
  } catch (error: any) {
    console.error('Webhook signature verification failed:', error.message);
    return new Response('Invalid signature', { status: 400 });
  }

  console.log('Stripe webhook:', event.type);

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId || session.client_reference_id;
        const subscriptionId = session.subscription as string;

        if (userId) {
          await env.DB.prepare(
            `UPDATE user_profiles
             SET stripe_customer_id = ?,
                 stripe_subscription_id = ?,
                 tier = ?,
                 status = 'active',
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = ?`
          )
            .bind(session.customer, subscriptionId, session.metadata?.tier || 'pro', userId)
            .run();
        }
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const userId = subscription.metadata.userId;

        if (userId) {
          await env.DB.prepare(
            `UPDATE user_profiles
             SET status = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = ?`
          )
            .bind(subscription.status, userId)
            .run();
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const userId = subscription.metadata.userId;

        if (userId) {
          await env.DB.prepare(
            `UPDATE user_profiles
             SET status = 'cancelled',
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = ?`
          )
            .bind(userId)
            .run();
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        // Reset monthly counters if new billing period
        if (invoice.billing_reason === 'subscription_cycle') {
          const customerId = invoice.customer as string;
          await env.DB.prepare(
            `UPDATE user_profiles
             SET sessions_this_month = 0,
                 last_usage_reset = CURRENT_DATE,
                 updated_at = CURRENT_TIMESTAMP
             WHERE stripe_customer_id = ?`
          )
            .bind(customerId)
            .run();
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = invoice.customer as string;

        await env.DB.prepare(
          `UPDATE user_profiles
           SET status = 'past_due',
               updated_at = CURRENT_TIMESTAMP
           WHERE stripe_customer_id = ?`
        )
          .bind(customerId)
          .run();
        break;
      }
    }

    return Response.json({ received: true });
  } catch (error: any) {
    console.error('Webhook handler error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

/**
 * Get Stripe customer ID for user
 */
async function getStripeCustomerId(userId: string, env: Env): Promise<string | null> {
  const result = await env.DB.prepare(
    'SELECT stripe_customer_id FROM user_profiles WHERE user_id = ?'
  )
    .bind(userId)
    .first();

  return (result?.stripe_customer_id as string) || null;
}

/**
 * Get Stripe subscription item ID for usage metering
 */
async function getSubscriptionItemId(userId: string, env: Env): Promise<string | null> {
  const result = await env.DB.prepare(
    'SELECT stripe_subscription_item_id FROM user_profiles WHERE user_id = ?'
  )
    .bind(userId)
    .first();

  return (result?.stripe_subscription_item_id as string) || null;
}
