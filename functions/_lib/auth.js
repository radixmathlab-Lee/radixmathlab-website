// Server-side Admin Authentication (Web Crypto HMAC-SHA256 signed HttpOnly cookie)
// Enforces admin authorization at the server/API level for every protected route.

const COOKIE_NAME = 'rml_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function sha256Bytes(text) {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(String(text)));
  return new Uint8Array(buf);
}

function constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSigningSecret(env) {
  if (env && env.SESSION_SECRET && String(env.SESSION_SECRET).trim().length >= 16) {
    return String(env.SESSION_SECRET).trim();
  }
  if (env && env.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).trim().length > 0) {
    return `rml-derived-session-key::${String(env.ADMIN_PASSWORD).trim()}`;
  }
  return null;
}

async function signPayload(payloadB64, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  return toBase64Url(new Uint8Array(sigBuf));
}

export function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const map = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

export async function verifyAdminPassword(inputPassword, env) {
  if (!env || !env.ADMIN_PASSWORD || !String(env.ADMIN_PASSWORD).trim()) {
    return { configured: false, valid: false };
  }
  const expectedHash = await sha256Bytes(String(env.ADMIN_PASSWORD));
  const actualHash = await sha256Bytes(String(inputPassword ?? ''));
  return {
    configured: true,
    valid: constantTimeEqual(expectedHash, actualHash)
  };
}

export async function createSessionCookie(request, env) {
  const secret = getSigningSecret(env);
  if (!secret) {
    throw new Error('ADMIN_PASSWORD or SESSION_SECRET is not configured');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    role: 'admin',
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS
  };
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sigB64 = await signPayload(payloadB64, secret);
  const token = `${payloadB64}.${sigB64}`;

  const isHttps = new URL(request.url).protocol === 'https:';
  const attrs = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function clearSessionCookie(request) {
  const isHttps = new URL(request.url).protocol === 'https:';
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export async function isAdmin(request, env) {
  const secret = getSigningSecret(env);
  if (!secret) return false;

  const cookies = parseCookies(request);
  const token = cookies[COOKIE_NAME];
  if (!token || !token.includes('.')) return false;

  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  try {
    const expectedSig = await signPayload(payloadB64, secret);
    const actualBytes = encoder.encode(sigB64);
    const expectedBytes = encoder.encode(expectedSig);
    if (!constantTimeEqual(actualBytes, expectedBytes)) return false;

    const payloadJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const payload = JSON.parse(payloadJson);
    const nowSec = Math.floor(Date.now() / 1000);
    return payload.role === 'admin' && Number.isFinite(payload.exp) && payload.exp > nowSec;
  } catch (_) {
    return false;
  }
}

export async function requireAdmin(request, env) {
  const ok = await isAdmin(request, env);
  if (!ok) {
    return jsonResponse(
      { error: '관리자 인증이 필요합니다. 로그인 후 다시 시도해 주세요.' },
      401
    );
  }
  return null;
}
