import sharp from 'sharp';

const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect x="2" y="2" width="124" height="124" rx="28" fill="#f97316"/>
  <rect x="9" y="9" width="110" height="110" rx="22" fill="none" stroke="#fff7ed" stroke-width="6" opacity=".92"/>
  <text x="64" y="66" text-anchor="middle" dominant-baseline="central" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="46" font-weight="800" fill="#fff7ed" letter-spacing="2">包子</text>
</svg>`);

for (const size of [16, 32, 48, 128]) {
  await sharp(svg).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
  console.log(`public/icons/icon-${size}.png`);
}
