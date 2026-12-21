# Handoff

> 本项目只保留这一个 handoff 文件。已完成变更归档在 `../CHANGELOG.md`；这里只记当前状态、未完成事项、坑和最近 10 条记录。

## 当前状态（2026-12-18）
- 版本 `0.3.0`，发布候选 `v0.3.0-rc1`；`dist/` 可加载到 Edge 开发者模式测试
- `npm test` 82 项、`npm run typecheck`、`npm run build` 通过；包体约 89KB gzip
- 真实扩展无头冒烟已通过；性能基准见 `perf-baseline.md`（10k 书签切页 66–173ms，堆 6–7MB）
- 详细发布清单见 `release-checklist.md`；商店素材见 `store/`

## 未完成（集中）
- **真机手工验收**（用户进行）：扫描权限弹窗与结果、AI 测试连接（可选 Key）、导入 HTML、拖拽移动、撤销/恢复；清单在 `release-checklist.md`
- **正式发版**：验收后确认版本号与 tag（当前 `v0.3.0-rc1`），提交商店审核；隐私政策 `store/privacy-policy.html` 需托管为可访问 URL（如 GitHub Pages）
- **商店素材**：截图/宣传图需按最终 UI 重拍（现 `store/screenshots`、`store/promo-*` 是文字框 logo 前的版本）
- **低优先级 backlog**：
  - 侧栏徽标加 `title` / `aria-label` 说明
  - 标签重命名改用站内弹窗（目前原生 `prompt`）
  - >20k 书签增量索引、拼音首字母匹配（代码中已有 shortcut 标注）
  - Firefox 构建（先不做，只专注 Edge）
  - optional `webRequest` 捕获真实重定向链

## 已知坑 / 约束
- 根节点 id 不硬编码；meta 按 `urlKey` 存，不按 bookmarkId
- 破坏性操作：确认框 + 自动恢复点 + `ops`（可撤销）+ `audit`（内部记录，不在 UI 展示）
- `src/dev/mockChrome.ts` 仅 DEV 生效；生产空状态不出现「加载示例数据」
- 禁用旧版文案「体检 / 健康度 / 一键更新」；文案避免「不上送 / 完全离线」这类拗口说法
- Edge headless 测试先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`；不要点文件选择框；确认框拦截取消
- 页面统一 `max-width: 1120px` 居中 + `main { scrollbar-gutter: stable }`；标签页结果最多渲染 100 条；toast 最多 5 条并去重
- `npm run bench` 跑核心性能基准；`npm run icons` 重新生成橙底框「包子」PNG 图标

## 最近 10 条记录
1. **AI 入口修复**：OpenCode Go 请求已带 `x-opencode-session`（curl 验证无头报 `400 MissingSessionID`、带头过网关进鉴权；真机若仍报错需在扩展页重新加载 `dist` 并确认服务商预设/密钥有效）；`callChat` 加 120s 超时与中文 HTTP 错误映射；AI 配置判空统一 `isAiConfigured`；智能整理接入 `ensureAiReady` 并遵守 `ai.privacy`；AI 页测试连接前先校验必填项并修正隐私示例；预设默认模型按各家官方文档更新（DeepSeek `deepseek-flash`、Kimi `kimi-k3.1-pro`、智谱 `glm-4.7-flash`、MiniMax `MiniMax-M3`、阶跃 `step-5`）；智能整理页新增「AI 对话过程」展示每轮提示词与返回
2. **顶部栏与全局交互**：顶栏加整理度徽标 + 开始/暂停/继续扫描按钮；时间线/标签/文件夹/智能文件夹/规则预览/重复/网址优化标题可直接点击打开；toast 最多 5 条且同文案去重；AI 预设新增 OpenCode Go（补齐 `x-opencode-session` 请求头）；handoff 收敛为唯一文件并只留 10 条记录；新手引导重做为宽弹窗双栏（左插画/右要点与步骤点，移动端堆叠）
   - 后续：删除预设分类与 AI 分类字段；标签卡片悬停/聚焦不再重叠计数；标签加号卡片新建标签、互拖合并（弹框可改合并名）并支持拖动时滚动态吸顶放大到 1.04；标签↔书签互拖打标签；全部书签支持新建书签并可撤销；规则拖动排序；书签导航支持书签拖到文件夹；100 分解锁「完美出笼」徽章；版本号连点 3 次弹出「你最早留下的书签」考古卡片
3. **真机反馈第二/三/四批**：链接检查页左侧竖向跳转导航、按网站折叠+全选、每条显示网址、已标记能用可取消；时间线单方块多阈值与单条删除；重复书签优化建议胶囊；全部书签双框等高、移除打开按钮；全站名称+网址；去掉页面多余说明（仅保留智能文件夹简介）
4. **真机反馈第一批**：扫描中实时统计；删「只看原因」下拉；待确认标题直接打开；重复书签一键清理；弹窗文字不可选；一句话整理与设置页留白；主题切换渐变；AI 文案清理
5. **性能基准与优化**：新增 `npm run bench`；10k 真实扩展 UI 基准；标签筛选最多 100 条；侧栏统计 useMemo
6. **代码审查修复**：标签删除/改名/合并可撤销；恢复点 id 防冲突；未扫描计数一致（含单测）；安全清理跳过 ignored；undo 写同步
7. **禁止复制与纯文字 logo**：全局文字不可选/复制（输入框除外，含弹窗）；左上角改为带边框的「包子」文字框
8. **商店材料**：上架文案、隐私政策（md/html）、6 张截图、大小宣传图
9. **真实扩展冒烟 + 发布清理**：真实 `dist` 加载验证；示例数据仅 DEV；禁用词清理；确认框列对象；dev 脚本修 NODE_ENV；发布清单
10. **全站排版**：双栏等宽底对齐（AI/设置/文件夹等）；AI 表单、分布仪表盘、指南、恢复撤销、时间线、智能整理等改多列布局
