import { jsonResponse, requireAdmin } from '../../../_lib/auth.js';
import { ensureSchema, ensureUniquePostSlug, requireDb } from '../../../_lib/db.js';
import { normalizeSlug, sanitizeRichHtml, sanitizeUrl } from '../../../_lib/sanitize.js';

export async function onRequestGet({ request, env, params }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ error: '유효하지 않은 글 ID입니다.' }, 400);
    }

    const post = await db.prepare(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.id = ?
    `).bind(id).first();

    if (!post) return jsonResponse({ error: '글을 찾을 수 없습니다.' }, 404);
    return jsonResponse({ post });
  } catch (err) {
    return jsonResponse({ error: '글을 불러오지 못했습니다.' }, 500);
  }
}

export async function onRequestPut({ request, env, params }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ error: '유효하지 않은 글 ID입니다.' }, 400);
    }

    const existing = await db.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
    if (!existing) {
      return jsonResponse({ error: '수정할 글을 찾을 수 없습니다.' }, 404);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return jsonResponse({ error: '잘못된 요청 형식입니다.' }, 400);
    }

    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    if (!title) {
      return jsonResponse({ error: '글 제목을 입력해 주세요.' }, 400);
    }

    const rawSlug = body.slug !== undefined ? String(body.slug).trim() : existing.slug;
    const normalizedSlug = normalizeSlug(rawSlug || title, 'post');
    const slug = await ensureUniquePostSlug(db, normalizedSlug, id);

    const author = body.author !== undefined ? (String(body.author).trim() || '이보람 박사') : existing.author;
    const categoryId = body.category_id !== undefined
      ? (body.category_id !== null && body.category_id !== '' ? Number(body.category_id) : null)
      : existing.category_id;
    const coverImageUrl = body.cover_image_url !== undefined
      ? sanitizeUrl(body.cover_image_url)
      : existing.cover_image_url;
    const summary = body.summary !== undefined
      ? String(body.summary).trim().slice(0, 1000)
      : existing.summary;
    const contentHtml = body.content_html !== undefined
      ? sanitizeRichHtml(body.content_html)
      : existing.content_html;
    const seoTitle = body.seo_title !== undefined
      ? String(body.seo_title).trim().slice(0, 200)
      : existing.seo_title;
    const seoDescription = body.seo_description !== undefined
      ? String(body.seo_description).trim().slice(0, 400)
      : existing.seo_description;

    const status = body.status !== undefined
      ? (body.status === 'published' ? 'published' : 'draft')
      : existing.status;

    const nowIso = new Date().toISOString();
    let publishedAt = body.published_at !== undefined
      ? (body.published_at ? String(body.published_at).trim() : null)
      : existing.published_at;

    if (status === 'published' && !publishedAt) {
      publishedAt = nowIso.slice(0, 10);
    }

    await db.prepare(`
      UPDATE posts
      SET title = ?, slug = ?, author = ?, category_id = ?, cover_image_url = ?,
          summary = ?, content_html = ?, seo_title = ?, seo_description = ?,
          status = ?, published_at = ?, updated_at = ?
      WHERE id = ?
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
      id
    ).run();

    const updated = await db.prepare(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.id = ?
    `).bind(id).first();

    return jsonResponse({ post: updated });
  } catch (err) {
    return jsonResponse({ error: '글 수정 중 오류가 발생했습니다.' }, 500);
  }
}

export async function onRequestDelete({ request, env, params }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ error: '유효하지 않은 글 ID입니다.' }, 400);
    }

    const existing = await db.prepare('SELECT id FROM posts WHERE id = ?').bind(id).first();
    if (!existing) {
      return jsonResponse({ error: '삭제할 글을 찾을 수 없습니다.' }, 404);
    }

    await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
    return jsonResponse({ ok: true, deletedId: id });
  } catch (err) {
    return jsonResponse({ error: '글 삭제 중 오류가 발생했습니다.' }, 500);
  }
}
