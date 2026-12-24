import { execSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const distZip = `release/baozi-bookmarks-${version}-firefox.zip`;
const sourceZip = `release/baozi-bookmarks-${version}-source.zip`;

execSync('npm run build:firefox', { stdio: 'inherit' });
execSync('npx --no-install web-ext lint --source-dir dist-firefox', { stdio: 'inherit' });
execSync(
  `npx --no-install web-ext build --source-dir dist-firefox --artifacts-dir release --filename ${distZip.split('/').pop()} --overwrite-dest --no-input`,
  { stdio: 'inherit' },
);
// AMO 对压缩产物要求源码包：内容取最近一次提交（先 commit 再打包）
execSync(`git archive --format=zip -o "${sourceZip}" HEAD`, { stdio: 'inherit' });
for (const f of [distZip, sourceZip]) {
  if (statSync(f).size === 0) throw new Error(`empty archive: ${f}`);
}
console.log('firefox packages ready:', distZip, sourceZip);
