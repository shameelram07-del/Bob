import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { authorizeUrl, extractCode, toTokens, freshTokens, exchangeCode, REDIRECT_URI, TOKEN_URL, TOKEN_URL_LEGACY } from '../lib/oura-auth.js';

const run = promisify(execFile);
const NOW = Date.parse('2026-12-01T00:00:00Z');
const creds = { clientId: 'cid', clientSecret: 'shh', now: NOW };

test('authorizeUrl asks only for daily + heartrate and the localhost callback', () => {
  const u = new URL(authorizeUrl('cid'));
  assert.equal(u.origin + u.pathname, 'https://cloud.ouraring.com/oauth/authorize');
  assert.equal(u.searchParams.get('client_id'), 'cid');
  assert.equal(u.searchParams.get('redirect_uri'), REDIRECT_URI);
  assert.equal(u.searchParams.get('scope'), 'daily heartrate');
  assert.equal(u.searchParams.get('response_type'), 'code');
});

test('extractCode takes a bare code or the whole address', () => {
  assert.equal(extractCode('  abc123 '), 'abc123');
  assert.equal(extractCode('http://localhost:8080/oura/callback?code=xyz789&scope=daily&state=vision'), 'xyz789');
  assert.equal(extractCode('code=q1&state=s'), 'q1');
});

test('toTokens keeps the old refresh token if Oura sends none', () => {
  const t = toTokens({ access_token: 'a2', expires_in: 3600 }, { refresh_token: 'r1' }, NOW);
  assert.deepEqual(t, { access_token: 'a2', refresh_token: 'r1', expires_at: NOW + 3_600_000 });
});

test('freshTokens leaves a fresh login alone (no call to Oura)', async () => {
  const f = mock.method(globalThis, 'fetch', async () => { throw new Error('should not be called'); });
  const tokens = { access_token: 'a', refresh_token: 'r', expires_at: NOW + 3 * 3_600_000 };
  const r = await freshTokens(tokens, creds);
  f.mock.restore();
  assert.equal(r.changed, false);
  assert.equal(r.tokens, tokens);
});

test('freshTokens renews a nearly expired login and keeps the NEW refresh token', async () => {
  let sent;
  const f = mock.method(globalThis, 'fetch', async (url, opts) => {
    sent = { url, body: Object.fromEntries(new URLSearchParams(opts.body)) };
    return new Response(JSON.stringify({ access_token: 'a2', refresh_token: 'r2', expires_in: 86400 }));
  });
  const r = await freshTokens({ access_token: 'a1', refresh_token: 'r1', expires_at: NOW + 60_000 }, creds);
  f.mock.restore();
  assert.equal(sent.url, 'https://moi.ouraring.com/oauth/v2/ext/oauth-token');
  assert.deepEqual(sent.body, { grant_type: 'refresh_token', refresh_token: 'r1', client_id: 'cid', client_secret: 'shh' });
  assert.deepEqual(r, { changed: true, tokens: { access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 86_400_000 } });
});

test('login errors never include tokens', async () => {
  const f = mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ error: 'invalid_grant', refresh_token: 'leak' }), { status: 400 }));
  await assert.rejects(
    freshTokens({ refresh_token: 'r1', expires_at: 0 }, creds),
    (e) => /HTTP 400 \(invalid_grant\)/.test(e.message) && !e.message.includes('r1') && !e.message.includes('leak'),
  );
  f.mock.restore();
});

test('code swap tries moi.ouraring.com first, then the old endpoint on 400', async () => {
  const urls = [];
  const f = mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url);
    return url === TOKEN_URL
      ? new Response(JSON.stringify({ error: 'invalid_request' }), { status: 400 })
      : new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 100 }));
  });
  const t = await exchangeCode({ code: 'C1', clientId: 'cid', clientSecret: 'shh', now: NOW });
  f.mock.restore();
  assert.deepEqual(urls, [TOKEN_URL, TOKEN_URL_LEGACY]);
  assert.equal(t.access_token, 'a');
});

test('code swap does not fall back on server errors', async () => {
  const urls = [];
  const f = mock.method(globalThis, 'fetch', async (url) => { urls.push(url); return new Response('{}', { status: 503 }); });
  await assert.rejects(exchangeCode({ code: 'C1', clientId: 'cid', clientSecret: 'shh' }), /HTTP 503/);
  f.mock.restore();
  assert.deepEqual(urls, [TOKEN_URL]);
});

test('exchangeCode sends the code from a pasted address', async () => {
  let body;
  const f = mock.method(globalThis, 'fetch', async (url, opts) => {
    body = Object.fromEntries(new URLSearchParams(opts.body));
    return new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 100 }));
  });
  await exchangeCode({ code: 'http://localhost:8080/oura/callback?code=C1&state=x', clientId: 'cid', clientSecret: 'shh', now: NOW });
  f.mock.restore();
  assert.equal(body.grant_type, 'authorization_code');
  assert.equal(body.code, 'C1');
  assert.equal(body.redirect_uri, REDIRECT_URI);
});

test('oura-token script hands a fresh token to later steps without renewing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'oura-'));
  const envFile = path.join(dir, 'env'); await writeFile(envFile, '');
  const out = path.join(dir, 'new.json');
  const tokens = { access_token: 'acc-1', refresh_token: 'ref-1', expires_at: Date.now() + 5 * 3_600_000 };
  const { stdout } = await run(process.execPath, ['scripts/oura-token.js', out], {
    env: { ...process.env, OURA_TOKENS: JSON.stringify(tokens), OURA_CLIENT_ID: 'c', OURA_CLIENT_SECRET: 's', GITHUB_ENV: envFile },
  });
  assert.match(stdout, /::add-mask::acc-1/);
  assert.equal(await readFile(envFile, 'utf8'), 'OURA_TOKEN=acc-1\n');
  await assert.rejects(access(out)); // nothing to save
});

test('oura-token script skips quietly when Oura is not connected', async () => {
  const { stdout } = await run(process.execPath, ['scripts/oura-token.js', '/dev/null'], {
    env: { ...process.env, OURA_TOKENS: '' },
  });
  assert.match(stdout, /not connected/);
});
