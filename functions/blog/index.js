import { ensureSchema, listCategories, listPublishedPosts, requireDb } from '../_lib/db.js';
import { renderBlogListPage } from '../_lib/render-blog.js';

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

    const html = renderBlogListPage({
      posts,
      categories,
      activeCategorySlug: categorySlug,
      requestOrigin: url.origin
    });

    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=0, must-revalidate'
      }
    });
  } catch (err) {
    if (err && err.message === 'D1_NOT_BOUND') {
      return new Response(
        '<h1>데이터베이스 설정이 필요합니다</h1><p>Cloudflare Pages 대시보드에서 D1 데이터베이스(변수명: DB)를 바인딩해 주세요.</p>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }
    return new Response('블로그 목록을 불러오는 중 오류가 발생했습니다.', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}
