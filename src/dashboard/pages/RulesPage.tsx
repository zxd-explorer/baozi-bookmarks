import { t } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, GripVertical, Pencil, Sparkles, Trash2, Upload } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { planRule, ruleMatchFromFilter, sanitizeRules, type RulePlanItem } from '../../core/rules';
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
import { TabStrip } from '../components/TabStrip';
import { EmptyState } from '../components/EmptyState';

type MatchType = 'domain' | 'keyword' | 'urlContains';

function matchLabel(m: MatchType): string {
  if (m === 'domain') return t('域名');
  if (m === 'keyword') return t('关键词');
  return t('网址包含');
}

function describeRule(r: Rule): string {
  const cond = r.match.domain
    ? t('域名 {v0}', { v0: r.match.domain })
    : r.match.keyword
      ? t('关键词 {v0}', { v0: r.match.keyword })
      : t('网址包含 {v0}', { v0: r.match.urlContains ?? '' });
  const act = [r.action.tag ? t('贴标签「{v0}」', { v0: r.action.tag }) : '', r.action.folder ? t('移到「{v0}」', { v0: r.action.folder }) : '']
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
  const setRoute = useUiStore((s) => s.setRoute);
  const [matchType, setMatchType] = useState<MatchType>('domain');
  const [matchValue, setMatchValue] = useState('');
  const [tag, setTag] = useState('');
  const [folder, setFolder] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [nl, setNl] = useState('');
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  useNavProgress('rules', busy || applying ? 'busy' : null);
  const [nlPreview, setNlPreview] = useState<{ cmd: NlCommand; targets: FlatBookmark[] } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [dragRuleId, setDragRuleId] = useState<string | null>(null);
  const [dropRuleIndex, setDropRuleIndex] = useState<number | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const aiReady = isAiReady(settings);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const rulePlans = useMemo(
    () => rules.map((rule) => ({ rule, items: planRule(rule, index) })),
    [rules, index],
  );
  const ruleCounts = useMemo(() => new Map(rulePlans.map((p) => [p.rule.id, p.items.length])), [rulePlans]);
  const plans = useMemo(() => {
    const seen = new Set<string>();
    const out: RulePlanItem[] = [];
    for (const { items } of rulePlans) {
      for (const item of items) {
        const key = `${item.bookmark.id}|${item.tag ?? ''}|${item.folder ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  }, [rulePlans]);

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
      pushToast(t('请填写{v0}', { v0: matchLabel(matchType) }));
      return;
    }
    if (!tag.trim() && !folder.trim()) {
      pushToast(t('至少要填标签或目标文件夹'));
      return;
    }
    const match: Rule['match'] = { [matchType]: value };
    const action = { tag: tag.trim() || undefined, folder: folder.trim() || undefined };
    if (editId) {
      await setRules(rules.map((r) => (r.id === editId ? { ...r, match, action } : r)));
      pushToast(t('规则已更新'));
    } else {
      const rule: Rule = { id: `rule-${Date.now()}`, match, action, enabled: true };
      await setRules([...rules, rule]);
      pushToast(t('规则已添加'));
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
    pushToast(t('已复制规则'));
  };

  const exportRules = () => {
    downloadText(t('包子书签规则.json'), JSON.stringify(rules, null, 2), 'application/json');
  };

  const importRules = async (file: File) => {
    try {
      const data: unknown = JSON.parse(await file.text());
      const valid = sanitizeRules(data);
      if (valid.length === 0) throw new Error('empty');
      const merged = [...rules];
      let added = 0;
      for (const r of valid) {
        if (!merged.some((x) => x.id === r.id)) {
          merged.push(r);
          added++;
        }
      }
      await setRules(merged);
      pushToast(t('已导入 {v0} 条规则', { v0: added }));
    } catch {
      pushToast(t('规则文件解析失败'));
    }
  };

  const applyRules = () => {
    if (plans.length === 0) return;
    askConfirm(t('按规则处理 {v0} 条书签？执行前会自动创建恢复点。', { v0: plans.length }), () => {
      setApplying(true);
      void (async () => {
        await snapshotBeforeChange('应用规则前');
        let moved = 0;
        let tagged = 0;
        for (const rule of rules) {
          if (!rule.enabled) continue;
          const items = planRule(rule, useAppStore.getState().index);
          if (items.length === 0) continue;
          if (rule.action.tag) {
            const currentMeta = useAppStore.getState().meta;
            const res = await tagBookmarksWithRecord(items.map((i) => i.bookmark), currentMeta, rule.action.tag);
            if (res.record.affected.length > 0) {
              await setMeta(res.meta);
              await pushOp(res.record);
              tagged += res.record.affected.length;
            }
          }
          if (rule.action.folder) {
            const folderId = await resolveRuleFolder(rule.action.folder);
            const rec = await moveBookmarksWithRecord(items.map((i) => i.bookmark), folderId);
            if (rec.affected.length > 0) {
              await pushOp(rec);
              moved += rec.affected.length;
            }
          }
        }
        await reload();
        await pushAudit({ at: Date.now(), action: 'rules', count: tagged + moved, summary: t('规则执行：打标签 {v0} 条，移动 {v1} 条', { v0: tagged, v1: moved }) });
        pushToast(t('规则执行完成：打标签 {v0} 条，移动 {v1} 条', { v0: tagged, v1: moved }));
      })()
        .catch((err) => pushToast(t('失败：') + (err instanceof Error ? err.message : String(err))))
        .finally(() => setApplying(false));
    });
  };

  const previewNl = async () => {
    if (!nl.trim()) return;
    setBusy(true);
    if (!(await ensureAiReady(settings, (msg) => mountedRef.current && pushToast(msg)))) {
      setBusy(false);
      return;
    }
    if (!mountedRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const content = await callChat(settings.ai, buildNlCommandPrompt(nl), controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return;
      const cmd = parseNlCommand(content);
      if (!cmd) {
        pushToast(t('没听懂这条指令，换个说法试试'));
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
        pushToast(t('没有匹配的书签'));
        return;
      }
      setNlPreview({ cmd, targets });
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      pushToast(t('指令失败：{v0}', { v0: err instanceof Error ? err.message : String(err) }));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setBusy(false);
    }
  };

  const applyNl = () => {
    if (!nlPreview) return;
    const { cmd, targets } = nlPreview;
    const text =
      cmd.action === 'move'
        ? t('把 {v0} 条书签移到「{v1}」', { v0: targets.length, v1: cmd.to ?? '' })
        : cmd.action === 'tag'
          ? t('给 {v0} 条书签打标签「{v1}」', { v0: targets.length, v1: cmd.tag ?? '' })
          : t('删除 {v0} 条书签', { v0: targets.length });
    askConfirm(t('将{v0}？执行前会自动创建恢复点。', { v0: text }), () => {
      setApplying(true);
      void (async () => {
        await snapshotBeforeChange('自然语言指令前');
        if (cmd.action === 'move' && cmd.to) {
          const folderId = await resolveRuleFolder(cmd.to);
          const rec = await moveBookmarksWithRecord(targets, folderId);
          await pushOp(rec);
        } else if (cmd.action === 'tag' && cmd.tag) {
          const res = await tagBookmarksWithRecord(targets, useAppStore.getState().meta, cmd.tag);
          await setMeta(res.meta);
          await pushOp(res.record);
        } else if (cmd.action === 'delete') {
          const rec = await deleteBookmarksWithRecord(targets);
          await pushOp(rec);
        }
        await reload();
        await pushAudit({ at: Date.now(), action: `nl-${cmd.action}`, count: targets.length, summary: t('自然语言指令：{v0}', { v0: nl }) });
        setNlPreview(null);
        setNl('');
        pushToast(t('指令已执行'));
      })()
        .catch((err) => pushToast(t('失败：') + (err instanceof Error ? err.message : String(err))))
        .finally(() => setApplying(false));
    }, cmd.action === 'delete');
  };

  const saveNlAsRule = async () => {
    if (!nlPreview) return;
    const { cmd } = nlPreview;
    const matched = ruleMatchFromFilter(cmd.filter);
    if ('error' in matched) {
      pushToast(
        t(
          matched.error === 'unsupported'
            ? '带目录、标签或状态筛选的指令不适合保存为规则，建议直接执行一次'
            : '这条指令条件太宽，建议直接用一次执行',
        ),
      );
      return;
    }
    const action = cmd.action === 'move' ? { folder: cmd.to } : cmd.action === 'tag' ? { tag: cmd.tag } : null;
    if (!action) {
      pushToast(t('删除类指令不适合保存为规则'));
      return;
    }
    await setRules([...rules, { id: `rule-${Date.now()}`, match: matched.match, action, enabled: true }]);
    setNlPreview(null);
    setNl('');
    pushToast(t('已保存为规则'));
  };

  const describeCmd = (cmd: NlCommand): string => {
    const filter = [
      cmd.filter.site && t('网站 {v0}', { v0: cmd.filter.site }),
      cmd.filter.folder && t('目录 {v0}', { v0: cmd.filter.folder }),
      cmd.filter.tag && t('标签 {v0}', { v0: cmd.filter.tag }),
      cmd.filter.is && t('状态 {v0}', { v0: cmd.filter.is }),
      cmd.filter.text && t('文字 {v0}', { v0: cmd.filter.text }),
    ]
      .filter(Boolean)
      .join('，');
    if (cmd.action === 'move') return t('匹配（{v0}）→ 移到「{v1}」', { v0: filter, v1: cmd.to ?? '' });
    if (cmd.action === 'tag') return t('匹配（{v0}）→ 打标签「{v1}」', { v0: filter, v1: cmd.tag ?? '' });
    return t('匹配（{v0}）→ 删除', { v0: filter });
  };

  return (
    <div className="page">
      <PageHeader title={t('规则')} subtitle={t('按网站、关键词或网址自动整理')} />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Section title={editId ? t('编辑规则') : t('新增规则')}>
            <div className="space-y-4">
              <div>
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('匹配方式')}</span>
                <TabStrip label={t('匹配方式')}>
                  {(['domain', 'keyword', 'urlContains'] as MatchType[]).map((m) => (
                    <button key={m} type="button" role="tab" aria-selected={matchType === m} onClick={() => setMatchType(m)}>
                      {matchLabel(m)}
                    </button>
                  ))}
                </TabStrip>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">
                  {matchType === 'domain' ? t('网站域名') : matchType === 'keyword' ? t('标题或网址里的关键词') : t('网址包含的文字')}
                </span>
                <input
                  className="input"
                  value={matchValue}
                  onChange={(e) => setMatchValue(e.target.value)}
                  placeholder={matchType === 'domain' ? t('例如 github.com') : matchType === 'keyword' ? t('例如 教程') : t('例如 /docs/')}
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('贴标签（可选）')}</span>
                  <input className="input" value={tag} onChange={(e) => setTag(e.target.value)} placeholder={t('例如 开发')} />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('移到文件夹（可选）')}</span>
                  <input className="input" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder={t('例如 开发')} />
                </label>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void saveRule()}>
                  {editId ? t('保存修改') : t('添加规则')}
                </button>
                {editId && (
                  <button type="button" className="btn" onClick={resetForm}>
                    {t('取消编辑')}</button>
                )}
              </div>
            </div>
          </Section>

          <Section title={t('用一句话整理')} action={<span className="text-xs text-[var(--text-3)]">{t('需配置 AI')}</span>}>
            <div className="flex flex-col gap-4">
              <AiNotice />
              <div className="flex flex-col gap-3">
                <input
                  className="input"
                  aria-label={t('自然语言整理指令')}
                  placeholder={t('例如：把 github 相关的书签都移到 开发 文件夹')}
                  value={nl}
                  onChange={(e) => setNl(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="btn" disabled={busy || !aiReady} onClick={() => void previewNl()}>
                    <Sparkles size={14} strokeWidth={1.75} aria-hidden />
                    {busy ? t('解析中…') : t('解析指令')}
                  </button>
                </div>
              </div>
              {nlPreview && (
                <div className="panel p-4">
                  <div className="text-xs text-[var(--text-3)]">{t('解析结果')}</div>
                  <div className="mt-1 text-sm font-medium">{describeCmd(nlPreview.cmd)}</div>
                  <div className="mt-1 text-xs text-[var(--text-3)]">{t('匹配 {v0} 条书签', { v0: nlPreview.targets.length })}</div>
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
                      <p className="p-2 text-xs text-[var(--text-3)]">{t('其余 {v0} 条未显示', { v0: nlPreview.targets.length - 20 })}</p>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-sm" onClick={() => setNlPreview(null)}>
                      {t('取消')}</button>
                    <button type="button" className="btn btn-sm" onClick={() => void saveNlAsRule()}>
                      {t('保存为规则')}</button>
                    <button
                      type="button"
                      className={`btn btn-sm ${nlPreview.cmd.action === 'delete' ? 'btn-danger-solid' : 'btn-primary'}`}
                      disabled={applying}
                      onClick={applyNl}
                    >
                      {t('执行一次')}</button>
                  </div>
                </div>
              )}
            </div>
          </Section>
        </div>

        <Section
          title={t('已有规则 {v0} 条', { v0: rules.length })}
          action={
            <>
              <button type="button" className="btn btn-sm" onClick={() => setShowPreview(!showPreview)}>
                {showPreview ? t('收起预览') : t('预览影响')}
              </button>
              <button type="button" className="btn btn-sm" onClick={exportRules}>
                <Download size={13} aria-hidden />
                {t('导出规则')}</button>
              <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
                <Upload size={13} aria-hidden />
                {t('导入规则')}</button>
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
              <button type="button" className="btn btn-sm btn-soft" disabled={plans.length === 0 || applying} onClick={applyRules}>
                {t('应用规则')}{plans.length > 0 ? t('（{v0} 条）', { v0: plans.length }) : ''}
              </button>
            </>
          }
        >
          {rules.length === 0 ? (
            <EmptyState icon={Pencil} title={t('还没有规则')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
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
                      aria-label={t('启用规则 {v0}', { v0: describeRule(r) })}
                    />
                    <span className="min-w-0">
                      <span className={`block truncate text-sm ${r.enabled ? '' : 'text-[var(--text-3)] line-through'}`}>
                        {describeRule(r)}
                      </span>
                      <span className="block text-xs text-[var(--text-3)]">{t('命中 {v0} 条', { v0: ruleCounts.get(r.id) ?? 0 })}</span>
                    </span>
                  </label>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button type="button" className="icon-btn" aria-label={t('上移')} disabled={i === 0} onClick={() => void moveRule(i, -1)}>
                      <ArrowUp size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('下移')} disabled={i === rules.length - 1} onClick={() => void moveRule(i, 1)}>
                      <ArrowDown size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('编辑')} onClick={() => startEdit(r)}>
                      <Pencil size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('复制')} onClick={() => void duplicateRule(r)}>
                      <Copy size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('删除')}
                      onClick={() =>
                        askConfirm(t('删除这条规则？'), () => {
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
                    {p.tag ? t('标签 {v0}', { v0: p.tag }) : ''} {p.folder ? t('移到 {v0}', { v0: p.folder }) : ''}
                  </span>
                </div>
              ))}
              {plans.length > 20 && <p className="p-3 text-xs text-[var(--text-3)]">{t('其余 {v0} 条未显示', { v0: plans.length - 20 })}</p>}
            </div>
          )}
        </Section>
      </ThreeState>
    </div>
  );
}
