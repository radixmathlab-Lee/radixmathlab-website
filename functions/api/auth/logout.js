import { clearSessionCookie, jsonResponse } from '../../_lib/auth.js';

export async function onRequestPost({ request }) {
  return jsonResponse(
    { ok: true, authenticated: false },
    200,
    { 'Set-Cookie': clearSessionCookie(request) }
  );
}
