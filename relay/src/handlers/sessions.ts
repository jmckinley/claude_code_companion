/**
 * Sessions Handler
 *
 * CRUD operations for sessions
 */

import type { Env } from '../index';
import { incrementSessionCount } from '../middleware/auth';

export async function handleSessions(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const userId = request.headers.get('x-user-id')!;
  const tier = request.headers.get('x-user-tier')!;

  // POST /api/sessions - Create new session
  if (url.pathname === '/api/sessions' && request.method === 'POST') {
    const body = await request.json<{
      deviceId?: string;
      recording?: boolean;
    }>();

    // If no deviceId provided, look up user's paired devices
    let deviceId = body.deviceId;
    if (!deviceId) {
      // Query for devices seen in last 5 minutes (300000ms)
      const devices = await env.DB.prepare(
        `SELECT device_id FROM devices
         WHERE user_id = ?
         AND last_seen > datetime('now', '-5 minutes')
         ORDER BY last_seen DESC
         LIMIT 1`
      )
        .bind(userId)
        .first<{ device_id: string }>();

      if (!devices) {
        return Response.json(
          { error: 'No paired devices available. Please pair a device first.' },
          { status: 400 }
        );
      }

      deviceId = devices.device_id;
      console.log(`[Sessions] Auto-selected deviceId: ${deviceId} for user: ${userId}`);
    }

    // Generate session ID
    const sessionId = crypto.randomUUID();

    // Ensure user profile exists (create if not)
    const userEmail = request.headers.get('x-user-email')!;
    await env.DB.prepare(
      `INSERT OR IGNORE INTO user_profiles (user_id, email, created_at, updated_at)
       VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
    )
      .bind(userId, userEmail)
      .run();

    // Ensure device exists (create if not)
    await env.DB.prepare(
      `INSERT OR IGNORE INTO devices (device_id, user_id, device_name, last_seen, created_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
    )
      .bind(deviceId, userId, deviceId)
      .run();

    // Create session in D1
    await env.DB.prepare(
      `INSERT INTO sessions (session_id, user_id, device_id, status, recording, started_at, created_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
    )
      .bind(sessionId, userId, deviceId, 'active', body.recording ?? true)
      .run();

    // Increment session count for free tier
    if (tier === 'free') {
      await incrementSessionCount(userId, env);
    }

    // Get Durable Object for this session
    // Route directly by sessionId - much simpler!
    const sessionDoId = env.SESSION.idFromName(`session-${sessionId}`);
    const sessionStub = env.SESSION.get(sessionDoId);

    // Initialize session in Session DO
    await sessionStub.fetch(
      new URL(`/start?sessionId=${sessionId}`, request.url).toString(),
      {
        method: 'POST',
        body: JSON.stringify({
          sessionId,
          userId,
          deviceId: deviceId,
          recording: body.recording ?? true,
        }),
      }
    );

    // Notify Device DO about new session (so companion can connect)
    const deviceDoId = env.DEVICE.idFromName(`device-${deviceId}`);
    const deviceStub = env.DEVICE.get(deviceDoId);

    await deviceStub.fetch(new URL('/notify-session', request.url).toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        deviceId,
        recording: body.recording ?? true,
      }),
    });

    console.log(`[Sessions] Notified Device DO for deviceId=${deviceId}, sessionId=${sessionId}`);

    return Response.json({
      sessionId,
      status: 'active',
      createdAt: Date.now(),
    });
  }

  // GET /api/sessions - List user's sessions
  if (url.pathname === '/api/sessions' && request.method === 'GET') {
    const limit = parseInt(url.searchParams.get('limit') || '50');
    const offset = parseInt(url.searchParams.get('offset') || '0');

    const results = await env.DB.prepare(
      `SELECT * FROM sessions
       WHERE user_id = ?
       ORDER BY started_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(userId, limit, offset)
      .all();

    return Response.json({
      sessions: results.results,
      total: results.results.length,
    });
  }

  // GET /api/sessions/:id - Get session details
  if (url.pathname.match(/\/api\/sessions\/[^/]+$/) && request.method === 'GET') {
    const sessionId = url.pathname.split('/').pop()!;

    const session = await env.DB.prepare(
      'SELECT * FROM sessions WHERE session_id = ? AND user_id = ?'
    )
      .bind(sessionId, userId)
      .first();

    if (!session) {
      return new Response('Session not found', { status: 404 });
    }

    // Get live status from Durable Object
    const id = env.SESSION.idFromName(sessionId);
    const stub = env.SESSION.get(id);
    const statusResponse = await stub.fetch(
      new URL(`/status?sessionId=${sessionId}`, request.url).toString()
    );
    const liveStatus = await statusResponse.json<any>();

    return Response.json({
      ...session,
      live: liveStatus,
    });
  }

  // PUT /api/sessions/:id/description - Update session description
  if (url.pathname.match(/\/api\/sessions\/[^/]+\/description$/) && request.method === 'PUT') {
    const pathParts = url.pathname.split('/');
    const sessionId = pathParts[pathParts.length - 2];

    const body = await request.json<{ description: string }>();

    // Verify ownership
    const session = await env.DB.prepare(
      'SELECT * FROM sessions WHERE session_id = ? AND user_id = ?'
    )
      .bind(sessionId, userId)
      .first();

    if (!session) {
      return new Response('Session not found', { status: 404 });
    }

    // Update description
    await env.DB.prepare(
      `UPDATE sessions
       SET description = ?, description_generated_at = CURRENT_TIMESTAMP
       WHERE session_id = ?`
    )
      .bind(body.description, sessionId)
      .run();

    return Response.json({ success: true, description: body.description });
  }

  // POST /api/sessions/:id/generate-title - Generate AI title for session
  if (url.pathname.match(/\/api\/sessions\/[^/]+\/generate-title$/) && request.method === 'POST') {
    const pathParts = url.pathname.split('/');
    const sessionId = pathParts[pathParts.length - 2];

    // Verify ownership
    const session = await env.DB.prepare(
      'SELECT * FROM sessions WHERE session_id = ? AND user_id = ?'
    )
      .bind(sessionId, userId)
      .first();

    if (!session) {
      return new Response('Session not found', { status: 404 });
    }

    // Get session DO to fetch recent transcript
    const sessionDoId = env.SESSION.idFromName(`session-${sessionId}`);
    const sessionStub = env.SESSION.get(sessionDoId);
    const transcriptResp = await sessionStub.fetch(
      new URL(`/transcript?limit=20`, request.url).toString()
    );
    const transcriptData = await transcriptResp.json<{ lines: string[] }>();

    // Use Claude API to generate a concise title
    const anthropicResp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-haiku-20240307',
        max_tokens: 50,
        messages: [
          {
            role: 'user',
            content: `Based on this Claude Code session transcript, generate a concise 4-6 word title that describes what the user is working on. Only return the title, nothing else.\n\nTranscript:\n${transcriptData.lines?.slice(0, 20).join('\n') || 'Empty session'}`,
          },
        ],
      }),
    });

    if (!anthropicResp.ok) {
      console.error('Anthropic API error:', await anthropicResp.text());
      return Response.json({ error: 'Failed to generate title' }, { status: 500 });
    }

    const aiResponse = await anthropicResp.json<any>();
    const generatedTitle = aiResponse.content[0]?.text?.trim() || 'Untitled Session';

    // Update session description
    await env.DB.prepare(
      `UPDATE sessions
       SET description = ?, description_generated_at = CURRENT_TIMESTAMP
       WHERE session_id = ?`
    )
      .bind(generatedTitle, sessionId)
      .run();

    return Response.json({ success: true, title: generatedTitle });
  }

  // DELETE /api/sessions/:id - Stop/delete session
  if (url.pathname.match(/\/api\/sessions\/[^/]+$/) && request.method === 'DELETE') {
    const sessionId = url.pathname.split('/').pop()!;

    // Verify ownership
    const session = await env.DB.prepare(
      'SELECT * FROM sessions WHERE session_id = ? AND user_id = ?'
    )
      .bind(sessionId, userId)
      .first();

    if (!session) {
      return new Response('Session not found', { status: 404 });
    }

    // Stop session in Durable Object
    const id = env.SESSION.idFromName(sessionId);
    const stub = env.SESSION.get(id);
    await stub.fetch(new URL(`/stop?sessionId=${sessionId}`, request.url).toString(), {
      method: 'POST',
    });

    // Update D1
    await env.DB.prepare(
      `UPDATE sessions
       SET status = 'stopped', stopped_at = CURRENT_TIMESTAMP
       WHERE session_id = ?`
    )
      .bind(sessionId)
      .run();

    return Response.json({ success: true });
  }

  return new Response('Not Found', { status: 404 });
}
