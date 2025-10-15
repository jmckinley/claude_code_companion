/**
 * Rate Limiting Middleware
 *
 * Prevent abuse by limiting requests per user/IP
 */

import type { Env } from '../index';
import type { AuthUser } from './auth';

// Rate limits by tier
const RATE_LIMITS = {
  free: {
    requestsPerMinute: 60,
    sessionsPerMonth: 3,
  },
  pro: {
    requestsPerMinute: 300,
    sessionsPerMonth: -1, // Unlimited
  },
  team: {
    requestsPerMinute: 1000,
    sessionsPerMonth: -1, // Unlimited
  },
};

/**
 * Check rate limit for user
 */
export async function rateLimitMiddleware(
  request: Request,
  env: Env,
  authUser: AuthUser
): Promise<Response | null> {
  const limit = RATE_LIMITS[authUser.tier];

  // Get current minute key
  const now = Date.now();
  const minuteKey = Math.floor(now / 60000); // Round to minute
  const rateLimitKey = `ratelimit:${authUser.userId}:${minuteKey}`;

  // Check D1 for current request count
  const result = await env.DB.prepare(
    'SELECT count FROM rate_limits WHERE key = ? AND expires_at > ?'
  )
    .bind(rateLimitKey, now)
    .first();

  const currentCount = result ? (result.count as number) : 0;

  // Check if over limit
  if (currentCount >= limit.requestsPerMinute) {
    return new Response(
      JSON.stringify({
        error: 'Rate limit exceeded',
        message: `Maximum ${limit.requestsPerMinute} requests per minute`,
        retryAfter: 60 - (now % 60000) / 1000, // Seconds until next minute
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(60 - Math.floor((now % 60000) / 1000)),
          'X-RateLimit-Limit': String(limit.requestsPerMinute),
          'X-RateLimit-Remaining': String(Math.max(0, limit.requestsPerMinute - currentCount - 1)),
          'X-RateLimit-Reset': String(Math.floor(now / 60000) * 60 + 60),
        },
      }
    );
  }

  // Increment counter
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, expires_at, created_at)
     VALUES (?, 1, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET count = count + 1`
  )
    .bind(rateLimitKey, now + 60000) // Expire in 1 minute
    .run();

  // Add rate limit headers to response
  return null; // Pass through
}
