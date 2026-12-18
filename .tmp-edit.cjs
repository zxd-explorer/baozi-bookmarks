const fs = require('fs');
function edit(f, pairs) {
  let s = fs.readFileSync(f, 'utf8');
  for (const [a, b] of pairs) {
    if (!s.includes(a)) throw new Error('MISS ' + f + ' :: ' + a.slice(0, 70));
    s = s.split(a).join(b);
  }
  fs.writeFileSync(f, s);
}

edit('src/dashboard/pages/Folders.tsx', [
  ["  const pushToast = useUiStore((s) => s.pushToast);", "  const pushToast = useUiStore((s) => s.pushToast);\n  const undo = useAppStore((s) => s.undo);"],
  ["        const failedText = result.failed > 0 ? `，${result.failed} 个失败` : '';\n        pushToast(`已删除 ${result.deleted} 个空文件夹${failedText}`);", "        const failedText = result.failed > 0 ? `，${result.failed} 个失败` : '';\n        const lastRec = result.records[result.records.length - 1];\n        pushToast(`已删除 ${result.deleted} 个空文件夹${failedText}`, lastRec ? { label: '撤销', run: () => void undo(lastRec.id) } : undefined);"],
  ["                      合并到上级\n", "                      合并到「{index.foldersById.get(f.parentId)?.title ?? '上级'}」\n"],
  ["                <button type=\"button\" className=\"btn btn-sm btn-danger\" onClick={applyFlatten}>\n                  提到顶层\n                </button>", "                <button type=\"button\" className=\"btn btn-sm btn-danger\" title=\"执行前会确认，可撤销\" onClick={applyFlatten}>\n                  提到顶层\n                </button>"],
  ["          <Section title={`同义文件夹合并 ${mergeGroups.length} 组`}>", "          <Section title={`同类文件夹合并 ${mergeGroups.length} 组`}>"],
  ["              <EmptyState icon={Layers} title=\"没有同义文件夹\" />", "              <EmptyState icon={Layers} title=\"没有可合并的同类文件夹\" />"],
  ["                            {mv.bookmark.folderPath} → {target?.path ?? '顶层'}，标签 {mv.tag}", "                            {mv.bookmark.folderPath} → {target?.path ?? '顶层'}，将新增标签：{mv.tag}"],
]);

edit('src/dashboard/pages/TagsPage.tsx', [
  ["        <Section title={filterTag ? `标签「${filterTag}」下的书签 ${shown.length} 条` : `书签（显示前 ${shown.length} 条）`}>", "        <Section title={filterTag ? `标签「${filterTag}」下的书签 ${shown.length} 条` : `全部书签 (${shown.length})`}>"],
]);
edit('src/dashboard/pages/OrganizePage.tsx', [
  ["            <span className=\"text-xs text-[var(--text-3)]\">范围内 {scopeBookmarks.length} 条（内网地址不发送）</span>", "            <span className=\"text-xs text-[var(--text-3)]\">将处理 {scopeBookmarks.length} 条（内网地址不会上传）</span>"],
]);
edit('src/dashboard/components/AiNotice.tsx', [
  ["        还没配置 AI 助手，AI 功能暂不可用，其他功能不受影响", "        未配置 AI 助手；不影响本地整理"],
  ["      <button type=\"button\" className=\"btn btn-sm\" onClick={() => setRoute('settings')}>\n        去设置\n      </button>", "      <button type=\"button\" className=\"btn btn-sm\" onClick={() => setRoute('ai')}>\n        去配置 →\n      </button>"],
]);
edit('src/dashboard/pages/BookmarksPage.tsx', [
  ["    if (dupKeys.has(b.urlKey)) return { text: '重复', tone: 'accent' };", "    if (dupKeys.has(b.urlKey)) return { text: '重复', tone: 'purple' };"],
  ["  const statusLabelOf = (b: FlatBookmark): { text: string; tone: 'ok' | 'danger' | 'accent' | 'muted' } => {", "  const statusLabelOf = (b: FlatBookmark): { text: string; tone: 'ok' | 'danger' | 'accent' | 'muted' | 'purple' } => {"],
  ["                                  <span className={`badge ${st.tone === 'ok' ? 'badge-ok' : st.tone === 'accent' ? 'badge-accent' : ''}`}>\n                                    {st.text}\n                                  </span>", "                                  <span className={`badge ${st.tone === 'ok' ? 'badge-ok' : st.tone === 'accent' ? 'badge-accent' : st.tone === 'purple' ? 'badge-purple' : st.tone === 'danger' ? 'badge-danger' : ''}`}>\n                                    {st.text}\n                                  </span>"],
  ["              <div className=\"card card-sub\">\n                <div className=\"card-body flex flex-wrap items-center gap-2\">\n                  <span className=\"text-sm font-medium\">已选 {selected.size} 条</span>", "              <div className=\"card card-sub sticky bottom-4 z-20\">\n                <div className=\"card-body flex flex-wrap items-center gap-2\">\n                  <span className=\"text-sm font-medium\">已选 {selected.size} 条</span>"],
]);
edit('src/dashboard/pages/Distribution.tsx', [
  ["                    <div className=\"h-3 overflow-hidden rounded-full\" style={{ background: 'var(--sub)' }}>\n                      <div className=\"h-full rounded-full\" style={{ width: `${(count / max) * 100}%`, background: 'var(--accent)' }} />\n                    </div>", "                    <div className=\"h-2.5 overflow-hidden rounded-full\" style={{ background: 'var(--sub)' }}>\n                      <div className=\"h-full rounded-full\" style={{ width: `${(count / max) * 100}%`, background: 'var(--accent)' }} />\n                    </div>"],
]);
console.log('ok');
