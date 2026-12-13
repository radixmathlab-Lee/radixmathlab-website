#!/usr/bin/env node
// Local Cloudflare Pages Functions + D1 emulator using Node.js 22 built-in node:http & node:sqlite.
// Executes the exact production /functions/** handlers with zero external npm dependencies.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8788);
const DB_PATH = process.env.LOCAL_DB_PATH || path.join(ROOT_DIR, '.local-dev', 'blog.sqlite');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const sqliteDb = new DatabaseSync(DB_PATH);
sqliteDb.exec('PRAGMA foreign_keys = ON;');

// Faithful Cloudflare D1 interface shim over node:sqlite
function createD1Shim(db) {
  function makePrepared(sql, boundArgs = []) {
    return {
      _sql: sql,
      _args: boundArgs,
      bind(...args) {
        return makePrepared(sql, args);
      },
      async first(colName) {
        const stmt = db.prepare(sql);
        const row = stmt.get(...boundArgs);
        if (!row) return null;
        const plain = { ...row };
        return colName ? plain[colName] : plain;
      },
      async all() {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...boundArgs).map((r) => ({ ...r }));
        return { results: rows, success: true };
      },
      async run() {
        const stmt = db.prepare(sql);
        const info = stmt.run(...boundArgs);
        return {
          success: true,
          meta: {
            changes: Number(info.changes || 0),
            last_row_id: Number(info.lastInsertRowid || 0)
          }
        };
      }
    };
  }

  return {
    prepare(sql) {
      return makePrepared(sql, []);
    },
    async batch(statements) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async exec(sql) {
      db.exec(sql);
      return { count: 1 };
    }
  };
}

const env = {
  DB: createD1Shim(sqliteDb),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'radix-admin-dev-2026',
  SESSION_SECRET: process.env.SESSION_SECRET || 'local-dev-session-secret-radix-math-lab-32chars'
};

// Import exact Cloudflare Pages Functions handlers
const routes = [
  { pattern: /^\/blog\/?$/, mod: await import('../functions/blog/index.js') },
  { pattern: /^\/blog\/([^/]+)\/?$/, paramNames: ['slug'], mod: await import('../functions/blog/[slug].js') },
  { pattern: /^\/sitemap\.xml$/, mod: await import('../functions/sitemap.xml.js') },
  { pattern: /^\/robots\.txt$/, mod: await import('../functions/robots.txt.js') },
  { pattern: /^\/media\/([^/]+)$/, paramNames: ['id'], mod: await import('../functions/media/[id].js') },
  { pattern: /^\/api\/auth\/login$/, mod: await import('../functions/api/auth/login.js') },
  { pattern: /^\/api\/auth\/logout$/, mod: await import('../functions/api/auth/logout.js') },
  { pattern: /^\/api\/auth\/me$/, mod: await import('../functions/api/auth/me.js') },
  { pattern: /^\/api\/posts\/?$/, mod: await import('../functions/api/posts/index.js') },
  { pattern: /^\/api\/posts\/([^/]+)$/, paramNames: ['slug'], mod: await import('../functions/api/posts/[slug].js') },
  { pattern: /^\/api\/admin\/posts\/?$/, mod: await import('../functions/api/admin/posts/index.js') },
  { pattern: /^\/api\/admin\/posts\/([^/]+)$/, paramNames: ['id'], mod: await import('../functions/api/admin/posts/[id].js') },
  { pattern: /^\/api\/admin\/categories\/?$/, mod: await import('../functions/api/admin/categories/index.js') },
  { pattern: /^\/api\/admin\/categories\/([^/]+)$/, paramNames: ['id'], mod: await import('../functions/api/admin/categories/[id].js') },
  { pattern: /^\/api\/admin\/media$/, mod: await import('../functions/api/admin/media.js') },
  { pattern: /^\/api\/admin\/backup$/, mod: await import('../functions/api/admin/backup.js') }
];

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function readReqBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveStaticFile(pathname, res) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  else if (rel === '/admin' || rel === '/admin/') rel = '/admin/index.html';

  const absPath = path.resolve(ROOT_DIR, '.' + rel);
  if (!absPath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return true;
  }
  // Never serve server-side function sources or local db directly
  if (rel.startsWith('/functions/') || rel.startsWith('/.local-dev/') || rel.startsWith('/db/') || rel.startsWith('/scripts/')) {
    return false;
  }
  if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
    const ext = path.extname(absPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
    fs.createReadStream(absPath).pipe(res);
    return true;
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || `localhost:${PORT}`}`);
    const pathname = urlObj.pathname;

    // 1. Check Pages Functions routes
    for (const r of routes) {
      const m = pathname.match(r.pattern);
      if (!m) continue;

      const method = (req.method || 'GET').toUpperCase();
      const handlerName = 'onRequest' + method[0] + method.slice(1).toLowerCase();
      const handler = r.mod[handlerName] || r.mod.onRequest;
      if (!handler) {
        res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
        return;
      }

      const params = {};
      if (r.paramNames) {
        r.paramNames.forEach((name, idx) => {
          params[name] = m[idx + 1];
        });
      }

      const bodyBuf = ['GET', 'HEAD'].includes(method) ? undefined : await readReqBody(req);
      const webReq = new Request(urlObj.href, {
        method,
        headers: req.headers,
        body: bodyBuf && bodyBuf.length > 0 ? bodyBuf : undefined
      });

      const webRes = await handler({ request: webReq, env, params });
      const resHeaders = {};
      webRes.headers.forEach((v, k) => {
        resHeaders[k] = v;
      });
      res.writeHead(webRes.status, resHeaders);
      const arrBuf = await webRes.arrayBuffer();
      res.end(Buffer.from(arrBuf));
      return;
    }

    // 2. Serve static files
    if (serveStaticFile(pathname, res)) return;

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    console.error('Dev server error:', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Radix Math Lab local Pages+D1 server running at http://127.0.0.1:${PORT}`);
  console.log(`SQLite DB: ${DB_PATH}`);
});
