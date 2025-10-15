/**
 * Upload Handler
 *
 * Handle file uploads to R2
 */

import type { Env } from '../index';

const MAX_UPLOAD_SIZE = 100 * 1024 * 1024; // 100MB
const ALLOWED_EXTENSIONS = [
  '.txt', '.md', '.json', '.yml', '.yaml', '.toml',
  '.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.rs',
  '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.rb',
  '.php', '.html', '.css', '.scss', '.sql', '.sh',
  '.env', '.gitignore', '.dockerfile', 'makefile',
];

export async function handleUpload(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const userId = request.headers.get('x-user-id')!;

  // POST /api/upload - Upload file
  if (url.pathname === '/api/upload' && request.method === 'POST') {
    const contentLength = parseInt(request.headers.get('Content-Length') || '0');

    // Check file size
    if (contentLength > MAX_UPLOAD_SIZE) {
      return Response.json(
        {
          error: 'File too large',
          maxSize: MAX_UPLOAD_SIZE,
          providedSize: contentLength,
        },
        { status: 413 }
      );
    }

    // Get file data and metadata
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const sessionId = formData.get('sessionId') as string;

    if (!file) {
      return Response.json({ error: 'No file provided' }, { status: 400 });
    }

    // Validate file extension
    const fileName = file.name.toLowerCase();
    const isAllowed = ALLOWED_EXTENSIONS.some((ext) => fileName.endsWith(ext));

    if (!isAllowed) {
      return Response.json(
        {
          error: 'File type not allowed',
          allowedTypes: ALLOWED_EXTENSIONS,
        },
        { status: 400 }
      );
    }

    // Generate unique key
    const fileId = crypto.randomUUID();
    const key = `uploads/${userId}/${sessionId}/${fileId}/${file.name}`;

    // Upload to R2
    await env.UPLOADS.put(key, file.stream(), {
      customMetadata: {
        userId,
        sessionId: sessionId || '',
        originalName: file.name,
        contentType: file.type,
        uploadedAt: Date.now().toString(),
      },
    });

    // Record in D1
    await env.DB.prepare(
      `INSERT INTO uploads (file_id, user_id, session_id, file_name, file_size, r2_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
    )
      .bind(fileId, userId, sessionId || null, file.name, file.size, key)
      .run();

    return Response.json({
      fileId,
      fileName: file.name,
      fileSize: file.size,
      uploadedAt: Date.now(),
    });
  }

  // GET /api/upload/:id - Get file metadata
  if (url.pathname.match(/\/api\/upload\/[^/]+$/) && request.method === 'GET') {
    const fileId = url.pathname.split('/').pop()!;

    const file = await env.DB.prepare(
      'SELECT * FROM uploads WHERE file_id = ? AND user_id = ?'
    )
      .bind(fileId, userId)
      .first();

    if (!file) {
      return new Response('File not found', { status: 404 });
    }

    return Response.json(file);
  }

  // GET /api/upload/:id/download - Download file
  if (url.pathname.match(/\/api\/upload\/[^/]+\/download$/) && request.method === 'GET') {
    const fileId = url.pathname.split('/')[3];

    const file = await env.DB.prepare(
      'SELECT * FROM uploads WHERE file_id = ? AND user_id = ?'
    )
      .bind(fileId, userId)
      .first();

    if (!file) {
      return new Response('File not found', { status: 404 });
    }

    const r2Key = file.r2_key as string;
    const r2Object = await env.UPLOADS.get(r2Key);

    if (!r2Object) {
      return new Response('File not found in storage', { status: 404 });
    }

    return new Response(r2Object.body, {
      headers: {
        'Content-Type': r2Object.customMetadata?.contentType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${file.file_name}"`,
        'Content-Length': String(file.file_size),
      },
    });
  }

  // DELETE /api/upload/:id - Delete file
  if (url.pathname.match(/\/api\/upload\/[^/]+$/) && request.method === 'DELETE') {
    const fileId = url.pathname.split('/').pop()!;

    const file = await env.DB.prepare(
      'SELECT * FROM uploads WHERE file_id = ? AND user_id = ?'
    )
      .bind(fileId, userId)
      .first();

    if (!file) {
      return new Response('File not found', { status: 404 });
    }

    // Delete from R2
    await env.UPLOADS.delete(file.r2_key as string);

    // Delete from D1
    await env.DB.prepare('DELETE FROM uploads WHERE file_id = ?').bind(fileId).run();

    return Response.json({ success: true });
  }

  return new Response('Not Found', { status: 404 });
}
