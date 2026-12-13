import { jsonResponse, requireAdmin } from '../../../_lib/auth.js';
import { ensureSchema, ensureUniqueCategorySlug, requireDb } from '../../../_lib/db.js';
import { normalizeSlug } from '../../../_lib/sanitize.js';

export async function onRequestPut({ request, env, params }) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ error: '유효하지 않은 카테고리 ID입니다.' }, 400);
    }

    const existing = await db.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
    if (!existing) {
      return jsonResponse({ error: '카테고리를 찾을 수 없습니다.' }, 404);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return jsonResponse({ error: '잘못된 요청 형식입니다.' }, 400);
    }

    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!name) {
      return jsonResponse({ error: '카테고리 이름을 입력해 주세요.' }, 400);
    }

    const dupName = await db.prepare('SELECT id FROM categories WHERE name = ? AND id != ?').bind(name, id).first();
    if (dupName) {
      return jsonResponse({ error: '이미 같은 이름의 카테고리가 존재합니다.' }, 409);
    }

    const slug = body.slug !== undefined
      ? await ensureUniqueCategorySlug(db, normalizeSlug(body.slug || name, 'cat'), id)
      : existing.slug;
    const description = body.description !== undefined
      ? String(body.description).trim().slice(0, 300)
      : existing.description;

    await db.prepare(
      'UPDATE categories SET name = ?, slug = ?, description = ? WHERE id = ?'
    ).bind(name, slug, description, id).run();

    const updated = await db.prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id) AS post_count
      FROM categories c
      WHERE c.id = ?
    `).bind(id).first();

    return jsonResponse({ category: updated });
  } catch (err) {
    return jsonResponse({ error: '카테고리 수정 중 오류가 발생했습니다.' }, 500);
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
      return jsonResponse({ error: '유효하지 않은 카테고리 ID입니다.' }, 400);
    }

    const existing = await db.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first();
    if (!existing) {
      return jsonResponse({ error: '카테고리를 찾을 수 없습니다.' }, 404);
    }

    // Detach posts safely before deleting category
    await db.prepare('UPDATE posts SET category_id = NULL WHERE category_id = ?').bind(id).run();
    await db.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
    return jsonResponse({ ok: true, deletedId: id });
  } catch (err) {
    return jsonResponse({ error: '카테고리 삭제 중 오류가 발생했습니다.' }, 500);
  }
}
