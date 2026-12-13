import { ensureSchema, listPublishedPosts, requireDb } from './_lib/db.js';
import { escapeXml } from './_lib/sanitize.js';

const SITE_ORIGIN = 'https://radixmathlab.io';

const STATIC_PUBLIC_PATHS = [
  '/',
  '/about-founder.html',
  '/blog',
  '/simmy-house-adventure-01.html',
  '/robo-box-delivery.html',
  '/robot-treasure-adventure.html',
  '/magic-ruler-adventure.html',
  '/equal-sharing-explorer.html',
  '/balance-equals-game.html',
  '/magic-potion-measurement.html',
  '/multiplication-pixel-art.html',
  '/simmy-amusement-park-tycoon.html',
  '/bungeoppang-packaging-explorer.html',
  '/part-whole-explorer.html',
  '/growing-pattern-explorer.html',
  '/repeated-addition-explorer.html',
  '/simmy-multiplication-adventure.html'
];

export async function onRequestGet({ env }) {
  let publishedPosts = [];
  try {
    const db = requireDb(env);
    await ensureSchema(db);
    publishedPosts = await listPublishedPosts(db);
  } catch (_) {
    publishedPosts = [];
  }

  const urls = [];
  for (const path of STATIC_PUBLIC_PATHS) {
    urls.push(`  <url>\n    <loc>${escapeXml(SITE_ORIGIN + path)}</loc>\n  </url>`);
  }

  // Only published posts are included; drafts and /admin are strictly excluded
  for (const post of publishedPosts) {
    const loc = `${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`;
    const lastmodRaw = post.updated_at || post.published_at || post.created_at || '';
    const lastmod = String(lastmodRaw).slice(0, 10);
    urls.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ''}\n  </url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300'
    }
  });
}
