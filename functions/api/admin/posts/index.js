import { jsonResponse, requireAdmin } from '../../../_lib/auth.js';
import { ensureSchema, ensureUniquePostSlug, requireDb } from '../../../_lib/db.js';
import { normalizeSlug, sanitizeRichHtml, sanitizeUrl } from '../../../_lib/sanitize.js';

export async function onRequestGet({ request, env }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const url = new URL(request.url);
    const statusFilter = url.searchParams.get('status');

    let query = `
      SELECT p.id, p.title, p.slug, p.author, p.category_id, p.cover_image_url, p.summary,
             p.seo_title, p.seo_description, p.status, p.published_at, p.created_at, p.updated_at,
             c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
    `;
    const binds = [];
    if (statusFilter === 'draft' || statusFilter === 'published') {
      query += ' WHERE p.status = ?';
      binds.push(statusFilter);
    }
    query += ' ORDER BY p.updated_at DESC, p.id DESC';

    const stmt = db.prepare(query);
    const res = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    return jsonResponse({ posts: res.results || [] });
  } catch (err) {
    const status = err?.message === 'D1_NOT_BOUND' ? 503 : 500;
    return jsonResponse({ error: '관리자 글 목록을 불러오지 못했습니다.' }, status);
  }
}

export async function onRequestPost({ request, env }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return jsonResponse({ error: '잘못된 요청 형식입니다.' }, 400);
    }

    const title = String(body.title ?? '').trim();
    if (!title) {
      return jsonResponse({ error: '글 제목을 입력해 주세요.' }, 400);
    }

    const desiredSlug = normalizeSlug(body.slug || title, 'post');
    const slug = await ensureUniquePostSlug(db, desiredSlug);
    const author = String(body.author ?? '이보람 박사').trim() || '이보람 박사';
    const categoryId = body.category_id != null && body.category_id !== '' ? Number(body.category_id) : null;
    const coverImageUrl = sanitizeUrl(body.cover_image_url || '');
    const summary = String(body.summary ?? '').trim().slice(0, 1000);
    const contentHtml = sanitizeRichHtml(body.content_html ?? '');
    const seoTitle = String(body.seo_title ?? '').trim().slice(0, 200);
    const seoDescription = String(body.seo_description ?? '').trim().slice(0, 400);
    const status = body.status === 'published' ? 'published' : 'draft';
    const nowIso = new Date().toISOString();
    let publishedAt = body.published_at ? String(body.published_at).trim() : null;
    if (status === 'published' && !publishedAt) {
      publishedAt = nowIso.slice(0, 10);
    }

    const insertRes = await db.prepare(`
      INSERT INTO posts (
        title, slug, author, category_id, cover_image_url, summary, content_html,
        seo_title, seo_description, status, published_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      title,
      slug,
      author,
      Number.isInteger(categoryId) ? categoryId : null,
      coverImageUrl,
      summary,
      contentHtml,
      seoTitle,
      seoDescription,
      status,
      publishedAt,
      nowIso,
      nowIso
    ).run();

    const newId = insertRes.meta?.last_row_id;
    const created = await db.prepare(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.id = ?
    `).bind(newId).first();

    return jsonResponse({ post: created }, 201);
  } catch (err) {
    const status = err?.message === 'D1_NOT_BOUND' ? 503 : 500;
    return jsonResponse({ error: '글 저장 중 오류가 발생했습니다.' }, status);
  }
}
