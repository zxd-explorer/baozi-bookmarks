# 包子书签整理 隐私政策

最后更新：2026-12-24

包子书签整理（以下简称「本扩展」）是一款本地优先的浏览器书签整理工具。我们尽量少碰你的数据，本政策说明本扩展会处理哪些数据、如何保存以及你如何控制。

## 1. 我们收集什么
- **不收集**：本扩展没有账号系统、没有统计埋点、没有广告，不会把书签内容、浏览行为或个人信息上传到我们的服务器。
- **仅保存在本机浏览器**：书签索引、标签、备注、别名、规则、智能文件夹、操作记录、恢复点与设置保存在浏览器的本地存储（`chrome.storage.local`）。如果开启了「多设备同步」，标签/备注/规则/智能文件夹/设置会通过浏览器同步存储在你自己的浏览器账号下（不包含 AI 密钥）。

## 2. 权限与用途
- `bookmarks`：读取与整理浏览器书签。
- `storage`、`unlimitedStorage`：在本机保存上述整理数据与恢复点。
- `favicon`：在书签导航/列表中显示网站图标。
- `search`：书签导航搜索无结果时，使用浏览器默认搜索引擎搜索。
- `contextMenus`：在网页/链接右键菜单添加「在包子书签整理中查找当前页面 / 此链接」入口，点击后打开整理页面并按网址搜索。
- 可选 `webRequest`：仅在你开始「失效链接扫描」并授权后使用，旁路观察扫描目标网址的跳转事件以记录跳转链，不读取请求或响应体，不授权也能扫描。
- 可选 `history`：仅当你主动点击「读取访问记录」并授权后，读取书签对应网址的访问次数与最近访问时间，用于收藏习惯和「很久没打开的书签」统计；这些结果只保存在本机。
- 可选 `<all_urls>`：仅在你主动开始「失效链接扫描」或使用 AI 功能并授权后使用，用于向目标网址发起不携带登录凭据的检查请求，或连接你自己配置的 AI 服务商。

以上必需权限为 Chrome / Edge 构建；Firefox 构建不含 `favicon` 与 `search` 权限：站点图标使用字母头像显示，书签导航回车搜索改用你在设置中选择的搜索引擎（默认 Bing）。

## 3. 失效链接扫描
扫描请求不携带 Cookie/登录信息（请求凭证设为 omit），默认跳过内网地址与包含用户名密码的网址。扫描结果（状态、HTTP 状态码、跳转地址等）保存在本机。

## 4. AI 功能
AI 功能默认关闭，需要你自己填写服务商接口地址、密钥（BYOK）和模型名。只有你主动点击打标签、改标题、智能整理或一句话指令时，本扩展才会把所选书签的标题和网址发送到**你配置的 AI 服务商**。
- 默认开启「发送前去掉网址里的查询参数和登录信息」，减少隐私暴露。
- 内网地址不会发送给 AI。
- 你的 AI 密钥只保存在本机浏览器存储（开启同步时也不会同步密钥）。
- AI 服务商如何处理数据取决于你选择的服务商及其隐私政策。

## 5. 数据删除
卸载本扩展或清除浏览器扩展数据即可删除本机保存的所有数据。你可以在扩展内「设置 → 帮助与数据 → 清除操作记录」清理操作记录，或删除扩展自带的恢复点。

## 6. 联系方式
如有隐私相关问题，请联系：785454339@qq.com

本政策可能随功能更新而调整，更新后会随扩展版本一起发布。

---

## English (Privacy Policy)

Last updated: 2026-12-24 · Version 0.14.1

Baozi Bookmark Organizer (“the extension”) is a local-first bookmark organizer. This policy explains what data the extension processes, how it is stored, and how you control it.

### 1. What we collect
- **Not collected**: the extension has no account system, no analytics and no ads; bookmark contents, browsing behavior and personal information are never uploaded to our servers.
- **Stored only in your browser**: bookmark index, tags, notes, aliases, rules, smart folders, operation logs, restore points and settings are stored in `chrome.storage.local`. If multi-device sync is enabled, tags/notes/rules/smart folders/settings are synced through your own browser account (AI keys are excluded).

### 2. Permissions and purpose
- `bookmarks`: read and organize browser bookmarks.
- `storage`, `unlimitedStorage`: store the organizing data and restore points locally.
- `favicon`: show site icons in bookmark navigation/lists.
- `search`: when bookmark navigation search has no match, search with the default search engine.
- `contextMenus`: adds "Find current page / this link in Baozi Bookmark Organizer" entries to the page/link context menu; opens the organizer and searches by URL.
- optional `webRequest`: only after you start "Dead link scan" and grant it, passively observes redirect events of scan targets to record redirect chains, never reads request/response bodies, and scanning works without it.
- optional `history`: only after you click “Read visit history”, read visit counts and last visit time for bookmarks to compute bookmarking habits and long-unopened bookmarks; results stay local.
- optional `<all_urls>`: only after you start “Dead link scan” or use AI features, to send credential-free check requests or connect to the AI provider you configured.

The required permissions above apply to the Chrome / Edge builds. The Firefox build omits `favicon` and `search`: site icons are shown as letter avatars, and pressing Enter for web search uses the search engine selected in Settings (Bing by default).

### 3. Dead link scanning
Scan requests carry no cookies or login state (credentials omitted) and skip intranet addresses and URLs with username/password by default. Scan results are stored locally.

### 4. AI features
AI is off by default; you provide your own provider URL, API key (BYOK) and model name. Only when you actively click tagging, renaming, smart organize or natural-language commands will the titles and URLs of the selected bookmarks be sent to **the AI provider you configured**. Redacting query parameters and login info is on by default.
- Intranet addresses are never sent to AI.
- Your API key stays in local browser storage (not synced).
- How the provider handles data is governed by the provider's own privacy policy.

### 5. Data deletion
Uninstalling the extension or clearing extension data deletes all locally stored data. You can clear operation logs in Settings → Help & data → Clear operation logs, or delete restore points.

### 6. Contact
785454339@qq.com

---

## Español (Política de privacidad)

Última actualización: 2026-12-24 · Versión 0.14.1

Baozi Bookmark Organizer («la extensión») es un organizador de marcadores local. Esta política explica qué datos procesa la extensión, cómo se guardan y cómo los controlas.

### 1. Qué recopilamos
- **No recopilamos**: sin cuentas, sin analítica y sin anuncios; los marcadores, la navegación y los datos personales nunca se suben a nuestros servidores.
- **Solo en tu navegador**: el índice de marcadores, etiquetas, notas, alias, reglas, carpetas inteligentes, registros de operaciones, puntos de restauración y ajustes se guardan en `chrome.storage.local`. Si activas la sincronización multidispositivo, etiquetas/notas/reglas/carpetas inteligentes/ajustes se sincronizan con tu propia cuenta del navegador (sin las claves de IA).

### 2. Permisos y uso
- `bookmarks`: leer y organizar marcadores.
- `storage`, `unlimitedStorage`: guardar los datos de organización y puntos de restauración en local.
- `favicon`: mostrar iconos del sitio.
- `search`: usar el buscador predeterminado si la búsqueda de marcadores no tiene resultados.
- `contextMenus`: añade entradas «Buscar la página actual / este enlace en Baozi Bookmark Organizer» al menú contextual de página/enlace; abre el organizador y busca por URL.
- `webRequest` (opcional): solo al iniciar «Comprobación de enlaces» y concederlo, observa eventos de redirección de los objetivos para registrar cadenas, nunca lee cuerpos de petición/respuesta y el escaneo funciona sin él.
- `history` (opcional): solo tras pulsar «Leer historial de visitas», para hábitos y marcadores sin abrir; resultados solo en local.
- `<all_urls>` (opcional): solo al iniciar «Comprobación de enlaces» o usar funciones de IA, para comprobaciones sin credenciales o conectar con tu proveedor de IA.

Los permisos anteriores corresponden a las versiones de Chrome / Edge. La versión de Firefox no incluye `favicon` ni `search`: los iconos del sitio se muestran como avatares con letra y la búsqueda web con Enter usa el buscador elegido en Ajustes (Bing por defecto).

### 3. Comprobación de enlaces
Las peticiones no llevan cookies ni sesión (credenciales omitidas) y omiten por defecto direcciones internas y URL con usuario/contraseña. Los resultados se guardan en local.

### 4. Funciones de IA
La IA está desactivada por defecto; tú configuras URL de proveedor, clave (BYOK) y modelo. Solo al pulsar etiquetado, renombrado, organización inteligente o comandos en lenguaje natural se envían los títulos y URL de los marcadores seleccionados **al proveedor que configuraste**. La redacción de parámetros y credenciales está activada por defecto.
- Las direcciones internas nunca se envían a la IA.
- Tu clave permanece en el almacenamiento local (no se sincroniza).
- El proveedor trata los datos según su propia política de privacidad.

### 5. Eliminación de datos
Desinstalar la extensión o borrar sus datos elimina todo lo almacenado en local. Puedes limpiar los registros en Ajustes → Ayuda y datos → Borrar registros de operaciones, o eliminar los puntos de restauración.

### 6. Contacto
785454339@qq.com

---

## 日本語（プライバシーポリシー）

最終更新：2026-12-24 · バージョン 0.14.1

包子书签整理（以下「本拡張」）はローカル優先のブックマーク整理ツールです。本ポリシーは本拡張が扱うデータ、保存方法、ユーザーの制御方法を説明します。

### 1. 収集するもの
- **収集しません**：アカウントなし、解析なし、広告なし。ブックマークの内容、閲覧行動、個人情報を当社サーバーへアップロードすることはありません。
- **ブラウザー内のみに保存**：ブックマーク索引、タグ、メモ、別名、ルール、スマートフォルダー、操作履歴、復元ポイント、設定は `chrome.storage.local` に保存されます。複数端末同期を有効にすると、タグ/メモ/ルール/スマートフォルダー/設定はご自身のブラウザーアカウント経由で同期されます（AI キーは含みません）。

### 2. 権限と用途
- `bookmarks`：ブックマークの読み取りと整理。
- `storage`、`unlimitedStorage`：整理データと復元ポイントを端末内に保存。
- `favicon`：サイトアイコンの表示。
- `search`：ブックマーク検索で一致がないとき既定の検索エンジンを使用。
- `contextMenus`：ページ/リンクの右クリックメニューに「包子书签整理で現在のページ / このリンクを検索」を追加し、整理ページを開いて URL で検索します。
- `webRequest`（任意）：リンク切れスキャン開始時に許可した場合のみ、スキャン対象のリダイレクトイベントを旁路観測して連鎖を記録します。要求/応答本文は読まず、許可しなくてもスキャン可能です。
- `history`（任意）：「閲覧履歴を読み取る」を押した後のみ、習慣と長く開いていないブックマークの統計に使用。結果は端末内のみ。
- `<all_urls>`（任意）：リンク切れスキャン開始時または AI 機能使用時のみ、認証情報を含まない検査要求や設定済み AI プロバイダーへの接続に使用。

上記の必須権限は Chrome / Edge 版のものです。Firefox 版には `favicon` と `search` が含まれません：サイトアイコンは文字アバターで表示され、Enter でのウェブ検索は設定で選んだ検索エンジン（既定は Bing）を使用します。

### 3. リンク切れスキャン
スキャン要求に Cookie やログイン状態は含めず（認証情報を省略）、既定でイントラネットのアドレスとユーザー名/パスワード付き URL を除外します。結果は端末内に保存されます。

### 4. AI 機能
AI は既定で無効で、ご自身のプロバイダー URL、キー（BYOK）、モデル名が必要です。タグ付け、名前変更、スマート整理、自然言語コマンドを能動的に実行したときだけ、選択したブックマークのタイトルと URL を**設定済みプロバイダー**へ送信します。クエリパラメータとログイン情報の伏せ字化は既定で有効です。
- イントラネットのアドレスは AI に送信しません。
- キーは端末内に保存され（同期されません）。
- データの扱いはプロバイダーのプライバシーポリシーに従います。

### 5. データ削除
本拡張をアンインストールするか拡張データを消去すると、端末内のデータはすべて削除されます。設定 → ヘルプとデータ → 操作履歴を消去 から履歴を削除でき、復元ポイントも削除できます。

### 6. 連絡先
785454339@qq.com
