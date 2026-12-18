import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const svg = readFileSync('scripts/icon.svg');
for (const size of [16, 32, 48, 128]) {
  await sharp(svg).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
  console.log(`public/icons/icon-${size}.png`);
}
