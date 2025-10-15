/**
 * Webhooks Handler
 *
 * Handle incoming webhooks from external services (Stripe, etc.)
 */

import type { Env } from '../index';

export async function handleWebhooks(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);

  // Stripe webhooks are handled in billing.ts
  if (url.pathname === '/webhooks/stripe') {
    // Import billing handler dynamically
    const { handleStripeWebhook } = await import('./billing');
    return handleStripeWebhook(request, env, ctx);
  }

  // Placeholder for other webhooks
  if (url.pathname === '/webhooks/jira') {
    return Response.json({ message: 'Jira webhook not implemented yet' });
  }

  if (url.pathname === '/webhooks/slack') {
    return Response.json({ message: 'Slack webhook not implemented yet' });
  }

  return new Response('Not Found', { status: 404 });
}
