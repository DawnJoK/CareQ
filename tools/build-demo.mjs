// Builds the browser-only demo for GitHub Pages into dist-demo/.   npm run demo:build
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist-demo');
execSync('npx expo export --platform web --output-dir ../../dist-demo --clear', {
  cwd: path.join(root, 'apps/shell'), stdio: 'inherit',
  env: { ...process.env, CI: '1', EXPO_PUBLIC_DEMO: '1', EXPO_BASE_URL: process.env.EXPO_BASE_URL ?? '/CareQ' },
});
fs.writeFileSync(path.join(out, '.nojekyll'), ''); // GitHub Pages must serve the _expo/ folder
fs.copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html'));
console.log('demo built ->', out);
