import { createSessionCookie, jsonResponse, verifyAdminPassword } from '../../_lib/auth.js';

// Simple per-isolate rate tracking to slow brute-force attempts
const failedAttempts = new Map();

export async function onRequestPost({ request, env }) {
  const clientKey = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local';
  const now = Date.now();
  const rec = failedAttempts.get(clientKey);
  if (rec && rec.count >= 8 && now - rec.lastFail < 60_000) {
    return jsonResponse(
      { error: '로그인 시도가 너무 많습니다. 1분 후 다시 시도해 주세요.' },
      429
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: '잘못된 요청 형식입니다.' }, 400);
  }

  const password = String(body?.password ?? '');
  const result = await verifyAdminPassword(password, env);

  if (!result.configured) {
    return jsonResponse(
      {
        error: '서버에 관리자 비밀번호(ADMIN_PASSWORD) 환경변수가 설정되지 않았습니다. Cloudflare Pages 설정에서 환경변수를 등록해 주세요.'
      },
      503
    );
  }

  if (!result.valid) {
    const prevCount = rec && now - rec.lastFail < 300_000 ? rec.count : 0;
    failedAttempts.set(clientKey, { count: prevCount + 1, lastFail: now });
    return jsonResponse({ error: '비밀번호가 일치하지 않습니다.' }, 401);
  }

  failedAttempts.delete(clientKey);
  const cookie = await createSessionCookie(request, env);
  return jsonResponse(
    { ok: true, authenticated: true },
    200,
    { 'Set-Cookie': cookie }
  );
}
