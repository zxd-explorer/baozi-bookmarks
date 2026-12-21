import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, GripVertical, Pencil, Sparkles, Trash2, Upload } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { planAllRules, planRule } from '../../core/rules';
import { buildNlCommandPrompt, callChat, parseNlCommand, type NlCommand } from '../../core/ai/providers';
import { findOrCreateFolderPath, firstRootFolderId } from '../lib/chrome-bookmarks';
import { moveBookmarksWithRecord, tagBookmarksWithRecord, deleteBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { ensureAiReady, isAiReady } from '../lib/permissions';
import { filterBookmarks, parseQuery } from '../../core/search';
import { downloadText } from '../lib/download';
import type { FlatBookmark, Rule } from '../../core/types';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { AiNotice } from '../components/AiNotice';
import { EmptyState } from '../components/EmptyState';

type MatchType = 'domain' | 'keyword' | 'urlContains';

const MATCH_LABELS: Record<MatchType, string> = {
  domain: '域名',
  keyword: '关键词',
  urlContains: '网址包含',
};

function describeRule(r: Rule): string {
  const cond = r.match.domain
    ? `域名 ${r.match.domain}`
    : r.match.keyword
      ? `关键词 ${r.match.keyword}`
      : `网址包含 ${r.match.urlContains ?? ''}`;
  const act = [r.action.tag ? `贴标签「${r.action.tag}」` : '', r.action.folder ? `移到「${r.action.folder}」` : '']
    .filter(Boolean)
    .join('，');
  return `${cond} → ${act}`;
}

export function RulesPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const rules = useAppStore((s) => s.rules);
  const settings = useAppStore((s) => s.settings);
  const setRules = useAppStore((s) => s.setRules);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [matchType, setMatchType] = useState<MatchType>('domain');
  const [matchValue, setMatchValue] = useState('');
  const [tag, setTag] = useState('');
  const [folder, setFolder] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [nl, setNl] = useState('');
  const [busy, setBusy] = useState(false);
  const [nlPreview, setNlPreview] = useState<{ cmd: NlCommand; targets: FlatBookmark[] } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [dragRuleId, setDragRuleId] = useState<string | null>(null);
  const [dropRuleIndex, setDropRuleIndex] = useState<number | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const aiReady = isAiReady(settings);

  const plans = useMemo(() => planAllRules(rules, index), [rules, index]);

  const resolveRuleFolder = async (path: string): Promise<string> => {
    const parts = path.split('/').map((part) => part.trim()).filter(Boolean);
    const rootFolder = parts[0] ? useAppStore.getState().index.folders.find((f) => f.depth === 0 && f.title === parts[0]) : undefined;
    if (rootFolder) {
      return parts.length === 1 ? rootFolder.id : findOrCreateFolderPath(rootFolder.id, parts.slice(1).join('/'));
    }
    return findOrCreateFolderPath(await firstRootFolderId(), path);
  };

  const resetForm = () => {
    setEditId(null);
    setMatchType('domain');
    setMatchValue('');
    setTag('');
    setFolder('');
  };

  const saveRule = async () => {
    const value = matchValue.trim();
    if (!value) {
      pushToast(`请填写${MATCH_LABELS[matchType]}`);
      return;
    }
    if (!tag.trim() && !folder.trim()) {
      pushToast('至少要填标签或目标文件夹');
      return;
    }
    const match: Rule['match'] = { [matchType]: value };
    const action = { tag: tag.trim() || undefined, folder: folder.trim() || undefined };
    if (editId) {
      await setRules(rules.map((r) => (r.id === editId ? { ...r, match, action } : r)));
      pushToast('规则已更新');
    } else {
      const rule: Rule = { id: `rule-${Date.now()}`, match, action, enabled: true };
      await setRules([...rules, rule]);
      pushToast('规则已添加');
    }
    resetForm();
  };

  const startEdit = (r: Rule) => {
    setEditId(r.id);
    if (r.match.domain) {
      setMatchType('domain');
      setMatchValue(r.match.domain);
    } else if (r.match.keyword) {
      setMatchType('keyword');
      setMatchValue(r.match.keyword);
    } else {
      setMatchType('urlContains');
      setMatchValue(r.match.urlContains ?? '');
    }
    setTag(r.action.tag ?? '');
    setFolder(r.action.folder ?? '');
  };

  const reorderRule = async (fromId: string, toIndex: number) => {
    const from = rules.findIndex((r) => r.id === fromId);
    if (from < 0) return;
    const adjusted = from < toIndex ? toIndex - 1 : toIndex;
    if (adjusted === from) return;
    const next = [...rules];
    const [item] = next.splice(from, 1);
    next.splice(adjusted, 0, item);
    await setRules(next);
  };

  const moveRule = async (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= rules.length) return;
    const next = [...rules];
    [next[i], next[j]] = [next[j], next[i]];
    await setRules(next);
  };

  const toggleRule = async (id: string) => {
    await setRules(rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const duplicateRule = async (r: Rule) => {
    await setRules([...rules, { ...r, id: `rule-${Date.now()}`, enabled: true }]);
    pushToast('已复制规则');
  };

  const exportRules = () => {
    downloadText('包子书签规则.json', JSON.stringify(rules, null, 2), 'application/json');
  };

  const importRules = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as Rule[];
      if (!Array.isArray(data)) throw new Error('bad');
      const valid = data.filter((r) => r && typeof r.id === 'string' && r.match && r.action);
      if (valid.length === 0) throw new Error('empty');
      const merged = [...rules];
      for (const r of valid) {
        if (!merged.some((x) => x.id === r.id)) merged.push({ ...r, enabled: r.enabled !== false });
      }
      await setRules(merged);
      pushToast(`已导入 ${valid.length} 条规则`);
    } catch {
      pushToast('规则文件解析失败');
    }
  };

  const applyRules = () => {
    if (plans.length === 0) return;
    askConfirm(`按规则处理 ${plans.length} 条书签？执行前会自动创建恢复点。`, () => {
      void (async () => {
        await snapshotBeforeChange('应用规则前');
        let nextMeta = { ...meta };
        let moved = 0;
        let tagged = 0;
        for (const rule of rules) {
          if (!rule.enabled) continue;
          const items = planRule(rule, index);
          if (items.length === 0) continue;
          if (rule.action.tag) {
            const res = await tagBookmarksWithRecord(items.map((i) => i.bookmark), nextMeta, rule.action.tag);
            nextMeta = res.meta;
            await pushOp(res.record);
            tagged += res.record.affected.length;
          }
          if (rule.action.folder) {
            const folderId = await resolveRuleFolder(rule.action.folder);
            const rec = await moveBookmarksWithRecord(items.map((i) => i.bookmark), folderId);
            await pushOp(rec);
            moved += items.length;
          }
        }
        await setMeta(nextMeta);
        await reload();
        await pushAudit({ at: Date.now(), action: 'rules', count: tagged + moved, summary: `规则执行：打标签 ${tagged} 条，移动 ${moved} 条` });
        pushToast(`规则执行完成：打标签 ${tagged} 条，移动 ${moved} 条`);
      })();
    });
  };

  const previewNl = async () => {
    if (!nl.trim()) return;
    if (!(await ensureAiReady(settings, pushToast))) return;
    setBusy(true);
    try {
      const content = await callChat(settings.ai, buildNlCommandPrompt(nl));
      const cmd = parseNlCommand(content);
      if (!cmd) {
        pushToast('没听懂这条指令，换个说法试试');
        return;
      }
      const query = parseQuery(
        [
          cmd.filter.site && `site:${cmd.filter.site}`,
          cmd.filter.folder && `folder:${cmd.filter.folder}`,
          cmd.filter.tag && `tag:${cmd.filter.tag}`,
          cmd.filter.is && `is:${cmd.filter.is}`,
          cmd.filter.text ?? '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      const targets = filterBookmarks(index, query, meta);
      if (targets.length === 0) {
        pushToast('没有匹配的书签');
        return;
      }
      setNlPreview({ cmd, targets });
    } catch (err) {
      pushToast(`指令失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const applyNl = () => {
    if (!nlPreview) return;
    const { cmd, targets } = nlPreview;
    const text =
      cmd.action === 'move'
        ? `把 ${targets.length} 条书签移到「${cmd.to}」`
        : cmd.action === 'tag'
          ? `给 ${targets.length} 条书签打标签「${cmd.tag}」`
          : `删除 ${targets.length} 条书签`;
    askConfirm(`将${text}？执行前会自动创建恢复点。`, () => {
      void (async () => {
        await snapshotBeforeChange('自然语言指令前');
        if (cmd.action === 'move' && cmd.to) {
          const folderId = await resolveRuleFolder(cmd.to);
          const rec = await moveBookmarksWithRecord(targets, folderId);
          await pushOp(rec);
        } else if (cmd.action === 'tag' && cmd.tag) {
          const res = await tagBookmarksWithRecord(targets, meta, cmd.tag);
          await setMeta(res.meta);
          await pushOp(res.record);
        } else if (cmd.action === 'delete') {
          const rec = await deleteBookmarksWithRecord(targets);
          await pushOp(rec);
        }
        await reload();
        await pushAudit({ at: Date.now(), action: `nl-${cmd.action}`, count: targets.length, summary: `自然语言指令：${nl}` });
        setNlPreview(null);
        setNl('');
        pushToast('指令已执行');
      })();
    }, cmd.action === 'delete');
  };

  const saveNlAsRule = async () => {
    if (!nlPreview) return;
    const { cmd } = nlPreview;
    if (cmd.filter.tag && !cmd.filter.site) {
      pushToast('按标签筛选的指令不适合保存为规则，建议直接执行一次');
      return;
    }
    const match: Rule['match'] = cmd.filter.site
      ? { domain: cmd.filter.site }
      : cmd.filter.text
        ? { keyword: cmd.filter.text }
        : {};
    if (!match.domain && !match.keyword) {
      pushToast('这条指令条件太宽，建议直接用一次执行');
      return;
    }
    const action = cmd.action === 'move' ? { folder: cmd.to } : cmd.action === 'tag' ? { tag: cmd.tag } : null;
    if (!action) {
      pushToast('删除类指令不适合保存为规则');
      return;
    }
    await setRules([...rules, { id: `rule-${Date.now()}`, match, action, enabled: true }]);
    setNlPreview(null);
    setNl('');
    pushToast('已保存为规则');
  };

  const describeCmd = (cmd: NlCommand): string => {
    const filter = [
      cmd.filter.site && `网站 ${cmd.filter.site}`,
      cmd.filter.folder && `目录 ${cmd.filter.folder}`,
      cmd.filter.tag && `标签 ${cmd.filter.tag}`,
      cmd.filter.is && `状态 ${cmd.filter.is}`,
      cmd.filter.text && `文字 ${cmd.filter.text}`,
    ]
      .filter(Boolean)
      .join('，');
    if (cmd.action === 'move') return `匹配（${filter}）→ 移到「${cmd.to}」`;
    if (cmd.action === 'tag') return `匹配（${filter}）→ 打标签「${cmd.tag}」`;
    return `匹配（${filter}）→ 删除`;
  };

  return (
    <div className="page">
      <PageHeader title="规则" subtitle="按网站、关键词或网址自动整理" />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Section title={editId ? '编辑规则' : '新增规则'}>
            <div className="space-y-4">
              <div>
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">匹配方式</span>
                <div className="tab-strip" role="tablist" aria-label="匹配方式">
                  {(Object.keys(MATCH_LABELS) as MatchType[]).map((m) => (
                    <button key={m} type="button" role="tab" aria-selected={matchType === m} onClick={() => setMatchType(m)}>
                      {MATCH_LABELS[m]}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">
                  {matchType === 'domain' ? '网站域名' : matchType === 'keyword' ? '标题或网址里的关键词' : '网址包含的文字'}
                </span>
                <input
                  className="input"
                  value={matchValue}
                  onChange={(e) => setMatchValue(e.target.value)}
                  placeholder={matchType === 'domain' ? '例如 github.com' : matchType === 'keyword' ? '例如 教程' : '例如 /docs/'}
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--text-3)]">贴标签（可选）</span>
                  <input className="input" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="例如 开发" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--text-3)]">移到文件夹（可选）</span>
                  <input className="input" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="例如 开发" />
                </label>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void saveRule()}>
                  {editId ? '保存修改' : '添加规则'}
                </button>
                {editId && (
                  <button type="button" className="btn" onClick={resetForm}>
                    取消编辑
                  </button>
                )}
              </div>
            </div>
          </Section>

          <Section title="用一句话整理" action={<span className="text-xs text-[var(--text-3)]">需配置 AI</span>}>
            <div className="flex flex-col gap-4">
              <AiNotice />
              <div className="flex flex-col gap-3">
                <input
                  className="input"
                  placeholder="例如：把 github 相关的书签都移到 开发 文件夹"
                  value={nl}
                  onChange={(e) => setNl(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="btn" disabled={busy || !aiReady} onClick={() => void previewNl()}>
                    <Sparkles size={14} strokeWidth={1.75} aria-hidden />
                    {busy ? '解析中…' : '解析指令'}
                  </button>
                </div>
              </div>
              {nlPreview && (
                <div className="panel p-4">
                  <div className="text-xs text-[var(--text-3)]">解析结果</div>
                  <div className="mt-1 text-sm font-medium">{describeCmd(nlPreview.cmd)}</div>
                  <div className="mt-1 text-xs text-[var(--text-3)]">匹配 {nlPreview.targets.length} 条书签</div>
                  <div className="panel mt-2">
                    {nlPreview.targets.slice(0, 20).map((b) => (
                      <div key={b.id} className="row !py-1.5 text-xs">
                        <span className="min-w-0 flex-1">
                          <a
                            href={b.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate hover:text-[var(--accent-ink)] hover:underline"
                          >
                            {b.title || b.url}
                          </a>
                          <span className="block truncate text-[var(--text-3)]" title={b.url}>
                            {b.url}
                          </span>
                        </span>
                        <span className="shrink-0 text-[var(--text-3)]">{b.folderPath}</span>
                      </div>
                    ))}
                    {nlPreview.targets.length > 20 && (
                      <p className="p-2 text-xs text-[var(--text-3)]">其余 {nlPreview.targets.length - 20} 条未显示</p>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-sm" onClick={() => setNlPreview(null)}>
                      取消
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => void saveNlAsRule()}>
                      保存为规则
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${nlPreview.cmd.action === 'delete' ? 'btn-danger-solid' : 'btn-primary'}`}
                      onClick={applyNl}
                    >
                      执行一次
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Section>
        </div>

        <Section
          title={`已有规则 ${rules.length} 条`}
          action={
            <>
              <button type="button" className="btn btn-sm" onClick={() => setShowPreview(!showPreview)}>
                {showPreview ? '收起预览' : '预览影响'}
              </button>
              <button type="button" className="btn btn-sm" onClick={exportRules}>
                <Download size={13} aria-hidden />
                导出规则
              </button>
              <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
                <Upload size={13} aria-hidden />
                导入规则
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importRules(f);
                  e.target.value = '';
                }}
              />
              <button type="button" className="btn btn-sm btn-soft" disabled={plans.length === 0} onClick={applyRules}>
                应用规则{plans.length > 0 ? `（${plans.length} 条）` : ''}
              </button>
            </>
          }
        >
          {rules.length === 0 ? (
            <EmptyState icon={Pencil} title="还没有规则" />
          ) : (
            <div className="panel">
              {rules.map((r, i) => (
                <div
                  key={r.id}
                  className="row cursor-grab"
                  draggable
                  style={
                    dropRuleIndex === i && dragRuleId && dragRuleId !== r.id
                      ? { boxShadow: 'inset 0 2px 0 var(--accent)' }
                      : undefined
                  }
                  onDragStart={(e) => {
                    setDragRuleId(r.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('application/x-baozi-rule', r.id);
                  }}
                  onDragEnd={() => {
                    setDragRuleId(null);
                    setDropRuleIndex(null);
                  }}
                  onDragOver={(e) => {
                    if (!dragRuleId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropRuleIndex !== i) setDropRuleIndex(i);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDropRuleIndex((prev) => (prev === i ? null : prev));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('application/x-baozi-rule') || dragRuleId;
                    if (id) void reorderRule(id, i);
                    setDragRuleId(null);
                    setDropRuleIndex(null);
                  }}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <GripVertical size={14} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                    <input
                      type="checkbox"
                      className="accent-[var(--accent)]"
                      checked={r.enabled}
                      onChange={() => void toggleRule(r.id)}
                      aria-label={`启用规则 ${describeRule(r)}`}
                    />
                    <span className="min-w-0">
                      <span className={`block truncate text-sm ${r.enabled ? '' : 'text-[var(--text-3)] line-through'}`}>
                        {describeRule(r)}
                      </span>
                      <span className="block text-xs text-[var(--text-3)]">命中 {planRule(r, index).length} 条</span>
                    </span>
                  </label>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button type="button" className="icon-btn" aria-label="上移" disabled={i === 0} onClick={() => void moveRule(i, -1)}>
                      <ArrowUp size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label="下移" disabled={i === rules.length - 1} onClick={() => void moveRule(i, 1)}>
                      <ArrowDown size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label="编辑" onClick={() => startEdit(r)}>
                      <Pencil size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label="复制" onClick={() => void duplicateRule(r)}>
                      <Copy size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="删除"
                      onClick={() =>
                        askConfirm('删除这条规则？', () => {
                          void setRules(rules.filter((x) => x.id !== r.id));
                        }, true)
                      }
                    >
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {showPreview && plans.length > 0 && (
            <div className="panel mt-3">
              {plans.slice(0, 20).map((p) => (
                <div key={`${p.bookmark.id}-${p.tag ?? ''}-${p.folder ?? ''}`} className="row !py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <a
                      href={p.bookmark.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate hover:text-[var(--accent-ink)] hover:underline"
                    >
                      {p.bookmark.title || p.bookmark.url}
                    </a>
                    <span className="block truncate text-xs text-[var(--text-3)]" title={p.bookmark.url}>
                      {p.bookmark.url}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-[var(--text-3)]">
                    {p.tag ? `标签 ${p.tag}` : ''} {p.folder ? `移到 ${p.folder}` : ''}
                  </span>
                </div>
              ))}
              {plans.length > 20 && <p className="p-3 text-xs text-[var(--text-3)]">其余 {plans.length - 20} 条未显示</p>}
            </div>
          )}
        </Section>
      </ThreeState>
    </div>
  );
}
