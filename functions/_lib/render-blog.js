// Server-side HTML renderers for Radix Math Lab '수학교육 탐구' public blog pages.
// Guarantees complete SEO, Open Graph, and Twitter Card metadata on initial HTML response
// so Instagram Stories, KakaoTalk, Naver, and Google display accurate previews immediately.

import { escapeHtml, estimateReadingMinutes, stripHtmlToText } from './sanitize.js';

const SITE_ORIGIN = 'https://radixmathlab.io';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/rml-logo.png`;
const BLOG_INTRO = 'AI 시대, 우리는 왜 그리고 어떻게 수학을 배워야 할까요? 수학 학습에 대한 경험과 시도, 고민과 성찰을 공유합니다.';

function toAbsoluteUrl(url, origin = SITE_ORIGIN) {
  if (!url) return DEFAULT_OG_IMAGE;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${origin.replace(/\/$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function formatKoreanDate(isoLike) {
  if (!isoLike) return '';
  const m = String(isoLike).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoLike);
  return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}

function renderTopbar(activeBlog = true) {
  return `
  <div class="topbar">
    <div class="wrap nav">
      <a class="brand" href="/index.html">
        <img class="brand-logo" src="/rml-logo.png" alt="Radix Math Lab 로고" width="48" height="48" />
        RADIX MATH LAB
      </a>
      <nav class="navlinks" aria-label="사이트 메뉴">
        <a href="/about-founder.html">대표 소개</a>
        <a href="/blog"${activeBlog ? ' class="active" aria-current="page"' : ''}>수학교육 탐구</a>
        <a href="/index.html#storybooks">수학 그림책</a>
        <a href="/index.html#games">수학 게임</a>
      </nav>
    </div>
  </div>`;
}

const SHARED_STYLES = `
  :root {
    --ink: #18324a;
    --ink-body: #25384a;
    --muted: #53677a;
    --blue: #225db1;
    --darkblue: #163d76;
    --cream: #f8f5ef;
    --paper: #fffefb;
    --teal: #15776b;
    --teal-soft: #eaf8f4;
    --line: #e4e5e2;
    --white: #ffffff;
    --shadow: 0 12px 32px rgba(30, 53, 69, 0.06);
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    background: var(--cream);
    color: var(--ink);
    font-family: system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif;
    line-height: 1.75;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; text-decoration: none; }
  button { font: inherit; cursor: pointer; }
  .wrap { width: min(1110px, calc(100% - 36px)); margin: auto; }
  .topbar { background: var(--paper); border-bottom: 1px solid var(--line); }
  .nav { min-height: 72px; display: flex; align-items: center; justify-content: space-between; gap: 15px; }
  .brand { font-size: 1.13rem; font-weight: 850; letter-spacing: 0.075em; display: inline-flex; align-items: center; gap: 10px; }
  .brand-logo { width: 48px; height: 48px; object-fit: contain; border-radius: 50%; flex-shrink: 0; }
  .navlinks { display: flex; flex-wrap: wrap; gap: 24px; color: #3a5166; font-weight: 650; font-size: 0.88rem; }
  .navlinks a:hover { text-decoration: underline; text-underline-offset: 5px; }
  .navlinks a.active { color: var(--blue); text-decoration: underline; text-underline-offset: 5px; }
  footer { border-top: 1px solid var(--line); padding: 28px 0 38px; color: #7b8990; font-size: 0.82rem; text-align: center; margin-top: 64px; }
  @media (max-width: 680px) {
    .wrap { width: min(1110px, calc(100% - 28px)); }
    .nav { min-height: 66px; }
    .brand { font-size: 0.98rem; }
    .brand-logo { width: 40px; height: 40px; }
    .navlinks { gap: 12px; font-size: 0.78rem; }
  }
`;

export function renderBlogListPage({ posts, categories, activeCategorySlug, requestOrigin }) {
  const origin = requestOrigin || SITE_ORIGIN;
  const activeCat = activeCategorySlug
    ? categories.find((c) => c.slug === activeCategorySlug)
    : null;
  const pageTitle = activeCat
    ? `${activeCat.name} | 수학교육 탐구 · Radix Math Lab`
    : '수학교육 탐구 | Radix Math Lab';
  const canonicalUrl = activeCat
    ? `${SITE_ORIGIN}/blog?category=${encodeURIComponent(activeCat.slug)}`
    : `${SITE_ORIGIN}/blog`;
  const totalPublished = categories.reduce((acc, c) => acc + Number(c.post_count || 0), 0);

  const categoryPillsHtml = [
    `<a class="cat-pill${!activeCat ? ' active' : ''}" href="/blog">전체 <span class="cat-count">${totalPublished}</span></a>`,
    ...categories.map((cat) => {
      const isAct = activeCat && activeCat.slug === cat.slug;
      return `<a class="cat-pill${isAct ? ' active' : ''}" href="/blog?category=${encodeURIComponent(cat.slug)}">${escapeHtml(cat.name)} <span class="cat-count">${Number(cat.post_count || 0)}</span></a>`;
    })
  ].join('');

  const cardsHtml = posts.length === 0
    ? `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true">✍️</div>
        <h2>아직 발행된 글이 없습니다</h2>
        <p>${activeCat ? `'${escapeHtml(activeCat.name)}' 카테고리에 ` : ''}곧 수학교육에 대한 깊이 있는 생각과 경험 이야기가 올라올 예정입니다.</p>
        ${activeCat ? '<a class="btn-outline" href="/blog">전체 글 보기</a>' : ''}
      </div>`
    : `<div class="post-grid">${posts.map((post) => {
        const postUrl = `/blog/${encodeURIComponent(post.slug)}`;
        const dateStr = formatKoreanDate(post.published_at || post.created_at);
        const summaryText = post.summary || stripHtmlToText(post.content_html || '').slice(0, 140);
        const hasCover = Boolean(post.cover_image_url);
        return `
        <article class="post-card${hasCover ? ' has-cover' : ''}">
          <a class="post-card-link" href="${postUrl}">
            ${hasCover ? `
            <div class="post-thumb">
              <img src="${escapeHtml(post.cover_image_url)}" alt="${escapeHtml(post.title)}" loading="lazy" />
            </div>` : ''}
            <div class="post-card-body">
              <div class="post-meta-top">
                ${post.category_name ? `<span class="post-cat-badge">${escapeHtml(post.category_name)}</span>` : ''}
                <time class="post-date" datetime="${escapeHtml(post.published_at || post.created_at || '')}">${escapeHtml(dateStr)}</time>
              </div>
              <h2 class="post-card-title">${escapeHtml(post.title)}</h2>
              ${summaryText ? `<p class="post-card-summary">${escapeHtml(summaryText)}</p>` : ''}
              <span class="post-read-more">글 읽어보기 <span aria-hidden="true">→</span></span>
            </div>
          </a>
        </article>`;
      }).join('')}</div>`;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(BLOG_INTRO)}" />
  <meta name="theme-color" content="#f8f5ef" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Radix Math Lab" />
  <meta property="og:title" content="${escapeHtml(pageTitle)}" />
  <meta property="og:description" content="${escapeHtml(BLOG_INTRO)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(toAbsoluteUrl('/rml-logo.png', origin))}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(BLOG_INTRO)}" />
  <meta name="twitter:image" content="${escapeHtml(toAbsoluteUrl('/rml-logo.png', origin))}" />
  <style>
    ${SHARED_STYLES}
    .blog-hero {
      margin: 36px auto 34px;
      padding: clamp(30px, 5vw, 56px) clamp(22px, 5vw, 56px);
      border-radius: 26px;
      border: 1px solid var(--line);
      background: linear-gradient(135deg, #fffefb 0%, #f1f8f5 58%, #eef4ff 100%);
      box-shadow: var(--shadow);
      word-break: keep-all;
    }
    .blog-eyebrow {
      margin: 0 0 12px;
      color: var(--teal);
      letter-spacing: 0.18em;
      font-size: 0.76rem;
      font-weight: 800;
    }
    .blog-hero h1 {
      margin: 0 0 14px;
      font-size: clamp(1.7rem, 3.4vw, 2.35rem);
      letter-spacing: -0.04em;
      line-height: 1.3;
    }
    .blog-intro {
      margin: 0;
      max-width: 680px;
      color: #415768;
      font-size: clamp(0.98rem, 1.5vw, 1.08rem);
      line-height: 1.82;
    }
    .cat-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin: 0 0 30px;
    }
    .cat-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      border-radius: 999px;
      border: 1px solid #d9dfe2;
      background: var(--white);
      color: #3f5568;
      font-size: 0.88rem;
      font-weight: 650;
      transition: all 0.15s ease;
    }
    .cat-pill:hover {
      border-color: #aac3e6;
      background: #f4f8fd;
      color: var(--blue);
    }
    .cat-pill.active {
      background: var(--ink);
      border-color: var(--ink);
      color: #ffffff;
    }
    .cat-count {
      font-size: 0.76rem;
      opacity: 0.76;
    }
    .post-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }
    .post-card {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: 22px;
      overflow: hidden;
      box-shadow: var(--shadow);
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .post-card:hover {
      transform: translateY(-3px);
      border-color: #c8d7ea;
      box-shadow: 0 18px 40px rgba(30, 53, 69, 0.1);
    }
    .post-card-link {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .post-thumb {
      aspect-ratio: 16 / 9;
      overflow: hidden;
      background: #f0f4f8;
      border-bottom: 1px solid var(--line);
    }
    .post-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform 0.35s ease;
    }
    .post-card:hover .post-thumb img {
      transform: scale(1.03);
    }
    .post-card-body {
      padding: 24px 26px 26px;
      display: flex;
      flex-direction: column;
      flex: 1;
      word-break: keep-all;
    }
    .post-meta-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .post-cat-badge {
      padding: 3px 11px;
      border-radius: 999px;
      background: var(--teal-soft);
      color: var(--teal);
      font-size: 0.77rem;
      font-weight: 750;
    }
    .post-date {
      font-size: 0.82rem;
      color: var(--muted);
      font-weight: 550;
    }
    .post-card-title {
      margin: 0 0 10px;
      font-size: 1.24rem;
      line-height: 1.45;
      letter-spacing: -0.025em;
      color: var(--ink);
    }
    .post-card-summary {
      margin: 0 0 20px;
      color: #4f6374;
      font-size: 0.94rem;
      line-height: 1.72;
      flex: 1;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .post-read-more {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--blue);
      font-weight: 800;
      font-size: 0.9rem;
      margin-top: auto;
    }
    .empty-state {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: 24px;
      padding: 64px 24px;
      text-align: center;
      color: var(--muted);
      box-shadow: var(--shadow);
      word-break: keep-all;
    }
    .empty-icon { font-size: 2.4rem; margin-bottom: 10px; }
    .empty-state h2 { margin: 0 0 8px; color: var(--ink); font-size: 1.25rem; }
    .empty-state p { margin: 0 0 18px; font-size: 0.96rem; }
    .btn-outline {
      display: inline-flex;
      align-items: center;
      padding: 10px 18px;
      border-radius: 12px;
      border: 1px solid #c9d7e8;
      background: #f4f8fd;
      color: var(--blue);
      font-weight: 750;
      font-size: 0.9rem;
    }
    @media (max-width: 780px) {
      .post-grid { grid-template-columns: 1fr; gap: 18px; }
      .blog-hero { margin: 22px auto 24px; }
      .post-card-body { padding: 20px 20px 22px; }
    }
  </style>
</head>
<body>
  ${renderTopbar(true)}
  <div class="wrap">
    <header class="blog-hero">
      <p class="blog-eyebrow">MATH EDUCATION JOURNAL</p>
      <h1>수학교육 탐구</h1>
      <p class="blog-intro">${escapeHtml(BLOG_INTRO)}</p>
    </header>
    <main>
      <nav class="cat-bar" aria-label="글 카테고리 필터">
        ${categoryPillsHtml}
      </nav>
      ${cardsHtml}
    </main>
  </div>
  <footer>© ${new Date().getFullYear()} Radix Math Lab · 수학적 사고가 자라는 공간</footer>
</body>
</html>`;
}

export function renderBlogPostPage({ post, relatedPosts, isPreview = false, requestOrigin }) {
  const origin = requestOrigin || SITE_ORIGIN;
  const canonicalUrl = `${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`;
  const shareUrl = `${origin.replace(/\/$/, '')}/blog/${encodeURIComponent(post.slug)}`;
  const metaTitle = post.seo_title ? post.seo_title : post.title;
  const fallbackDesc = post.summary || stripHtmlToText(post.content_html || '').slice(0, 155) || BLOG_INTRO;
  const metaDescription = post.seo_description ? post.seo_description : fallbackDesc;
  const ogImageUrl = toAbsoluteUrl(post.cover_image_url || '/rml-logo.png', origin);
  const dateIso = post.published_at || post.created_at || '';
  const dateDisplay = formatKoreanDate(dateIso);
  const readMins = estimateReadingMinutes(post.content_html || '');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: metaDescription,
    image: ogImageUrl,
    author: {
      '@type': 'Person',
      name: post.author || '이보람 박사'
    },
    publisher: {
      '@type': 'Organization',
      name: 'Radix Math Lab',
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_ORIGIN}/rml-logo.png`
      }
    },
    datePublished: dateIso,
    dateModified: post.updated_at || dateIso,
    mainEntityOfPage: canonicalUrl
  };

  const relatedHtml = relatedPosts && relatedPosts.length > 0
    ? `
      <section class="related-section" aria-labelledby="related-heading">
        <h2 id="related-heading">함께 읽어볼 만한 글</h2>
        <div class="related-grid">
          ${relatedPosts.map((rp) => `
            <a class="related-card" href="/blog/${encodeURIComponent(rp.slug)}">
              ${rp.category_name ? `<span class="related-cat">${escapeHtml(rp.category_name)}</span>` : ''}
              <h3>${escapeHtml(rp.title)}</h3>
              ${rp.summary ? `<p>${escapeHtml(rp.summary)}</p>` : ''}
              <time>${escapeHtml(formatKoreanDate(rp.published_at || rp.created_at))}</time>
            </a>
          `).join('')}
        </div>
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(metaTitle)} | 수학교육 탐구 · Radix Math Lab</title>
  <meta name="description" content="${escapeHtml(metaDescription)}" />
  <meta name="theme-color" content="#f8f5ef" />
  ${isPreview ? '<meta name="robots" content="noindex, nofollow" />' : `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`}
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Radix Math Lab" />
  <meta property="og:title" content="${escapeHtml(metaTitle)}" />
  <meta property="og:description" content="${escapeHtml(metaDescription)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  ${dateIso ? `<meta property="article:published_time" content="${escapeHtml(dateIso)}" />` : ''}
  <meta property="article:author" content="${escapeHtml(post.author || '이보람 박사')}" />
  ${post.category_name ? `<meta property="article:section" content="${escapeHtml(post.category_name)}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(metaTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(metaDescription)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>
    ${SHARED_STYLES}
    .preview-banner {
      background: #fef3c7;
      border-bottom: 1px solid #f59e0b;
      color: #92400e;
      padding: 11px 16px;
      text-align: center;
      font-size: 0.88rem;
      font-weight: 750;
    }
    .preview-banner a {
      text-decoration: underline;
      margin-left: 10px;
      color: #78350f;
    }
    .article-shell {
      width: min(780px, calc(100% - 32px));
      margin: 40px auto 0;
    }
    .article-paper {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: 26px;
      box-shadow: var(--shadow);
      padding: clamp(28px, 5vw, 56px) clamp(22px, 5.5vw, 60px);
    }
    .article-header {
      border-bottom: 1px solid var(--line);
      padding-bottom: 26px;
      margin-bottom: 32px;
      word-break: keep-all;
    }
    .article-cat {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--teal-soft);
      color: var(--teal);
      font-size: 0.82rem;
      font-weight: 800;
      margin-bottom: 16px;
    }
    .article-title {
      margin: 0 0 18px;
      font-size: clamp(1.65rem, 3.6vw, 2.3rem);
      line-height: 1.38;
      letter-spacing: -0.035em;
      color: var(--ink);
    }
    .article-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
      color: var(--muted);
      font-size: 0.9rem;
      font-weight: 550;
    }
    .meta-dot { opacity: 0.45; }
    .article-cover {
      margin: 0 0 34px;
      border-radius: 18px;
      overflow: hidden;
      border: 1px solid var(--line);
      background: #f6f3ec;
    }
    .article-cover img {
      width: 100%;
      height: auto;
      max-height: 680px;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    /* Editorial long-form reading typography */
    .article-content {
      color: var(--ink-body);
      font-size: 1.07rem;
      line-height: 1.94;
      letter-spacing: -0.008em;
      word-break: keep-all;
      overflow-wrap: break-word;
    }
    .article-content p {
      margin: 0 0 1.45em;
    }
    .article-content h2 {
      margin: 2.2em 0 0.85em;
      font-size: 1.44rem;
      line-height: 1.42;
      letter-spacing: -0.03em;
      color: var(--ink);
      padding-bottom: 8px;
      border-bottom: 1px solid #ecefe9;
    }
    .article-content h3 {
      margin: 1.75em 0 0.7em;
      font-size: 1.18rem;
      line-height: 1.48;
      letter-spacing: -0.02em;
      color: var(--ink);
    }
    .article-content strong, .article-content b {
      color: #13283d;
      font-weight: 780;
    }
    .article-content ul, .article-content ol {
      margin: 0 0 1.5em;
      padding-left: 1.5em;
    }
    .article-content li {
      margin-bottom: 0.55em;
    }
    .article-content blockquote {
      margin: 1.8em 0;
      padding: 18px 22px;
      border-left: 4px solid var(--teal);
      background: #f6faf8;
      border-radius: 0 14px 14px 0;
      color: #2c4657;
      font-size: 1.02rem;
    }
    .article-content blockquote p:last-child { margin-bottom: 0; }
    .article-content hr {
      border: 0;
      border-top: 1px solid #dfe4e2;
      margin: 2.2em auto;
      width: 60%;
    }
    .article-content a {
      color: var(--blue);
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .article-content figure.post-figure {
      margin: 2em 0;
      text-align: center;
    }
    .article-content figure.post-figure img,
    .article-content img {
      max-width: 100%;
      height: auto;
      border-radius: 14px;
      border: 1px solid var(--line);
      display: block;
      margin: 0 auto;
    }
    .article-content figcaption {
      margin-top: 10px;
      font-size: 0.86rem;
      color: var(--muted);
      line-height: 1.55;
    }
    .article-content .fs-xs { font-size: 0.875rem; line-height: 1.8; }
    .article-content .fs-sm { font-size: 0.95rem; line-height: 1.85; }
    .article-content .fs-md { font-size: 1.07rem; line-height: 1.94; }
    .article-content .fs-lg { font-size: 1.25rem; line-height: 1.76; }
    .article-content .fs-xl { font-size: 1.5rem; line-height: 1.62; }
    .article-content .fs-2xl { font-size: 1.75rem; line-height: 1.5; }
    .article-content .indent-1 { margin-left: 2em; }
    .article-content .indent-2 { margin-left: 4em; }
    .article-content .indent-3 { margin-left: 6em; }
    .article-content .indent-4 { margin-left: 8em; }
    .article-share-bar {
      margin-top: 44px;
      padding-top: 26px;
      border-top: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
    }
    .share-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .share-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 15px;
      border-radius: 12px;
      border: 1px solid #d4dde6;
      background: #f8fafc;
      color: var(--ink);
      font-size: 0.87rem;
      font-weight: 700;
      transition: all 0.14s ease;
    }
    .share-btn:hover {
      background: #eef5fc;
      border-color: #9ec0e6;
      color: var(--blue);
    }
    .back-list-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 10px 18px;
      border-radius: 12px;
      background: var(--ink);
      color: #ffffff;
      font-size: 0.88rem;
      font-weight: 750;
      transition: background 0.14s ease;
    }
    .back-list-btn:hover { background: var(--blue); }
    .copy-feedback {
      font-size: 0.83rem;
      font-weight: 700;
      color: var(--teal);
      min-height: 1.2em;
    }
    .related-section {
      margin-top: 44px;
    }
    .related-section h2 {
      margin: 0 0 18px;
      font-size: 1.22rem;
      letter-spacing: -0.025em;
    }
    .related-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    .related-card {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-shadow: 0 6px 18px rgba(30, 53, 69, 0.05);
      transition: transform 0.16s ease, border-color 0.16s ease;
      word-break: keep-all;
    }
    .related-card:hover {
      transform: translateY(-2px);
      border-color: #aac3e6;
    }
    .related-cat {
      align-self: flex-start;
      font-size: 0.72rem;
      font-weight: 750;
      color: var(--teal);
      background: var(--teal-soft);
      padding: 2px 9px;
      border-radius: 999px;
    }
    .related-card h3 {
      margin: 0;
      font-size: 0.98rem;
      line-height: 1.45;
      color: var(--ink);
    }
    .related-card p {
      margin: 0;
      font-size: 0.84rem;
      color: var(--muted);
      line-height: 1.6;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      flex: 1;
    }
    .related-card time {
      font-size: 0.77rem;
      color: #7b8c9b;
    }
    @media (max-width: 720px) {
      .article-shell { width: min(780px, calc(100% - 24px)); margin-top: 22px; }
      .article-paper { padding: 24px 20px 28px; border-radius: 20px; }
      .article-content { font-size: 1.02rem; line-height: 1.88; }
      .article-content .indent-1 { margin-left: 1.25em; }
      .article-content .indent-2 { margin-left: 2.5em; }
      .article-content .indent-3 { margin-left: 3.75em; }
      .article-content .indent-4 { margin-left: 5em; }
      .related-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  ${isPreview ? `<div class="preview-banner">👀 관리자 미리보기 모드 — 현재 상태: ${post.status === 'published' ? '발행됨' : '임시 저장 (비공개)'} <a href="/admin">관리자 페이지로 돌아가기</a></div>` : ''}
  ${renderTopbar(true)}
  <main class="article-shell">
    <article class="article-paper">
      <header class="article-header">
        ${post.category_name ? `<a class="article-cat" href="/blog?category=${encodeURIComponent(post.category_slug || '')}">${escapeHtml(post.category_name)}</a>` : ''}
        <h1 class="article-title">${escapeHtml(post.title)}</h1>
        <div class="article-meta">
          <span>작성자 · ${escapeHtml(post.author || '이보람 박사')}</span>
          ${dateDisplay ? `<span class="meta-dot">•</span><time datetime="${escapeHtml(dateIso)}">${escapeHtml(dateDisplay)}</time>` : ''}
          <span class="meta-dot">•</span>
          <span>약 ${readMins}분 읽기</span>
        </div>
      </header>
      ${post.cover_image_url ? `
      <figure class="article-cover">
        <img src="${escapeHtml(post.cover_image_url)}" alt="${escapeHtml(post.title)}" />
      </figure>` : ''}
      <div class="article-content">
        ${post.content_html || '<p style="color:#64748b;">아직 본문이 작성되지 않았습니다.</p>'}
      </div>
      <div class="article-share-bar">
        <div>
          <div class="share-actions">
            <button type="button" class="share-btn" id="btn-copy-link">🔗 글 링크 복사</button>
            <button type="button" class="share-btn" id="btn-web-share">📤 공유하기</button>
          </div>
          <div class="copy-feedback" id="copy-feedback" role="status" aria-live="polite"></div>
        </div>
        <a class="back-list-btn" href="/blog">← 전체 글 목록으로 돌아가기</a>
      </div>
    </article>
    ${relatedHtml}
  </main>
  <footer>© ${new Date().getFullYear()} Radix Math Lab · 수학적 사고가 자라는 공간</footer>
  <script>
    (function () {
      const shareUrl = ${JSON.stringify(shareUrl)};
      const shareTitle = ${JSON.stringify(post.title)};
      const shareText = ${JSON.stringify(post.summary || metaDescription)};
      const feedbackEl = document.getElementById('copy-feedback');

      function showMsg(msg) {
        feedbackEl.textContent = msg;
        setTimeout(() => { if (feedbackEl.textContent === msg) feedbackEl.textContent = ''; }, 3000);
      }

      async function copyToClipboard(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          return true;
        }
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      }

      document.getElementById('btn-copy-link').addEventListener('click', async () => {
        try {
          await copyToClipboard(shareUrl);
          showMsg('글 링크가 복사되었어요! 인스타그램 스토리나 SNS에 바로 붙여넣을 수 있어요.');
        } catch (_) {
          showMsg('링크 복사에 실패했어요. 주소창의 링크를 직접 복사해 주세요.');
        }
      });

      document.getElementById('btn-web-share').addEventListener('click', async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
            return;
          } catch (_) {
            // Fall back to copying link if user canceled or share failed
          }
        }
        try {
          await copyToClipboard(shareUrl);
          showMsg('공유 링크를 클립보드에 복사했어요.');
        } catch (_) {
          showMsg('주소창의 링크를 복사해 공유해 주세요.');
        }
      });
    })();
  </script>
</body>
</html>`;
}

export function renderNotFoundPage() {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>글을 찾을 수 없습니다 | Radix Math Lab</title>
  <style>
    ${SHARED_STYLES}
    .nf-box {
      max-width: 560px;
      margin: 72px auto;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: 24px;
      padding: 48px 28px;
      text-align: center;
      box-shadow: var(--shadow);
      word-break: keep-all;
    }
    .nf-box h1 { margin: 0 0 10px; font-size: 1.5rem; }
    .nf-box p { margin: 0 0 24px; color: var(--muted); }
    .nf-btn {
      display: inline-flex;
      padding: 11px 22px;
      border-radius: 12px;
      background: var(--blue);
      color: #ffffff;
      font-weight: 750;
    }
  </style>
</head>
<body>
  ${renderTopbar(true)}
  <main class="wrap">
    <div class="nf-box">
      <div style="font-size:2.4rem;margin-bottom:8px;">📄</div>
      <h1>요청하신 글을 찾을 수 없어요</h1>
      <p>삭제되었거나 아직 발행되지 않은 글일 수 있습니다.</p>
      <a class="nf-btn" href="/blog">수학교육 탐구 목록으로 가기</a>
    </div>
  </main>
  <footer>© ${new Date().getFullYear()} Radix Math Lab</footer>
</body>
</html>`;
}
