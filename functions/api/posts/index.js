import { jsonResponse } from '../../_lib/auth.js';
import { ensureSchema, listCategories, listPublishedPosts, requireDb } from '../../_lib/db.js';

export async function onRequestGet({ request, env }) {
  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const url = new URL(request.url);
    const categorySlug = (url.searchParams.get('category') || '').trim() || null;

    const [categories, posts] = await Promise.all([
      listCategories(db, { publishedOnlyCounts: true }),
      listPublishedPosts(db, { categorySlug })
    ]);

    return jsonResponse({ posts, categories });
  } catch (err) {
    const status = err?.message === 'D1_NOT_BOUND' ? 503 : 500;
    return jsonResponse({ error: '게시글 목록을 불러오지 못했습니다.' }, status);
  }
}
