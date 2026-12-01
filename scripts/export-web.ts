/**
 * The browser build of the REAL app (react-native-web): the same screens and code as the phone, exported as static files.
 * Usage: npx tsx scripts/export-web.ts <out dir>   (then publish the folder as the Artifact; see docs in the session notes)
 * Absolute paths are made relative so the folder works under any address (an Artifact lives under its own path).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('usage: export-web.ts <out dir>');
rmSync(out, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], { stdio: 'inherit', shell: true });

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(out)) {
  if (f.endsWith('.js')) {
    let s = readFileSync(f, 'utf8');
    s = s.replaceAll('"/assets/', '"assets/').replaceAll("'/assets/", "'assets/").replaceAll('"/_expo/', '"_expo/');
    writeFileSync(f, s);
  } else if (f.endsWith('index.html')) {
    let s = readFileSync(f, 'utf8');
    s = s.replaceAll('src="/', 'src="').replaceAll('href="/', 'href="');
    writeFileSync(f, s);
  }
}
console.log('web build ready:', out, walk(out).length, 'files');
