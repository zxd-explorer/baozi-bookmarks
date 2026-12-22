# Partner Center 填写文案（直接复制）

> 上传包：`dist/ 打包 zip`
> 隐私政策：已托管为公开 URL（https://zxd-explorer.github.io/baozi-privacy/），下方 Privacy Policy URL 已填好。

## Extension overview / Packages
- 上传文件：`dist/ 打包 zip`
- 版本：0.11.1
- 名称：包子书签整理

## Availability
- Visibility：Public（正式上架）；仅内测可先选 Hidden
- Markets：All markets（或只选需要的市场）

## Properties
- Category：Productivity（生产工具 / 实用工具）
- Website：可留空
- Support contact detail：`785454339@qq.com`
- Mature content：不勾选

## Privacy
- Single Purpose Description：
```
包子书签整理是一款本地优先的浏览器书签整理工具，帮助用户在本机检查失效链接、清理重复书签、整理文件夹与标签、优化跟踪参数网址，并提供导入导出、操作撤销与恢复点。
```
- Single Purpose Description（EN）：
```
Baozi Bookmark Organizer is a local-first browser bookmark organizer that helps users check dead links, clean duplicate bookmarks, organize folders and tags, clean tracking parameters from URLs, and provides import/export, undoable operations and restore points — all on the user's own device.
```
- Permission justification：
```
bookmarks：读取、创建、移动、修改和删除浏览器书签，用于书签整理、去重、导入导出、恢复点与撤销。
storage：在本机保存设置、标签、备注、规则、智能文件夹、操作记录和恢复点。
unlimitedStorage：书签元数据与恢复点快照可能超过普通存储配额，需要更大的本地存储空间。
favicon：在书签列表与书签导航中显示网站图标。
search：书签导航没有匹配结果时，按回车使用浏览器默认搜索引擎搜索。
contextMenus：在网页/链接右键菜单添加「在包子书签整理中查找当前页面 / 此链接」入口，点击后打开整理页面并按网址搜索，不读取其他数据。
history（可选）：仅当用户主动点击「读取访问记录」并授权后，读取书签对应网址的访问次数与最近访问时间，用于收藏习惯和很久没打开的书签统计；结果只保存在本机。
<all_urls>（可选主机权限）：仅当用户开始失效链接扫描或使用 AI 功能时按需申请；扫描用于向目标网址发起不携带登录凭据的 GET 请求，AI 用于连接用户自己配置的 OpenAI 兼容服务商。
webRequest（可选权限）：仅在用户开始失效链接扫描时申请；只旁路观察扫描目标的跳转事件以记录真实跳转链，不读取请求/响应体，拒绝也能正常扫描。
```
- Permission justification（EN）：
```
bookmarks: read, create, move, modify and delete browser bookmarks for organizing, deduplication, import/export, restore points and undo.
storage: save settings, tags, notes, rules, smart folders, operation logs and restore points locally.
unlimitedStorage: bookmark metadata and restore point snapshots may exceed the default storage quota.
favicon: show site icons in bookmark lists and bookmark navigation.
search: when bookmark navigation search has no match, press Enter to search with the default search engine.
contextMenus: adds "Find current page / this link in Baozi Bookmark Organizer" entries to the page/link context menu; opens the organizer and searches by URL, reading no other data.
history (optional): requested only after the user clicks "Read visit history"; reads visit counts and last visit time for bookmarks to compute bookmarking habits and long-unopened bookmarks; results stay on device.
<all_urls> (optional host permission): requested only when the user starts a dead link scan or uses AI features; scans send credential-free GET requests to target URLs, AI connects to the user's own OpenAI-compatible provider.
webRequest (optional): requested only when the user starts a dead link scan; passively observes redirect events of scan targets to record real redirect chains, never reads request/response bodies, and scanning works without it.
```
- Are you using remote code?：`No, I am not using remote code`
- Data usage：本扩展没有开发者服务器，不向开发者上传数据；书签/设置/历史记录结果仅存本机。如后台要求勾选访问的数据类型，按实际勾选 Bookmarks 与 Web history（可选权限，仅本机读取），并说明 AI 仅在用户主动配置并触发时把所选书签标题和脱敏网址发送到用户自己的服务商。不勾选出售、共享或用于广告。
- Privacy Policy URL：https://zxd-explorer.github.io/baozi-privacy/

## Store listings（语言：中文 zh-CN；English / Español / 日本語 见 `docs/store/listing.md` 对应语言节）
- Extension name：包子书签整理（来自 manifest，只读）
- Short description：把散落的书签归置整齐：本地整理、检查失效、清理重复。（来自 manifest，只读）
- Description（可复制 `docs/store/listing.md` 的详细说明，不少于 250 字）：
```
书签越存越多，却越来越找不到？包子书签整理把散落的书签归置整齐，所有整理都在本机完成。

主要功能：
- 失效链接扫描：检查打不开的网址、已搬家的网址和需要你确认的链接，支持暂停/续扫、批量删除或更新
- 重复书签清理：同一个网址只留一条，按访问次数/最早/最新给出保留建议和理由
- 文件夹整理：删除空文件夹、合并单条书签文件夹、合并同类文件夹、把层级太深的书签移到最外层并记成标签
- 标签与备注：手动或使用 AI 打标签、合并/重命名标签、添加别名和备注
- 网址优化：去掉 utm_source、fbclid 等跟踪参数，网页内容不变
- 规则与智能文件夹：按域名/关键词/网址规则自动整理，保存常用搜索条件
- 分布与时间线：按网站/目录/标签查看分布，回顾收藏时间线、收藏习惯和很久没打开的书签
- 导入导出：导入浏览器书签备份、导出整理后的备份/整理记录/报告，以及给 AI 用的上下文包（Markdown/JSON），整理前后有差异预览
- 离线分享码：把书签压成一串文本（`BZ1-...`）发给别人，对方粘贴即可预览并导入；自动跳过内网地址、带登录凭据与已忽略书签，纯本地不上传
- 恢复与撤销：批量操作可撤销，重要操作前自动留恢复点
- 外观与语言：浅色 / 深色 / 跟随系统；界面支持中文、English、Español、日本語

隐私与数据：
- 所有书签与整理数据只存在你的浏览器本机
- 不收集或上传浏览记录、不上传数据、没有统计和广告（访问记录仅在获得可选 history 权限后于本机读取）
- 只有你主动使用 AI 功能时，才会把所选书签的标题和脱敏网址发送到你自己配置的 AI 服务商
- 失效链接扫描默认跳过内网地址与带账号密码的网址，扫描请求不带登录状态
```
- Extension logo：`docs/store/logo-300.png`
- Small promotional tile：`docs/store/promo-small-440x280.png`
- Large promotional tile：`docs/store/promo-marquee-1400x560.png`
- Screenshots（最多 6 张，1280×800）：`docs/store/screenshots/01-overview.png` ～ `06-guide.png`
- Search terms：`书签, 书签整理, 去重, 失效链接, 标签, bookmark organizer`
- YouTube video URL：留空

## Notes for certification（提交时填写）
```
无需登录账号，也无需配置 AI 即可测试核心功能。

测试步骤：
1. 安装扩展后点击工具栏图标打开书签整理页面。
2. 总览、全部书签、书签导航、重复书签、文件夹、标签、网址优化、分布、时间线、规则、智能文件夹、导入导出、恢复与撤销、设置、使用指南均可直接查看。
3. 点击「链接检查」→「开始扫描」，按浏览器提示允许可选的主机权限后即可看到检查进度与结果。
4. AI 功能为可选项：需要用户在「AI 助手」页自行填写 OpenAI 兼容服务商的接口地址、模型名和密钥；不配置不影响其他功能，也不影响本次审核。
5. 可在「导入导出」页导入任意 Netscape 格式书签 HTML 测试导入与差异预览。
6. 破坏性操作都有确认框，并可在「恢复与撤销」页撤销或从恢复点恢复。
```
