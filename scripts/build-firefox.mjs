import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

rmSync('dist-firefox', { recursive: true, force: true });
execSync('npx vite build --outDir dist-firefox', { stdio: 'inherit' });
const manifestPath = 'dist-firefox/manifest.json';
const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
m.background = { scripts: ['background.js'], type: 'module' };
m.browser_specific_settings = {
  gecko: { id: 'baozi-bookmarks@example.com', strict_min_version: '128.0' },
};
writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n');
console.log('dist-firefox ready');
