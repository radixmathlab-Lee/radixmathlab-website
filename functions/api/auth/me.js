import { isAdmin, jsonResponse } from '../../_lib/auth.js';

export async function onRequestGet({ request, env }) {
  const authenticated = await isAdmin(request, env);
  const configured = Boolean(env && env.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).trim());
  const dbBound = Boolean(env && env.DB);
  return jsonResponse({
    authenticated,
    configured,
    dbBound
  });
}
