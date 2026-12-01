// One-time: swap the code from Oura's "Allow" screen for a saved login.
// Used by the "Connect Oura" GitHub workflow (or run it yourself):
//   OURA_CODE=... OURA_CLIENT_ID=... OURA_CLIENT_SECRET=... node scripts/oura-connect.js out.json
// Writes the login to out.json. Never prints tokens.
import { writeFile } from 'node:fs/promises';
import { exchangeCode } from '../lib/oura-auth.js';

const out = process.argv[2];
const { OURA_CODE, OURA_CLIENT_ID, OURA_CLIENT_SECRET } = process.env;

if (!out) throw new Error('Usage: node scripts/oura-connect.js <output.json>');
if (!OURA_CLIENT_ID || !OURA_CLIENT_SECRET) throw new Error('Add the OURA_CLIENT_ID and OURA_CLIENT_SECRET secrets first.');
if (!OURA_CODE) throw new Error('No code given. Paste the code (or the whole address) from after you tapped Allow.');

const tokens = await exchangeCode({ code: OURA_CODE, clientId: OURA_CLIENT_ID, clientSecret: OURA_CLIENT_SECRET });
if (!tokens.refresh_token) throw new Error('Oura did not return a refresh token, so Vision could not stay logged in.');
await writeFile(out, JSON.stringify(tokens), { mode: 0o600 });
console.log(`Oura connected. Login valid until ${new Date(tokens.expires_at).toISOString()}, then it renews itself.`);
