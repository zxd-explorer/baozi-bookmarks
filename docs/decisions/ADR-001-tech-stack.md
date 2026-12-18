# ADR-001 技术栈

## 决定
Vite 8 多入口 + React 19 + TS strict + Tailwind v4 + zustand + @tanstack/react-virtual + lucide-react + vitest。

## 理由
- 源扩展是 15MB 构建产物（shiki + mermaid 全家桶），书签工具不需要，重写后约 94KB gzip。
- 不用 CRXJS / WXT：多一层框架依赖，manifest 手写更可控。
- Tailwind v4 零配置；zustand 约 1KB；vitest 直接测 `src/core` 纯函数。
- 扫描放 Web Worker，避免长任务卡 UI。

## 后果
- 新增依赖要过"是否真的需要"这一关。
- `dist/` 必须包含 `manifest.json`、`background.js`、`dashboard.html`。
