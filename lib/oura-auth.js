// Oura login (OAuth2). Personal access tokens were retired in Dec 2025, so
// Vision logs in once, then keeps itself logged in with refresh tokens.
//
// Saved login ("tokens") shape, stored as the OURA_TOKENS secret:
//   { "access_token": "...", "refresh_token": "...", "expires_at": 1767225600000 }
//
// Refresh tokens can be single-use: every refresh may hand back a NEW one,
// which must be saved before anything else happens or the login is lost.

export const AUTH_URL = 'https://cloud.ouraring.com/oauth/authorize';
export const TOKEN_URL = 'https://api.ouraring.com/oauth/token';
export const REDIRECT_URI = 'http://localhost:8080/oura/callback';
export const SCOPES = 'daily heartrate';

// Renew this long before the access token actually expires.
const EARLY_MS = 30 * 60_000;

export function authorizeUrl(clientId, state = 'vision') {
  const q = new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: REDIRECT_URI, scope: SCOPES, state,
  });
  return `${AUTH_URL}?${q}`;
}

/** Accepts the bare code, or the whole address-bar URL it came in. */
export function extractCode(input = '') {
  const text = String(input).trim();
  const q = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text.includes('code=') ? text : '';
  const fromUrl = q && new URLSearchParams(q).get('code');
  return (fromUrl || text).trim();
}

export function toTokens(json, previous = null, now = Date.now()) {
  if (!json?.access_token) throw new Error('Oura gave no access token');
  const seconds = Number(json.expires_in);
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token ?? previous?.refresh_token ?? null,
    expires_at: now + (Number.isFinite(seconds) && seconds > 0 ? seconds : 86_400) * 1000,
  };
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Never include tokens in errors — only Oura's error name.
    throw new Error(`Oura login failed: HTTP ${res.status}${body.error ? ` (${body.error})` : ''}`);
  }
  return body;
}

export async function exchangeCode({ code, clientId, clientSecret, now = Date.now() }) {
  const json = await tokenRequest({
    grant_type: 'authorization_code', code: extractCode(code),
    redirect_uri: REDIRECT_URI, client_id: clientId, client_secret: clientSecret,
  });
  return toTokens(json, null, now);
}

/**
 * Returns { tokens, changed }. Only talks to Oura when the access token is
 * missing or close to expiring, so refresh tokens rotate as rarely as possible.
 */
export async function freshTokens(tokens, { clientId, clientSecret, now = Date.now() }) {
  if (tokens?.access_token && Number(tokens.expires_at) - now > EARLY_MS) {
    return { tokens, changed: false };
  }
  if (!tokens?.refresh_token) throw new Error('No Oura refresh token saved. Run "Connect Oura" again.');
  const json = await tokenRequest({
    grant_type: 'refresh_token', refresh_token: tokens.refresh_token,
    client_id: clientId, client_secret: clientSecret,
  });
  return { tokens: toTokens(json, tokens, now), changed: true };
}
