// Before each publish: make sure the Oura login is fresh.
//   node scripts/oura-token.js <changed-login.json>
// Reads OURA_TOKENS, OURA_CLIENT_ID, OURA_CLIENT_SECRET from the environment.
// - Hands the access token to later workflow steps as OURA_TOKEN (masked).
// - If the login was renewed, writes the new one to <changed-login.json> so the
//   workflow can save it back to the OURA_TOKENS secret.
// - If anything is wrong, warns and carries on: the site still publishes,
//   the Oura card just shows sample data.
import { appendFile, writeFile } from 'node:fs/promises';
import { freshTokens } from '../lib/oura-auth.js';

const out = process.argv[2];
const { OURA_TOKENS, OURA_CLIENT_ID, OURA_CLIENT_SECRET, GITHUB_ENV } = process.env;

function warn(msg) {
  console.log(`::warning title=Oura::${msg}`);
}

if (!OURA_TOKENS) {
  console.log('Oura not connected yet (no OURA_TOKENS secret). Skipping.');
  process.exit(0);
}
if (!OURA_CLIENT_ID || !OURA_CLIENT_SECRET) {
  warn('OURA_CLIENT_ID / OURA_CLIENT_SECRET secrets missing.');
  process.exit(0);
}

let saved;
try {
  saved = JSON.parse(OURA_TOKENS);
} catch {
  warn('OURA_TOKENS secret is not valid. Run "Connect Oura" again.');
  process.exit(0);
}

let result;
try {
  result = await freshTokens(saved, { clientId: OURA_CLIENT_ID, clientSecret: OURA_CLIENT_SECRET });
} catch (err) {
  warn(`${err.message}. If this keeps happening, run "Connect Oura" again.`);
  process.exit(0);
}

const { tokens, changed } = result;
console.log(`::add-mask::${tokens.access_token}`);
if (tokens.refresh_token) console.log(`::add-mask::${tokens.refresh_token}`);

if (changed) {
  await writeFile(out, JSON.stringify(tokens), { mode: 0o600 });
  console.log('Oura login renewed; saving the new one.');
} else {
  console.log(`Oura login still fresh (until ${new Date(tokens.expires_at).toISOString()}).`);
}

if (GITHUB_ENV) await appendFile(GITHUB_ENV, `OURA_TOKEN=${tokens.access_token}\n`);
