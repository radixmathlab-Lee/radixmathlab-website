// Cloudflare D1 schema bootstrap & data access helpers.
// Automatically ensures tables, initial 5 categories, and initial draft post exist.

let schemaEnsured = false;

export const INITIAL_CATEGORIES = [
  { name: '수학교육 철학', slug: 'math-education-philosophy', description: '수학을 왜 배우고 가르치는지에 대한 본질적인 고민과 관점', sort_order: 1 },
  { name: '수학 학습 방법', slug: 'math-learning-methods', description: '아이의 수학적 사고를 키우는 구체적인 학습 방법과 전략', sort_order: 2 },
  { name: '학습 경험과 성찰', slug: 'learning-experiences', description: '조카 및 아이들과 함께한 실제 수학 학습 세션의 기록과 성찰', sort_order: 3 },
  { name: '교육적 실험과 시도', slug: 'educational-experiments', description: '새로운 수학 탐색 도구와 교육적 실험에 대한 이야기', sort_order: 4 },
  { name: 'AI와 수학교육', slug: 'ai-and-math-education', description: 'AI 시대의 수학 학습, 도구 활용, 그리고 미래 교육의 방향', sort_order: 5 }
];

export function requireDb(env) {
  if (!env || !env.DB) {
    throw new Error('D1_NOT_BOUND');
  }
  return env.DB;
}

export const FIRST_DRAFT_POST = {
  title: 'AI가 문제를 푸는 시대, 우리는 왜 수학을 배워야 할까?',
  slug: 'why-learn-math-in-the-ai-era',
  author: '이보람 박사',
  categorySlug: 'math-education-philosophy',
  coverImageUrl: '/assets/blog/AI_Glasses_Make_Headlines_in_Korea.png',
  contentHtml: [
    '<p>AI가 몇 초 만에 수학 문제를 풀고, 그 풀이 과정까지 설명해 주는 시대가 되었다. 이제는 AI 안경을 통해 눈앞에 있는 수학 문제의 답을 바로 확인할 수도 있다. (AI 안경으로 수능 수학 문제 4개를 10초 만에 해결  , The Korea Times, 2026-11-11 | AI 안경으로 수능 수학 22분 만에 98점  , 경향신문. 2026-11-16)</p>',
    '<p>수학교육연구가로서 초등학교 2학년인 조카의 수학 학습 과정을 설계하고 함께 학습 세션을 진행하면서, 나 역시 한 가지 근본적인 질문에 대해 다시 생각해 보게 되었다.</p>',
    '<p>AI 시대에도 우리는 여전히 수학을 배워야 할까? 그렇다면 그 이유는 무엇일까?</p>',
    '<p>이 질문에 대한 답을 생각하다 보니, 내가 수학을 배우면서 느꼈던 신기함이 떠올랐다.</p>',
    '<h2>수학을 통해 새로운 시각을 얻는다는 것</h2>',
    '<p>내가 미적분을 배우면서 느꼈던 신기함, 그리고 "와!" 하는 감탄은 단순히 미적분 문제를 풀어 답을 구할 수 있게 되었다는 데 있지 않았다.</p>',
    '<p>오히려 연속적으로 변화하는 현상을 작은 부분으로 나누어 근사하고, 극한의 과정을 통해 전체를 이해할 수 있다는 새로운 사고방식이 무척 신기하게 다가왔다.</p>',
    '<p>이전의 나는 생각하지 못했던 방식으로 현상을 바라볼 수 있는 시각을 하나 더 얻은 느낌이었다.</p>',
    '<p>이러한 시각은 미적분 문제를 풀 때만 사용되는 것이 아니다. 앞으로 마주하게 될 다양한 현상과 문제를 이해하고 해결하는 과정에서 적용해 볼 수 있는 하나의 사고 도구가 된다.</p>',
    '<p>나는 이러한 점에서 수학이 매력적인 학문이라고 생각한다.</p>',
    '<p>꼭 수학을 업으로 삼는 수학자가 되지 않더라도, 우리가 학교 교육과정에서 배우는 수학 개념 속에 담긴 다양한 시각을 알아가는 것 자체가 수학을 배우는 중요한 이유가 될 수 있지 않을까?</p>',
    '<p>이러한 시각은 우리가 일상적인 감각과 직관만으로는 볼 수 없었던 것들을 볼 수 있게 해주고, 세상을 다르게 바라볼 수 있는 새로운 기회를 제공해 주기 때문이다.</p>',
    '<p>수학을 배우기 전과 후에 달라지는 것이 단순히 이전에는 풀지 못했던 수학 문제를 풀 수 있게 되는 것만은 아니라는 것.</p>',
    '<p>수학 개념이 내포하고 있는 시각을 내재화함으로써 내가 세상을 바라보고 해석하는 방식을 확장할 수 있다는 것.</p>',
    '<p>나는 그것이 수학 학습의 중요한 가치 중 하나라고 생각한다.</p>',
    '<p>그리고 이러한 시각의 다양화를 수학 학습의 중심에 놓으면, AI가 많은 수학 문제를 손쉽게 해결하는 시대에도 우리가 수학을 배워야 하는 이유를 생각해 볼 수 있다.</p>',
    '<h2>AI가 대신할 수 없는 경험</h2>',
    '<p>달리기를 생각해 보자.</p>',
    '<p>AI는 어떻게 달려야 하는지, 어떤 훈련을 해야 하는지, 어떻게 하면 더 멀리 달릴 수 있는지 우리보다 더 많은 정보를 알고 있을지도 모른다. 그리고 이러한 정보를 몇 초 만에 우리에게 전달해 줄 수도 있다.</p>',
    '<p>그러나 우리가 직접 달리고 훈련하지 않는다면, 10km, 20km를 달릴 수 있게 되는 과정에서 일어나는 몸의 변화와 이전에는 느끼지 못했던 감각을 경험할 수는 없을 것이다.</p>',
    '<p>나는 수학 학습에도 이와 비슷한 측면이 있다고 생각한다.</p>',
    '<p>AI가 수학 문제의 답을 구해줄 수 있다는 것과, 내가 그 답에 도달하는 사고방식을 경험하고 그것을 나의 것으로 만들어 간다는 것은 다른 이야기이다.</p>',
    '<p>AI의 도움을 받아 답과 풀이 과정은 손쉽게 만날 수 있다.</p>',
    '<p>하지만 그 답에 도달하는 과정에 담긴 관점이 내 사고의 일부가 되기 위해서는, 나 역시 수학 개념이 내포하고 있는 관점을 경험하고 이해하는 과정이 필요하지 않을까?</p>',
    '<h2>그렇다면 AI 시대, 수학을 배울 때 무엇을 지향해야 할까?</h2>',
    '<p>AI의 등장으로 수학 문제의 답을 얻는 것은 이전보다 쉬워졌다.</p>',
    '<p>그렇다면 우리는 오히려 수학을 통해 어떤 경험을 할 수 있는지, 그리고 그 경험이 우리의 사고를 어떻게 변화시킬 수 있는지에 더 집중해 볼 수 있지 않을까?</p>',
    '<p>나는 단순히 더 어려운 수학 문제를 풀 수 있는 사람이 되기보다는, 수학을 배우면서 나 자신의 시각을 넓히고, 그 시각을 삶 속에서 마주하는 여러 문제에 적용해 보며, 내가 살아가는 세상을 다양한 방식으로 해석할 수 있는 사람이 되고 싶다.</p>',
    '<p>그리고 지금 초등학교 2학년인 우리 조카에게도 이러한 수학 학습의 경험을 제공해 주고 싶다.</p>',
    '<p>단순히 많은 수학 문제를 풀 수 있는 아이가 되기보다는, 수학 개념 속에 담긴 다양한 관점을 경험하고, 그러한 경험이 쌓이면서 자신이 살아가는 세상을 조금씩 더 다양한 시각으로 바라볼 수 있는 아이가 되었으면 한다.</p>',
    '<p>수학을 배우는 즐거움이 정답을 맞히는 순간에만 있는 것이 아니라, 이전에는 보이지 않았던 무언가가 보이기 시작하는 순간에도 있다는 것을 경험했으면 한다.</p>',
    '<p>그런 의미에서 AI 시대의 수학교육은 여전히 중요하며, 어쩌면 앞으로 더욱 중요해질지도 모르겠다.</p>',
    '<p>오히려 지금이야말로 우리가 수학을 배우는 목적을 다시 생각해 볼 수 있는 기회가 아닐까?</p>',
    '<p>그리고 그 목적에 맞추어 AI를 활용한다면, 이전보다 더욱 풍부하고 의미 있는 수학 학습을 경험할 수 있지 않을까?</p>',
    '<h2>그렇다면, 어떻게?</h2>',
    '<p>수학 개념이 내포하는 다양한 시각의 내재화를 수학 학습의 중요한 목적으로 삼는다면, 자연스럽게 다음 질문으로 이어진다.</p>',
    '<p>그렇다면 우리는 어떻게 수학을 배워야 할까?</p>',
    '<p>어떠한 학습 경험을 통해 수학 개념 속에 담긴 관점을 발견하고, 그 관점을 자신의 사고의 일부로 만들어 갈 수 있을까?</p>',
    '<p>앞으로 조카와 함께 수학 학습 세션을 진행하며, 이 \'어떻게?\'에 대한 나의 고민과 시도, 그리고 그 과정에서 얻게 되는 경험과 생각을 공유해 보고자 한다.</p>'
  ].join('')
};

export async function ensureSchema(db) {
  if (schemaEnsured) return;

  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        author TEXT NOT NULL DEFAULT '이보람 박사',
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        cover_image_url TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        content_html TEXT NOT NULL DEFAULT '',
        seo_title TEXT NOT NULL DEFAULT '',
        seo_description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        published_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_posts_status_pub ON posts (status, published_at DESC, id DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_posts_category ON posts (category_id)`),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS media (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_mode TEXT NOT NULL DEFAULT 'd1',
        data_base64 TEXT,
        alt_text TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
      )
    `)
  ]);

  // Seed initial 5 categories ONLY when categories table is empty (so admin deletions stay deleted)
  const catCountRow = await db.prepare('SELECT COUNT(*) AS cnt FROM categories').first();
  if (!catCountRow || Number(catCountRow.cnt) === 0) {
    const stmts = INITIAL_CATEGORIES.map((c) =>
      db.prepare('INSERT OR IGNORE INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)')
        .bind(c.name, c.slug, c.description, c.sort_order)
    );
    await db.batch(stmts);
  }

  // Seed first draft post verbatim when posts table is empty
  const postCountRow = await db.prepare('SELECT COUNT(*) AS cnt FROM posts').first();
  if (!postCountRow || Number(postCountRow.cnt) === 0) {
    const philCat = await db.prepare('SELECT id FROM categories WHERE slug = ?').bind(FIRST_DRAFT_POST.categorySlug).first();
    await db.prepare(`
      INSERT OR IGNORE INTO posts (
        title, slug, author, category_id, cover_image_url, summary, content_html, seo_title, seo_description, status, published_at
      ) VALUES (?, ?, ?, ?, ?, '', ?, '', '', 'draft', NULL)
    `).bind(
      FIRST_DRAFT_POST.title,
      FIRST_DRAFT_POST.slug,
      FIRST_DRAFT_POST.author,
      philCat ? philCat.id : null,
      FIRST_DRAFT_POST.coverImageUrl,
      FIRST_DRAFT_POST.contentHtml
    ).run();
  }

  schemaEnsured = true;
}

export function resetSchemaCacheForTests() {
  schemaEnsured = false;
}

export async function listCategories(db, { publishedOnlyCounts = false } = {}) {
  const sql = publishedOnlyCounts
    ? `
      SELECT c.id, c.name, c.slug, c.description, c.sort_order, c.created_at,
        (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id AND p.status = 'published') AS post_count
      FROM categories c
      ORDER BY c.sort_order ASC, c.id ASC
    `
    : `
      SELECT c.id, c.name, c.slug, c.description, c.sort_order, c.created_at,
        (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id) AS post_count
      FROM categories c
      ORDER BY c.sort_order ASC, c.id ASC
    `;
  const res = await db.prepare(sql).all();
  return res.results || [];
}

export async function listPublishedPosts(db, { categorySlug = null } = {}) {
  if (categorySlug) {
    const res = await db.prepare(`
      SELECT p.id, p.title, p.slug, p.author, p.category_id, p.cover_image_url, p.summary,
             p.seo_title, p.seo_description, p.status, p.published_at, p.created_at, p.updated_at,
             c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.status = 'published' AND c.slug = ?
      ORDER BY COALESCE(p.published_at, p.created_at) DESC, p.id DESC
    `).bind(categorySlug).all();
    return res.results || [];
  }

  const res = await db.prepare(`
    SELECT p.id, p.title, p.slug, p.author, p.category_id, p.cover_image_url, p.summary,
           p.seo_title, p.seo_description, p.status, p.published_at, p.created_at, p.updated_at,
           c.name AS category_name, c.slug AS category_slug
    FROM posts p
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'published'
    ORDER BY COALESCE(p.published_at, p.created_at) DESC, p.id DESC
  `).all();
  return res.results || [];
}

export async function getPostBySlug(db, slug, { includeDraft = false } = {}) {
  const sql = includeDraft
    ? `
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.slug = ?
    `
    : `
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.slug = ? AND p.status = 'published'
    `;
  return await db.prepare(sql).bind(slug).first();
}

export async function getRelatedPosts(db, postId, categoryId, limit = 3) {
  const res = await db.prepare(`
    SELECT p.id, p.title, p.slug, p.cover_image_url, p.summary, p.published_at, p.created_at,
           c.name AS category_name, c.slug AS category_slug
    FROM posts p
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'published' AND p.id != ?
    ORDER BY
      CASE WHEN p.category_id = ? THEN 0 ELSE 1 END ASC,
      COALESCE(p.published_at, p.created_at) DESC,
      p.id DESC
    LIMIT ?
  `).bind(postId, categoryId ?? -1, limit).all();
  return res.results || [];
}

export async function ensureUniquePostSlug(db, desiredSlug, excludeId = null) {
  let candidate = desiredSlug;
  let counter = 2;
  while (counter <= 100) {
    const row = excludeId
      ? await db.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?').bind(candidate, excludeId).first()
      : await db.prepare('SELECT id FROM posts WHERE slug = ?').bind(candidate).first();
    if (!row) return candidate;
    candidate = `${desiredSlug}-${counter}`;
    counter += 1;
  }
  return `${desiredSlug}-${Date.now().toString(36)}`;
}

export async function ensureUniqueCategorySlug(db, desiredSlug, excludeId = null) {
  let candidate = desiredSlug;
  let counter = 2;
  while (counter <= 100) {
    const row = excludeId
      ? await db.prepare('SELECT id FROM categories WHERE slug = ? AND id != ?').bind(candidate, excludeId).first()
      : await db.prepare('SELECT id FROM categories WHERE slug = ?').bind(candidate).first();
    if (!row) return candidate;
    candidate = `${desiredSlug}-${counter}`;
    counter += 1;
  }
  return `${desiredSlug}-${Date.now().toString(36)}`;
}
