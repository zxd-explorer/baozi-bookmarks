# 发布前清单（Edge / Chrome）

状态日期：2026-12-18

## 1. 技术与验证
- [x] `npm test`（75 项）、`npm run typecheck`、`npm run build` 通过
- [x] 真实扩展无头冒烟：`msedge --headless=new --load-extension=dist`，18 个页面加载正常、无控制台报错
- [x] 真实扩展基础功能：读到真实 `chrome.bookmarks`、重复检测、URL 优化列表、创建恢复点写入 `chrome.storage`
- [ ] 真实扩展手工验收（留给用户最后验证）：扫描联网权限弹窗与结果、AI 测试连接（需用户 Key）、导入 HTML 文件、拖拽移动、撤销/恢复
- [x] 开发预览 `src/dev/mockChrome.ts` 不进入生产构建
- [x] 提交改动并打 `v0.3.0-rc1` tag（docs/handoff 已收敛为唯一文件）

## 2. 视觉与资产
- [x] 最终 logo：不用 SVG 图片 logo；界面左上角是带边框的「包子」文字框（`BaoziLogo.tsx`），扩展图标为橙底圆角框 + 「包子」PNG（`npm run icons`）
- [x] 检查 `public/icons/` 生成并进入 `dist/icons/`
- [x] 商店截图（1280×800，6 张）：`docs/store/screenshots/01-overview.png` ～ `06-guide.png`
- [x] 宣传图：`docs/store/promo-small-440x280.png`、`docs/store/promo-marquee-1400x560.png`

## 3. 商店文案与合规
- [x] 商店文案：`docs/store/listing.md`
- [x] 隐私政策：`docs/store/privacy-policy.md` + `docs/store/privacy-policy.html`（上架时如需要可放 GitHub Pages / 仓库页面）
- [x] 权限说明与隐私披露（见 `listing.md` 权限表）

## 4. 遗留体验项（不阻塞上线，但建议排期）
- 标签页 AI 未配置引导再直白一点（现在有 AiNotice + 禁用 tooltip）
- 低优先级项集中见 `docs/handoff.md`「未完成」
- 性能 shortcut（>20k 书签增量索引、拼音首字母）
- Firefox 构建产物验收
