/**
 * Authentication Middleware
 *
 * Verifies Supabase JWT tokens and enriches requests with user info.
 */

import type { Env } from '../index';
import { createClient } from '@supabase/supabase-js';

export interface AuthUser {
  userId: string;
  email: string;
  tier: 'free' | 'pro' | 'team';
  status: 'active' | 'trialing' | 'past_due' | 'cancelled';
}

/**
 * Verify JWT and check subscription status
 */
export async function authMiddleware(
  request: Request,
  env: Env
): Promise<AuthUser | Response> {
  // Extract token from Authorization header
  const authHeader = request.headers.get('Authorization');

  if (!authHeader?.startsWith('Bearer ')) {
    return new Response('Unauthorized', { status: 401 });
  }

  const token = authHeader.substring(7);

  try {
    // Create Supabase client
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });

    // Verify token and get user
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      return new Response('Invalid token', { status: 401 });
    }

    // Get user profile and subscription info from D1
    const profile = await env.DB.prepare(
      'SELECT * FROM user_profiles WHERE user_id = ?'
    )
      .bind(user.id)
      .first();

    if (!profile) {
      // Create default free tier profile
      await env.DB.prepare(
        `INSERT INTO user_profiles
         (user_id, email, tier, status, sessions_this_month, sessions_limit)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(user.id, user.email, 'free', 'active', 0, 3)
        .run();

      return {
        userId: user.id,
        email: user.email!,
        tier: 'free',
        status: 'active',
      };
    }

    // Check subscription status
    const tier = (profile.tier as string) || 'free';
    const status = (profile.status as string) || 'active';

    // Free tier: Check usage limits (DISABLED FOR TESTING)
    if (tier === 'free' && env.ENVIRONMENT === 'production-disabled') {
      const sessionsThisMonth = (profile.sessions_this_month as number) || 0;
      const sessionsLimit = (profile.sessions_limit as number) || 3;

      if (sessionsThisMonth >= sessionsLimit) {
        return new Response(
          JSON.stringify({
            error: 'Free tier limit reached',
            message: `You've used ${sessionsThisMonth}/${sessionsLimit} sessions this month`,
            upgradeUrl: `${env.APP_URL}/pricing`,
          }),
          {
            status: 402, // Payment Required
            headers: {
              'Content-Type': 'application/json',
              'X-Upgrade-Url': `${env.APP_URL}/pricing`,
            },
          }
        );
      }
    }

    // Paid tier: Check subscription status
    if (tier !== 'free') {
      if (status !== 'active' && status !== 'trialing') {
        return new Response(
          JSON.stringify({
            error: 'Subscription inactive',
            message: 'Please update your payment method',
            billingUrl: `${env.APP_URL}/settings/billing`,
          }),
          {
            status: 402,
            headers: {
              'Content-Type': 'application/json',
            },
          }
        );
      }
    }

    return {
      userId: user.id,
      email: user.email!,
      tier: tier as 'free' | 'pro' | 'team',
      status: status as any,
    };
  } catch (error) {
    console.error('Auth error:', error);
    console.error('Error details:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
    return new Response(JSON.stringify({
      error: 'Authentication failed',
      message: error instanceof Error ? error.message : String(error)
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Increment session count for free tier users
 */
export async function incrementSessionCount(userId: string, env: Env): Promise<void> {
  await env.DB.prepare(
    `UPDATE user_profiles
     SET sessions_this_month = sessions_this_month + 1,
         updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`
  )
    .bind(userId)
    .run();
}
