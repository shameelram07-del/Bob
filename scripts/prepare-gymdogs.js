// Copies GymDogs' week-plan code so Vision can use the exact same plan.
//   node scripts/prepare-gymdogs.js <gym-dogs/src/lib> <out-dir>
// weekPlan.js imports '@/lib/exercises' and '@/lib/day' (a Next.js alias), so
// the files are copied as .mjs with those imports pointed at the copies.
// Prints the path to set as GYMDOGS_WEEKPLAN.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error('Usage: node scripts/prepare-gymdogs.js <gym-dogs/src/lib> <out-dir>');

await mkdir(out, { recursive: true });
for (const name of ['weekPlan', 'exercises', 'day']) {
  const code = await readFile(path.join(src, `${name}.js`), 'utf8');
  const fixed = code.replace(/from\s+['"]@\/lib\/([\w-]+)['"]/g, "from './$1.mjs'");
  if (/from\s+['"]@\//.test(fixed)) throw new Error(`${name}.js imports something Vision doesn't copy`);
  await writeFile(path.join(out, `${name}.mjs`), fixed);
}
const entry = path.resolve(out, 'weekPlan.mjs');
await import(new URL(`file://${entry}`)); // fail now if it doesn't load
console.log(entry);
