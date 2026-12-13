import { jsonResponse, requireAdmin } from '../../../_lib/auth.js';
import { ensureSchema, ensureUniqueCategorySlug, listCategories, requireDb } from '../../../_lib/db.js';
import { normalizeSlug } from '../../../_lib/sanitize.js';

export async function onRequestGet({ request, env }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);
    const categories = await listCategories(db, { publishedOnlyCounts: false });
    return jsonResponse({ categories });
  } catch (err) {
    const status = err?.message === 'D1_NOT_BOUND' ? 503 : 500;
    return jsonResponse({ error: '카테고리 목록을 불러오지 못했습니다.' }, status);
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

    const name = String(body.name ?? '').trim();
    if (!name) {
      return jsonResponse({ error: '카테고리 이름을 입력해 주세요.' }, 400);
    }

    const dupName = await db.prepare('SELECT id FROM categories WHERE name = ?').bind(name).first();
    if (dupName) {
      return jsonResponse({ error: '이미 같은 이름의 카테고리가 존재합니다.' }, 409);
    }

    const slug = await ensureUniqueCategorySlug(db, normalizeSlug(body.slug || name, 'cat'));
    const description = String(body.description ?? '').trim().slice(0, 300);
    const maxOrderRow = await db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM categories').first();
    const sortOrder = Number(maxOrderRow?.max_order || 0) + 1;

    const insertRes = await db.prepare(
      'INSERT INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)'
    ).bind(name, slug, description, sortOrder).run();

    const created = await db.prepare('SELECT * FROM categories WHERE id = ?').bind(insertRes.meta?.last_row_id).first();
    return jsonResponse({ category: { ...created, post_count: 0 } }, 201);
  } catch (err) {
    return jsonResponse({ error: '카테고리 생성 중 오류가 발생했습니다.' }, 500);
  }
}
