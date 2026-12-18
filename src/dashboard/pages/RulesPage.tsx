import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { planAllRules, planRule } from '../../core/rules';
import { buildNlCommandPrompt, callChat, parseNlCommand } from '../../core/ai/providers';
import { findOrCreateFolder } from '../lib/chrome-bookmarks';
import { moveBookmarksWithRecord, tagBookmarksWithRecord, deleteBookmarksWithRecord } from '../lib/ops';
import { filterBookmarks, parseQuery } from '../../core/search';
import type { Rule } from '../../core/types';
import { ThreeState } from '../components/ThreeState';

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
  const [domain, setDomain] = useState('');
  const [keyword, setKeyword] = useState('');
  const [tag, setTag] = useState('');
  const [folder, setFolder] = useState('');
  const [nl, setNl] = useState('');
  const [busy, setBusy] = useState(false);

  const plans = useMemo(() => planAllRules(rules, index), [rules, index]);

  const addRule = async () => {
    if (!domain && !keyword) {
      pushToast('至少要填域名或关键词');
      return;
    }
    if (!tag && !folder) {
      pushToast('至少要填标签或目标文件夹');
      return;
    }
    const rule: Rule = {
      id: `rule-${Date.now()}`,
      match: { domain: domain.trim() || undefined, keyword: keyword.trim() || undefined },
      action: { tag: tag.trim() || undefined, folder: folder.trim() || undefined },
      enabled: true,
    };
    await setRules([...rules, rule]);
    setDomain('');
    setKeyword('');
    setTag('');
    setFolder('');
    pushToast('规则已添加');
  };

  const applyRules = () => {
    if (plans.length === 0) return;
    askConfirm(`按规则处理 ${plans.length} 条书签？`, () => {
      void (async () => {
        let nextMeta = { ...meta };
        let moved = 0;
        let tagged = 0;
        for (const rule of rules) {
          const items = planRule(rule, index);
          if (items.length === 0) continue;
          if (rule.action.tag) {
            const res = await tagBookmarksWithRecord(items.map((i) => i.bookmark), nextMeta, rule.action.tag);
            nextMeta = res.meta;
            await pushOp(res.record);
            tagged += res.record.affected.length;
          }
          if (rule.action.folder) {
            const folderId = await findOrCreateFolder('1', rule.action.folder);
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

  const runNl = async () => {
    if (!nl.trim()) return;
    if (!settings.ai.baseUrl || !settings.ai.apiKey || !settings.ai.model) {
      pushToast('先去设置页填好 AI 接口和模型名');
      return;
    }
    setBusy(true);
    try {
      const content = await callChat(settings.ai, buildNlCommandPrompt(nl));
      const cmd = parseNlCommand(content);
      if (!cmd) {
        pushToast('没听懂这条指令，换个说法试试');
        return;
      }
      const targets = filterBookmarks(index, parseQuery(
        [cmd.filter.site && `site:${cmd.filter.site}`, cmd.filter.folder && `folder:${cmd.filter.folder}`, cmd.filter.tag && `tag:${cmd.filter.tag}`, cmd.filter.is && `is:${cmd.filter.is}`, cmd.filter.text ?? ''].filter(Boolean).join(' '),
      ), meta);
      if (targets.length === 0) {
        pushToast('没有匹配的书签');
        return;
      }
      askConfirm(`将${cmd.action === 'move' ? `把 ${targets.length} 条书签移到「${cmd.to}」` : cmd.action === 'tag' ? `给 ${targets.length} 条书签打标签「${cmd.tag}」` : `删除 ${targets.length} 条书签`}，确定吗？`, () => {
        void (async () => {
          if (cmd.action === 'move' && cmd.to) {
            const folderId = await findOrCreateFolder('1', cmd.to);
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
          pushToast('指令已执行');
        })();
      });
    } catch (err) {
      pushToast(`指令失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-1 text-xl font-bold">规则</h1>
      <p className="mb-4 text-xs text-[var(--muted)]">按域名或关键词自动打标签、移动目录；也可以直接用一句话让 AI 生成动作（执行前会确认）。</p>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="card mb-4 p-4">
          <div className="mb-2 text-sm font-semibold">新增规则</div>
          <div className="flex flex-wrap gap-2">
            <input className="input max-w-40" placeholder="域名（如 github.com）" value={domain} onChange={(e) => setDomain(e.target.value)} />
            <input className="input max-w-40" placeholder="关键词（可选）" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
            <input className="input max-w-36" placeholder="标签" value={tag} onChange={(e) => setTag(e.target.value)} />
            <input className="input max-w-40" placeholder="移到文件夹" value={folder} onChange={(e) => setFolder(e.target.value)} />
            <button className="btn btn-primary" onClick={() => void addRule()}>
              添加
            </button>
          </div>
        </div>

        <div className="card mb-4 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">自然语言指令</span>
          </div>
          <div className="flex gap-2">
            <input className="input" placeholder="例：把 github 相关的书签都移到 开发 文件夹" value={nl} onChange={(e) => setNl(e.target.value)} />
            <button className="btn" disabled={busy} onClick={() => void runNl()}>
              {busy ? '解析中…' : '解析'}
            </button>
          </div>
        </div>

        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">已有规则（{rules.length}）· 预计影响 {plans.length} 条</h2>
          <button className="btn btn-primary" disabled={plans.length === 0} onClick={applyRules}>
            应用规则
          </button>
        </div>
        {rules.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">还没有规则。</p>
        ) : (
          <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
            {rules.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate">
                    {r.match.domain ? `域名 ${r.match.domain}` : ''} {r.match.keyword ? `关键词 ${r.match.keyword}` : ''} →{' '}
                    {r.action.tag ? `标签「${r.action.tag}」` : ''} {r.action.folder ? `移到「${r.action.folder}」` : ''}
                  </div>
                  <div className="text-xs text-[var(--muted)]">命中 {planRule(r, index).length} 条</div>
                </div>
                <button
                  className="btn btn-danger shrink-0"
                  onClick={() =>
                    askConfirm('删除这条规则？', () => {
                      void setRules(rules.filter((x) => x.id !== r.id));
                    })
                  }
                >
                  删除
                </button>
              </div>
            ))}
          </div>
        )}
      </ThreeState>
    </div>
  );
}
