# 商店上架文案

## 基本信息
- 名称：包子书签整理
- 版本：0.14.1
- 分类：生产工具 / 实用工具
- 语言：简体中文 / English / Español / 日本語
- 联系邮箱：785454339@qq.com
- 商店链接：Chrome Web Store / Microsoft Edge 加载项 / Firefox Add-ons (AMO)

## 一句话简介（≤132 字符）
本地优先的书签整理工具：检查失效链接、清理重复、整理文件夹与标签，数据只存在本机。

## 详细说明
书签越存越多，却越来越找不到？包子书签整理把散落的书签归置整齐，所有整理都在本机完成。

主要功能：
- 失效链接扫描：检查打不开的网址、已搬家的网址和需要你确认的链接，支持暂停/续扫、批量删除或更新；授权后可记录真实跳转链
- 重复书签清理：同一个网址只留一条，按访问次数/最早/最新给出保留建议和理由
- 文件夹整理：删除空文件夹、合并单条书签文件夹、合并同类文件夹、把层级太深的书签移到最外层并记成标签
- 标签与备注：手动或使用 AI 打标签、合并/重命名标签、添加别名和备注；搜索支持拼音首字母
- 网址优化：去掉 utm_source、fbclid 等跟踪参数，网页内容不变
- 规则与智能文件夹：按域名/关键词/网址规则自动整理，保存常用搜索条件
- 分布与时间线：按网站/目录/标签查看分布，回顾收藏时间线、收藏习惯和很久没打开的书签
- 导入导出：导入浏览器书签备份、导出整理后的备份/整理记录/报告，以及给 AI 用的上下文包（Markdown/JSON），整理前后有差异预览
- 离线分享码：把书签压成一串文本（`BZ1-...`）发给别人，对方粘贴即可预览并导入；自动跳过内网地址、带登录凭据与已忽略书签，并去掉跟踪参数，纯本地不上传
- 恢复与撤销：批量操作可撤销，重要操作前自动留恢复点
- 外观与语言：浅色 / 深色 / 跟随系统；界面支持中文、English、Español、日本語；移动端响应式适配

隐私与数据：
- 所有书签与整理数据只存在你的浏览器本机（主动开启「多设备同步」时，标签/备注/规则/智能文件夹/设置会通过浏览器账号同步，不经过开发者服务器）
- 不收集或上传浏览记录、不上传数据、没有统计和广告（访问记录仅在获得可选 history 权限后于本机读取）
- 只有你主动使用 AI 功能时，才会把所选书签的标题和脱敏网址发送到你自己配置的 AI 服务商
- 失效链接扫描默认跳过内网地址与带账号密码的网址，扫描请求不带登录状态

## 权限说明（商店审核用）
| 权限 | 用途 |
|---|---|
| bookmarks | 读取、整理、移动、删除浏览器书签 |
| storage / unlimitedStorage | 在本机保存标签、备注、规则、智能文件夹、操作记录和恢复点 |
| favicon | 在书签导航中显示网站图标 |
| search | 书签导航搜索无匹配时，回车用默认搜索引擎搜索 |
| contextMenus | 在网页/链接右键菜单添加「在包子书签整理中查找当前页面 / 此链接」入口，点击后打开整理页面并按网址搜索，不读取其他数据 |
| 可选 history | 只有点击「读取访问记录」后才申请，用于统计访问次数、收藏习惯和很久没打开的书签 |
| 可选 <all_urls> | 只有开始失效链接扫描或连接 AI 接口时才申请；扫描用于发起不带登录凭据的匿名 GET 请求 |
| 可选 webRequest | 只有开始失效链接扫描时才申请；仅旁路观察扫描目标的重定向事件以记录跳转链，不读取请求/响应体，不授权也能扫描 |

> Firefox 构建不含 `favicon` 与 `search`：站点图标使用字母头像显示；书签导航回车搜索使用设置中的搜索引擎（默认 Bing）。

## 截图与宣传图
- `docs/store/screenshots/01-overview.png`（总览）
- `docs/store/screenshots/02-scan.png`（失效链接）
- `docs/store/screenshots/03-bookmarks.png`（全部书签）
- `docs/store/screenshots/04-tags.png`（标签）
- `docs/store/screenshots/05-folders.png`（文件夹）
- `docs/store/promo-small-440x280.png`（小宣传图）
- `docs/store/promo-marquee-1400x560.png`（大宣传图）
- 扩展图标：`public/icons/icon-128.png`（16/32/48/128 全套）

---

## English

### Basic info
- Name: 包子书签整理 (Baozi Bookmark Organizer)
- Version: 0.14.1
- Category: Productivity / Utilities
- Languages: 简体中文 / English / Español / 日本語
- Contact: 785454339@qq.com
- Store links: Chrome Web Store / Microsoft Edge Add-ons / Firefox Add-ons (AMO)

### Short description (≤132 chars)
Local-first bookmark organizer: check dead links, clean duplicates, organize folders and tags. Data stays on your device.

### Detailed description
Too many bookmarks, yet you can never find the one you need? Baozi Bookmark Organizer tidies up your scattered bookmarks, and everything runs locally on your device.

Main features:
- Dead link scan: check unreachable URLs, moved pages and links that need your confirmation; pause/resume scanning, bulk delete or update; with permission it can record real redirect chains
- Duplicate cleanup: keep one bookmark per URL, with keep suggestions and reasons based on visit count / oldest / newest
- Folder cleanup: remove empty folders, merge single-bookmark folders, merge similar folders, move deeply nested bookmarks up and record them as tags
- Tags & notes: tag manually or with AI, merge/rename tags, add aliases and notes; search supports pinyin initials
- URL cleanup: strip utm_source, fbclid and other tracking parameters without changing the page
- Rules & smart folders: auto-organize by domain/keyword/URL rules, save frequent searches
- Distribution & timeline: view distribution by site/folder/tag, revisit your bookmarking timeline, habits and bookmarks you haven't opened for a long time
- Import / export: import browser bookmark backups, export cleaned backups / change logs / reports, and AI context packs (Markdown/JSON), with a diff preview before and after organizing
- Offline share code: compress bookmarks into one string (`BZ1-...`) to send to others; they paste it to preview and import. Intranet addresses, links with credentials and ignored bookmarks are skipped automatically, tracking parameters are stripped, and nothing is uploaded
- Restore & undo: bulk operations can be undone; restore points are created automatically before important operations
- Appearance & language: light / dark / follow system; UI in 简体中文, English, Español, 日本語; responsive on mobile

Privacy & data:
- All bookmarks and organizing data stay in your browser on your device (if you enable Multi-device sync, tags/notes/rules/smart folders/settings sync via your browser account, not through a developer server)
- No browsing history collected or uploaded, no data uploaded, no analytics or ads (visit history is read locally only after you grant the optional history permission)
- Only when you actively use an AI feature will the titles and redacted URLs of the selected bookmarks be sent to the AI provider you configured yourself
- Dead link scanning skips intranet addresses and URLs with credentials by default, and scan requests carry no login state

### Permission justification (for store review)
| Permission | Purpose |
|---|---|
| bookmarks | Read, organize, move and delete browser bookmarks |
| storage / unlimitedStorage | Save tags, notes, rules, smart folders, operation logs and restore points locally |
| favicon | Show site icons in bookmark navigation |
| search | When bookmark navigation search has no match, press Enter to search with the default search engine |
| contextMenus | Adds "Find current page / this link in Baozi Bookmark Organizer" entries to the page/link context menu; opens the organizer and searches by URL, reading no other data |
| optional history | Requested only after you click “Read visit history”; used for visit counts, bookmarking habits and long-unopened bookmarks |
| optional <all_urls> | Requested only when you start a dead link scan or connect an AI endpoint; scans send anonymous GET requests without credentials |
| optional webRequest | Requested only when you start a dead link scan; only observes redirect events of scan targets to record redirect chains, never reads request/response bodies, and scanning works without it |

> The Firefox build omits `favicon` and `search`: site icons are shown as letter avatars; pressing Enter for web search uses the search engine selected in Settings (Bing by default).

---

## Español

### Información básica
- Nombre: 包子书签整理 (Baozi Bookmark Organizer)
- Versión: 0.14.1
- Categoría: Productividad / Utilidades
- Idiomas: 简体中文 / English / Español / 日本語
- Contacto: 785454339@qq.com
- Tiendas: Chrome Web Store / Microsoft Edge Add-ons / Firefox Add-ons (AMO)

### Descripción breve (≤132 caracteres)
Organizador de marcadores local: revisa enlaces caídos, limpia duplicados y ordena carpetas y etiquetas sin subir datos.

### Descripción detallada
¿Demasiados marcadores y nunca encuentras el que buscas? Baozi Bookmark Organizer ordena tus marcadores dispersos y todo el proceso ocurre en tu dispositivo.

Funciones principales:
- Comprobación de enlaces caídos: detecta URL inaccesibles, páginas movidas y enlaces que necesitan tu confirmación; pausa/reanuda el escaneo, borra o actualiza en lote; con permiso puede registrar cadenas de redirección reales
- Limpieza de duplicados: conserva un marcador por URL, con sugerencias y motivos según visitas / más antiguo / más reciente
- Limpieza de carpetas: elimina carpetas vacías, fusiona carpetas con un solo marcador y carpetas similares, sube marcadores muy anidados y los registra como etiquetas
- Etiquetas y notas: etiqueta a mano o con IA, fusiona/renombra etiquetas, añade alias y notas; la búsqueda admite iniciales de pinyin
- Limpieza de URL: elimina utm_source, fbclid y otros parámetros de seguimiento sin cambiar la página
- Reglas y carpetas inteligentes: organiza automáticamente por dominio/palabra clave/URL y guarda búsquedas frecuentes
- Distribución y cronología: consulta la distribución por sitio/carpeta/etiqueta y revisa tu cronología, hábitos y marcadores que llevas mucho tiempo sin abrir
- Importar / exportar: importa copias de marcadores del navegador, exporta copias ordenadas / registros de cambios / informes y paquetes de contexto para IA (Markdown/JSON), con vista previa de diferencias
- Código de compartir sin conexión: comprime marcadores en un texto (`BZ1-...`) para enviarlo; quien lo recibe lo pega para previsualizar e importar. Se omiten direcciones internas, enlaces con credenciales y marcadores ignorados, se quitan parámetros de seguimiento y no se sube nada
- Restaurar y deshacer: las operaciones en lote se pueden deshacer; antes de operaciones importantes se crea un punto de restauración automáticamente
- Aspecto e idioma: claro / oscuro / seguir sistema; interfaz en 简体中文, English, Español, 日本語; adaptación responsive

Privacidad y datos:
- Todos los marcadores y datos de organización permanecen en tu navegador (si activas la sincronización multidispositivo, etiquetas/notas/reglas/carpetas/settings se sincronizan mediante tu cuenta del navegador, no por un servidor del desarrollador)
- No se recopila ni sube historial de navegación, no se suben datos, sin analítica ni anuncios (el historial de visitas solo se lee en local tras conceder el permiso opcional history)
- Solo cuando usas activamente una función de IA se envían los títulos y URL redactadas de los marcadores seleccionados al proveedor de IA que tú configures
- La comprobación de enlaces omite por defecto direcciones internas y URL con credenciales, y las peticiones de escaneo no llevan sesión

### Justificación de permisos (para revisión de la tienda)
| Permiso | Uso |
|---|---|
| bookmarks | Leer, organizar, mover y borrar marcadores del navegador |
| storage / unlimitedStorage | Guardar etiquetas, notas, reglas, carpetas inteligentes, registros de operaciones y puntos de restauración en local |
| favicon | Mostrar iconos del sitio en la navegación de marcadores |
| search | Si la búsqueda de marcadores no tiene resultados, pulsar Enter para buscar con el buscador predeterminado |
| contextMenus | Añade entradas «Buscar la página actual / este enlace en Baozi Bookmark Organizer» al menú contextual de página/enlace; abre el organizador y busca por URL, sin leer otros datos |
| history (opcional) | Se solicita solo tras pulsar «Leer historial de visitas»; se usa para visitas, hábitos y marcadores sin abrir |
| <all_urls> (opcional) | Se solicita solo al iniciar un escaneo de enlaces o conectar un servicio de IA; los escaneos envían GET anónimos sin credenciales |
| webRequest (opcional) | Se solicita solo al iniciar un escaneo de enlaces; solo observa eventos de redirección de los objetivos para registrar cadenas, nunca lee cuerpos de petición/respuesta, y el escaneo funciona sin él |

> La versión de Firefox no incluye `favicon` ni `search`: los iconos se muestran como avatares con letra; la búsqueda web con Enter usa el buscador elegido en Ajustes (Bing por defecto).

---

## 日本語

### 基本情報
- 名称：包子书签整理（Baozi Bookmark Organizer）
- バージョン：0.14.1
- カテゴリ：生産性 / ユーティリティ
- 言語：简体中文 / English / Español / 日本語
- 連絡先：785454339@qq.com
- ストア：Chrome Web Store / Microsoft Edge アドオン / Firefox アドオン (AMO)

### 短い説明（≤132 文字）
ローカル優先のブックマーク整理ツール。リンク切れ確認、重複整理、フォルダーとタグの整理を、データを端末内に置いたまま行えます。

### 詳細説明
ブックマークは増えるのに、探したいものが見つからない。包子书签整理は散らばったブックマークを整え、すべての処理を端末内で行います。

主な機能：
- リンク切れスキャン：開けない URL、移転したページ、確認が必要なリンクを検査。一時停止/再開、一括削除や更新に対応し、許可すると実際のリダイレクト連鎖も記録
- 重複整理：同じ URL は 1 件だけ残し、訪問回数/最古/最新に基づく保持提案と理由を表示
- フォルダー整理：空フォルダーの削除、1 件だけのフォルダーや類似フォルダーの統合、深い階層のブックマークを上の階層へ移動してタグに記録
- タグとメモ：手動または AI でタグ付け、タグの統合/名前変更、別名とメモの追加。検索はピンイン頭文字に対応
- URL 最適化：utm_source、fbclid などのトラッキングパラメータをページ内容を変えずに削除
- ルールとスマートフォルダー：ドメイン/キーワード/URL ルールで自動整理、よく使う検索条件を保存
- 分布とタイムライン：サイト/フォルダー/タグ別の分布、保存のタイムライン、習慣、長く開いていないブックマークを確認
- インポート/エクスポート：ブラウザーのブックマークバックアップを取り込み、整理後のバックアップ/変更履歴/レポート、AI 用コンテキストパック（Markdown/JSON）を書き出し、整理前後の差分をプレビュー
- オフライン共有コード：ブックマークを 1 つのテキスト（`BZ1-...`）に圧縮して送信し、受け取った側が貼り付けてプレビュー・インポート。イントラネットのアドレス、認証情報付きリンク、無視したブックマークは自動で除外し、トラッキングパラメータも削除、アップロードは一切なし
- 復元と取り消し：一括操作は取り消し可能。重要な操作の前に復元ポイントを自動作成
- 外観と言語：ライト / ダーク / システムに従う。UI は 简体中文, English, Español, 日本語。モバイルにも対応

プライバシーとデータ：
- ブックマークと整理データはすべてお使いのブラウザー内に保存（「複数端末同期」を有効にした場合、タグ/メモ/ルール/スマートフォルダー/設定はブラウザーアカウント経由で同期され、開発者のサーバーは経由しません）
- 閲覧履歴の収集・アップロードなし、データ送信なし、解析や広告なし（閲覧履歴はオプションの history 権限を許可した後に端末内でのみ読み取り）
- AI 機能を能動的に使ったときだけ、選択したブックマークのタイトルと伏せた URL を、ご自身が設定した AI サービスへ送信
- リンク切れスキャンは既定でイントラネットのアドレスと認証情報付き URL を除外し、スキャン要求にログイン状態を含めません

### 権限の説明（ストア審査用）
| 権限 | 用途 |
|---|---|
| bookmarks | ブラウザーのブックマークを読み取り、整理、移動、削除 |
| storage / unlimitedStorage | タグ、メモ、ルール、スマートフォルダー、操作履歴、復元ポイントを端末内に保存 |
| favicon | ブックマークナビゲーションにサイトアイコンを表示 |
| search | ブックマーク検索で一致がないとき、Enter で既定の検索エンジンを使って検索 |
| contextMenus | ページ/リンクの右クリックメニューに「包子书签整理で現在のページ / このリンクを検索」を追加し、整理ページを開いて URL で検索します（他のデータは読み取りません） |
| history（任意） | 「閲覧履歴を読み取る」を押した後にのみ要求。訪問回数、保存習慣、長く開いていないブックマークの統計に使用 |
| <all_urls>（任意） | リンク切れスキャンを開始するか AI に接続するときだけ要求。スキャンは認証情報を含まない匿名 GET を送信 |
| webRequest（任意） | リンク切れスキャン開始時のみ要求。スキャン対象のリダイレクトイベントのみを観測して連鎖を記録し、要求/応答本文は読まず、許可しなくてもスキャン可能 |

> Firefox 版には `favicon` と `search` が含まれません：サイトアイコンは文字アバターで表示され、Enter でのウェブ検索は設定で選んだ検索エンジン（既定は Bing）を使用します。

---

## Firefox (AMO) 提交要点

- 上传包：`npm run package:firefox` 生成 `release/baozi-bookmarks-0.14.1-firefox.zip`（`dist-firefox/` 产物；`background.scripts: ["background.js"] + type: "module"`，非 Chrome service_worker）与源码包 `release/baozi-bookmarks-0.14.1-source.zip`（`git archive HEAD`，AMO 对压缩产物要求源码时上传；构建命令 `npm ci && npm run build:firefox`，Node 22.12+）。
- Add-on ID：`baozi-bookmarks@zxd-explorer.github.io`；最低版本 Firefox 142（`data_collection_permissions` 自 Firefox 142 起支持，`web-ext lint` 已验证保持 142 无该警告）。
- Data collection consent：manifest 已声明 `required: ["none"]`、`optional: ["bookmarksInfo"]`（只有用户主动配置 AI 并触发时才把所选书签标题/地址发给用户自己的服务商；书签/设置/历史结果仅存本机）。
- 权限说明：Firefox 构建不含 Chrome 专用的 `favicon` 与 `search`；站点图标使用字母头像（不直连站点，保持本地优先）；回车搜网页在 Firefox 无 `chrome.search` 时使用设置中选择的搜索引擎（默认 Bing）；其余 `bookmarks/storage/unlimitedStorage/contextMenus` + 可选 `history/webRequest/<all_urls>` 与列表一致。
- 隐私政策 URL：https://zxd-explorer.github.io/baozi-privacy/（已补充 Firefox 权限差异说明）
- 商店截图/宣传图：与 Chrome/Edge 共用 `docs/store/screenshots/` 与 `docs/store/promo-*.png`。
- 提交前检查：`npm test`（含 Firefox 产物校验）、`npm run lint:firefox`（0 errors / 1 依赖 warning）；本机若无 Firefox，需在 Firefox 142+ 真机加载 `about:debugging#/runtime/this-firefox` → 临时载入 `dist-firefox/manifest.json` 或安装包验证后再提交 AMO。
