import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

rmSync('dist-firefox', { recursive: true, force: true });
execSync('npx vite build --outDir dist-firefox', { stdio: 'inherit' });
const manifestPath = 'dist-firefox/manifest.json';
const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
m.background = { scripts: ['background.js'], type: 'module' };
m.permissions = (m.permissions ?? []).filter((p) => p !== 'favicon');
m.browser_specific_settings = {
  gecko: {
    id: 'baozi-bookmarks@zxd-explorer.github.io',
    strict_min_version: '142.0',
    data_collection_permissions: { required: ['none'], optional: ['bookmarksInfo'] },
  },
};
if (m.background.service_worker || m.permissions.includes('favicon')) throw new Error('Firefox manifest validation failed');
writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n');
console.log('dist-firefox ready');
