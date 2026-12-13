import { ensureSchema, requireDb } from '../_lib/db.js';
import { base64ToUint8 } from '../_lib/sanitize.js';

export async function onRequestGet({ env, params }) {
  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const id = String(params.id || '').trim();
    if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
      return new Response('Not Found', { status: 404 });
    }

    const row = await db
      .prepare('SELECT id, mime_type, storage_mode, data_base64 FROM media WHERE id = ?')
      .bind(id)
      .first();

    if (!row) {
      return new Response('Not Found', { status: 404 });
    }

    const headers = {
      'Content-Type': row.mime_type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'"
    };

    if (row.storage_mode === 'r2' && env.MEDIA_BUCKET) {
      const obj = await env.MEDIA_BUCKET.get(row.id);
      if (!obj) return new Response('Not Found', { status: 404 });
      return new Response(obj.body, { status: 200, headers });
    }

    if (!row.data_base64) {
      return new Response('Not Found', { status: 404 });
    }

    const bytes = base64ToUint8(row.data_base64);
    return new Response(bytes, { status: 200, headers });
  } catch (_) {
    return new Response('Internal Server Error', { status: 500 });
  }
}
