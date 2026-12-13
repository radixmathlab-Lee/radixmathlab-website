import { jsonResponse, requireAdmin } from '../../_lib/auth.js';
import { ensureSchema, requireDb } from '../../_lib/db.js';
import { normalizeSlug, sanitizeRichHtml, sanitizeUrl } from '../../_lib/sanitize.js';

export async function onRequestGet({ request, env }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const [catsRes, postsRes, mediaRes] = await Promise.all([
      db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC').all(),
      db.prepare('SELECT * FROM posts ORDER BY id ASC').all(),
      db.prepare('SELECT id, filename, mime_type, size_bytes, storage_mode, alt_text, created_at FROM media ORDER BY created_at ASC').all()
    ]);

    const payload = {
      app: 'radixmathlab-blog-cms',
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      categories: catsRes.results || [],
      posts: postsRes.results || [],
      media: mediaRes.results || []
    };

    const dateTag = new Date().toISOString().slice(0, 10);
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="radixmathlab-blog-backup-${dateTag}.json"`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (_) {
    return jsonResponse({ error: '백업 파일 생성 중 오류가 발생했습니다.' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    let data;
    try {
      data = await request.json();
    } catch (_) {
      return jsonResponse({ error: '올바른 JSON 백업 파일이 아닙니다.' }, 400);
    }

    if (!data || data.app !== 'radixmathlab-blog-cms' || !Array.isArray(data.posts) || !Array.isArray(data.categories)) {
      return jsonResponse({ error: 'Radix Math Lab 블로그 백업 파일 형식이 아닙니다.' }, 400);
    }

    // Upsert categories by slug
    const slugToCatId = new Map();
    for (const c of data.categories) {
      if (!c || !c.name) continue;
      const slug = normalizeSlug(c.slug || c.name, 'cat');
      await db.prepare(
        'INSERT OR IGNORE INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)'
      ).bind(String(c.name).trim(), slug, String(c.description || '').trim(), Number(c.sort_order || 0)).run();
      const row = await db.prepare('SELECT id FROM categories WHERE slug = ? OR name = ?').bind(slug, String(c.name).trim()).first();
      if (row) {
        slugToCatId.set(c.id, row.id);
        slugToCatId.set(slug, row.id);
      }
    }

    // Upsert posts by slug (sanitize HTML & URLs on import as well)
    let importedCount = 0;
    const nowIso = new Date().toISOString();
    for (const p of data.posts) {
      if (!p || !p.title) continue;
      const slug = normalizeSlug(p.slug || p.title, 'post');
      const mappedCatId = slugToCatId.get(p.category_id) ?? null;
      const existing = await db.prepare('SELECT id FROM posts WHERE slug = ?').bind(slug).first();
      const safeHtml = sanitizeRichHtml(p.content_html || '');
      const safeCover = sanitizeUrl(p.cover_image_url || '');
      const status = p.status === 'published' ? 'published' : 'draft';

      if (existing) {
        await db.prepare(`
          UPDATE posts
          SET title = ?, author = ?, category_id = ?, cover_image_url = ?, summary = ?,
              content_html = ?, seo_title = ?, seo_description = ?, status = ?,
              published_at = ?, updated_at = ?
          WHERE id = ?
        `).bind(
          String(p.title).trim(),
          String(p.author || '이보람 박사').trim(),
          mappedCatId,
          safeCover,
          String(p.summary || '').trim(),
          safeHtml,
          String(p.seo_title || '').trim(),
          String(p.seo_description || '').trim(),
          status,
          p.published_at || null,
          nowIso,
          existing.id
        ).run();
      } else {
        await db.prepare(`
          INSERT INTO posts (
            title, slug, author, category_id, cover_image_url, summary, content_html,
            seo_title, seo_description, status, published_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          String(p.title).trim(),
          slug,
          String(p.author || '이보람 박사').trim(),
          mappedCatId,
          safeCover,
          String(p.summary || '').trim(),
          safeHtml,
          String(p.seo_title || '').trim(),
          String(p.seo_description || '').trim(),
          status,
          p.published_at || null,
          p.created_at || nowIso,
          nowIso
        ).run();
      }
      importedCount += 1;
    }

    return jsonResponse({ ok: true, importedCount });
  } catch (_) {
    return jsonResponse({ error: '백업 복원 중 오류가 발생했습니다.' }, 500);
  }
}
