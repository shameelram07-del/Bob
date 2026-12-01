// Builds the site for GitHub Pages into _site/.
// Pages can't run server.js, so we fetch the data here (in GitHub Actions)
// and save it as data/<name>.json for the page to read.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, ROUTES } from '../lib/api.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_site');

await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'data'), { recursive: true });
for (const item of ['index.html', 'css', 'js']) {
  await cp(path.join(ROOT, item), path.join(OUT, item), { recursive: true });
}

// Only publish personal data if explicitly allowed — the Pages site is public.
const env = { ...process.env };
if (env.PUBLISH_PERSONAL_DATA !== 'true') {
  delete env.OURA_TOKEN;
  delete env.GYMDOGS_API_KEY;
  delete env.GYMDOGS_USER_ID;
}

for (const name of ROUTES) {
  const { body } = await handle(name, env);
  await writeFile(path.join(OUT, 'data', `${name}.json`), JSON.stringify(body));
  console.log(`${name}: ${body.live ? 'live' : `sample (${body.reason ?? body.error})`}`);
}
