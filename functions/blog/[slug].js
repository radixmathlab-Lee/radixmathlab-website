import { isAdmin } from '../_lib/auth.js';
import { ensureSchema, getPostBySlug, getRelatedPosts, requireDb } from '../_lib/db.js';
import { renderBlogPostPage, renderNotFoundPage } from '../_lib/render-blog.js';

export async function onRequestGet({ request, env, params }) {
  try {
    const db = requireDb(env);
    await ensureSchema(db);

    const url = new URL(request.url);
    const slug = decodeURIComponent(String(params.slug || '')).trim();
    if (!slug) {
      return new Response(renderNotFoundPage(), {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }

    const wantsPreview = url.searchParams.get('preview') === '1';
    const adminLoggedIn = wantsPreview ? await isAdmin(request, env) : false;

    // Strictly enforce draft visibility at server/DB level:
    // Non-admins can NEVER read unpublished drafts even if they guess the URL or ?preview=1.
    const post = await getPostBySlug(db, slug, { includeDraft: adminLoggedIn });
    if (!post) {
      return new Response(renderNotFoundPage(), {
        status: 404,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    }

    const relatedPosts = await getRelatedPosts(db, post.id, post.category_id, 3);
    const isPreview = adminLoggedIn && (wantsPreview || post.status !== 'published');

    const html = renderBlogPostPage({
      post,
      relatedPosts,
      isPreview,
      requestOrigin: url.origin
    });

    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': isPreview ? 'no-store' : 'public, max-age=0, must-revalidate'
      }
    });
  } catch (err) {
    if (err && err.message === 'D1_NOT_BOUND') {
      return new Response('D1 데이터베이스 바인딩(DB)이 필요합니다.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
    return new Response('글을 불러오는 중 오류가 발생했습니다.', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}
