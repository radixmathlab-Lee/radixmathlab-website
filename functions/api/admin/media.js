import { jsonResponse, requireAdmin } from '../../_lib/auth.js';
import { ensureSchema, requireDb } from '../../_lib/db.js';
import { detectImageMimeFromBytes, uint8ToBase64 } from '../../_lib/sanitize.js';

const MAX_BYTES_D1 = 2 * 1024 * 1024; // 2 MB per optimized image in D1
const MAX_BYTES_R2 = 8 * 1024 * 1024; // 8 MB if R2 bucket is optionally bound

export async function onRequestPost({ request, env }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const formData = await request.formData();
    const file = formData.get('file');
    const altText = String(formData.get('alt') ?? '').trim().slice(0, 300);

    if (!file || typeof file.arrayBuffer !== 'function') {
      return jsonResponse({ error: '업로드할 이미지 파일이 없습니다.' }, 400);
    }

    const useR2 = Boolean(env && env.MEDIA_BUCKET);
    const maxBytes = useR2 ? MAX_BYTES_R2 : MAX_BYTES_D1;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    if (bytes.byteLength === 0) {
      return jsonResponse({ error: '빈 파일은 업로드할 수 없습니다.' }, 400);
    }
    if (bytes.byteLength > maxBytes) {
      return jsonResponse(
        { error: `이미지 파일이 너무 큽니다. 최대 ${Math.round(maxBytes / (1024 * 1024))}MB 이하로 업로드해 주세요.` },
        413
      );
    }

    // Validate real binary magic bytes (blocks disguised SVG/HTML/JS uploads)
    const detectedMime = detectImageMimeFromBytes(bytes);
    if (!detectedMime) {
      return jsonResponse(
        { error: '지원하지 않는 파일 형식입니다. JPG, PNG, WebP, GIF 이미지 파일만 업로드할 수 있습니다.' },
        415
      );
    }

    const idBytes = new Uint8Array(12);
    crypto.getRandomValues(idBytes);
    const id = Array.from(idBytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const safeFilename = String(file.name || `image.${detectedMime.split('/')[1]}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    if (useR2) {
      await env.MEDIA_BUCKET.put(id, bytes, {
        httpMetadata: { contentType: detectedMime }
      });
      await db.prepare(
        'INSERT INTO media (id, filename, mime_type, size_bytes, storage_mode, data_base64, alt_text) VALUES (?, ?, ?, ?, ?, NULL, ?)'
      ).bind(id, safeFilename, detectedMime, bytes.byteLength, 'r2', altText).run();
    } else {
      const b64 = uint8ToBase64(bytes);
      await db.prepare(
        'INSERT INTO media (id, filename, mime_type, size_bytes, storage_mode, data_base64, alt_text) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(id, safeFilename, detectedMime, bytes.byteLength, 'd1', b64, altText).run();
    }

    return jsonResponse(
      {
        id,
        url: `/media/${id}`,
        mimeType: detectedMime,
        sizeBytes: bytes.byteLength,
        filename: safeFilename
      },
      201
    );
  } catch (err) {
    const status = err?.message === 'D1_NOT_BOUND' ? 503 : 500;
    return jsonResponse({ error: '이미지 업로드 중 오류가 발생했습니다.' }, status);
  }
}
