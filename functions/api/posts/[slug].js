import { jsonResponse } from '../../_lib/auth.js';
import { ensureSchema, getPostBySlug, getRelatedPosts, requireDb } from '../../_lib/db.js';

export async function onRequestGet({ env, params }) {
  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const slug = decodeURIComponent(String(params.slug || '')).trim();
    if (!slug) return jsonResponse({ error: '글을 찾을 수 없습니다.' }, 404);

    // Public API NEVER returns drafts
    const post = await getPostBySlug(db, slug, { includeDraft: false });
    if (!post) return jsonResponse({ error: '글을 찾을 수 없습니다.' }, 404);

    const related = await getRelatedPosts(db, post.id, post.category_id, 3);
    return jsonResponse({ post, related });
  } catch (err) {
    const status = err?.message === 'D1_NOT_BOUND' ? 503 : 500;
    return jsonResponse({ error: '게시글을 불러오지 못했습니다.' }, status);
  }
}
