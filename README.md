# 包子书签整理（Baozi Bookmark Organizer）

一个本地优先的浏览器书签整理扩展（Edge / Chrome MV3）。不联网、不上传，所有数据存在本机。

## 功能

- 总览：整理度、书签数、待处理项
- 失效链接扫描（Web Worker、并发限流、可暂停/续扫、不带凭据、内网跳过）
- 重复书签（URL 规范化分组、保留建议）
- 空文件夹、单书签文件夹合并、书签栏污染提醒
- 标签体系：AI 打标签（OpenAI 兼容接口，BYOK）、标签改名/合并/删除、备注/别名
- AI 重命名、自然语言整理指令
- 分布视图（按域名/目录/标签，条形/书架）
- 收藏时间线、习惯统计、沉睡书签（按需申请 history 权限）
- 规则引擎、智能文件夹
- 导入导出（HTML/JSON/Markdown 报告）、恢复点、操作记录撤销、审计日志
- 命令面板（Ctrl/Cmd+K）、首次引导、暗色模式

## 开发

```bash
npm install
npm test          # vitest
npm run typecheck
npm run build     # 产物在 dist/
```

加载扩展：Edge 打开 `edge://extensions` → 开发者模式 → 加载解压缩的扩展 → 选 `dist/`。

## 文档

见 `docs/README.md`。规则见 `AGENTS.md`。

## 说明

- `bookmark-checkup/` 是旧版构建产物，仅作行为参考，已 gitignore，不参与构建。
- 图标暂未生成，manifest 暂不写 `icons` 字段。
