import { t } from '../../core/i18n';
import { rovingIndex } from '../../core/roving';
import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Check, Copy, FolderMinus, Layers, Lock, Play, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../store/app';
import { Dialog } from './Dialog';
import { BaoziLogo } from './BaoziLogo';

const STEPS = [
  {
    key: 'welcome',
    eyebrow: '欢迎使用',
    title: '你的书签，只留在本机',
    points: [
      { icon: ShieldCheck, title: '只存本机', desc: '不需要登录，也不会上传书签' },
      { icon: RotateCcw, title: '随时可撤销', desc: '整理记录都能一键恢复' },
      { icon: Save, title: '自动恢复点', desc: '大改动前自动备份一份' },
    ],
  },
  {
    key: 'overview',
    eyebrow: '总览',
    title: '一眼看清该整理什么',
    points: [
      { icon: Activity, title: '整理度评分', desc: '扣分明细展开就能看到' },
      { icon: Copy, title: '待处理一目了然', desc: '失效、重复、空文件夹、未归类' },
      { icon: FolderMinus, title: '书签栏顶层提醒', desc: '散落太多会提醒你收一收' },
    ],
  },
  {
    key: 'scan',
    eyebrow: '链接检查',
    title: '扫一遍，坏链接无处可藏',
    points: [
      { icon: Play, title: '检查打不开与已搬家', desc: '结果实时更新，可按网站分组' },
      { icon: ShieldCheck, title: '不带登录信息', desc: '内网地址和含密码链接自动跳过' },
      { icon: Layers, title: '整站批量处理', desc: '同一个网站的结果可一键全选' },
    ],
  },
];

function VisualWelcome() {
  return (
    <div className="onboard-art onboard-art-welcome">
      <span className="onboard-orb onboard-orb-a" aria-hidden />
      <span className="onboard-orb onboard-orb-b" aria-hidden />
      <div className="onboard-logo-card">
        <BaoziLogo size={58} />
      </div>
      <span className="onboard-float onboard-float-a">
        <ShieldCheck size={14} aria-hidden />{' '}{t('只存本机')}</span>
      <span className="onboard-float onboard-float-b">
        <RotateCcw size={14} aria-hidden />{' '}{t('可撤销')}</span>
      <span className="onboard-float onboard-float-c">
        <Save size={14} aria-hidden />{' '}{t('恢复点')}</span>
    </div>
  );
}

function VisualOverview() {
  return (
    <div className="onboard-art onboard-art-overview">
      <span className="onboard-orb onboard-orb-a" aria-hidden />
      <div className="onboard-mock">
        <div className="onboard-mock-head">
          <span>{t('整理度')}</span>
          <span className="onboard-pill">{t('96 分 · 良好')}</span>
        </div>
        <div className="onboard-score">
          96<span>/100</span>
        </div>
        <div className="onboard-bar">
          <i style={{ width: '96%' }} />
        </div>
        <div className="onboard-stats">
          <div>
            <span className="onboard-dot onboard-dot-danger" />{' '}{t('失效')}<b>1</b>
          </div>
          <div>
            <span className="onboard-dot onboard-dot-warn" />{' '}{t('重复')}<b>2</b>
          </div>
          <div>
            <span className="onboard-dot onboard-dot-ok" />{' '}{t('正常')}<b>48</b>
          </div>
        </div>
      </div>
      <span className="onboard-float onboard-float-a">
        <Check size={14} aria-hidden />{' '}{t('状态良好')}</span>
    </div>
  );
}

function VisualScan() {
  return (
    <div className="onboard-art onboard-art-scan">
      <span className="onboard-orb onboard-orb-b" aria-hidden />
      <div className="onboard-mock">
        <div className="onboard-mock-head">
          <span>{t('正在检查：example.com')}</span>
          <span>64%</span>
        </div>
        <div className="onboard-bar">
          <i className="onboard-bar-run" />
        </div>
        <div className="onboard-scan-list">
          <div>
            <span className="onboard-dot onboard-dot-danger" />{' '}{t('打不开')}<b>3</b>
          </div>
          <div>
            <span className="onboard-dot onboard-dot-warn" />{' '}{t('网址已搬家')}<b>2</b>
          </div>
          <div>
            <span className="onboard-dot onboard-dot-ok" />{' '}{t('正常')}<b>48</b>
          </div>
        </div>
      </div>
      <span className="onboard-float onboard-float-b">
        <Lock size={14} aria-hidden />{' '}{t('不带登录信息')}</span>
    </div>
  );
}

function Art({ step }: { step: number }) {
  if (step === 1) return <VisualOverview />;
  if (step === 2) return <VisualScan />;
  return <VisualWelcome />;
}

export function Onboarding() {
  const settings = useAppStore((s) => s.settings);
  const loaded = useAppStore((s) => s.loaded);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [step, setStep] = useState(0);
  const open = loaded && !settings.ui.onboarded;
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);
  const current = STEPS[step];
  const eyebrow = t(current.eyebrow);
  const title = t(current.title);
  const finish = () => {
    void updateSettings((cur) => ({ ...cur, ui: { ...cur.ui, onboarded: true } }));
  };
  return (
    <Dialog open={open} onClose={finish} label={t('新手引导')} className="dialog-onboarding">
      <div className="onboard-shell">
        <div className="onboard-visual-pane" key={current.key}>
          <Art step={step} />
        </div>
        <div className="onboard-content">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent-ink)' }}>
              <BaoziLogo size={22} />
              {t('包子书签整理')}</div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={finish}>
              {t('跳过')}</button>
          </div>

          <div className="onboard-body" key={current.key}>
            <div className="onboard-eyebrow">
              <span>{String(step + 1).padStart(2, '0')}</span>
              <i aria-hidden />
              {eyebrow}
            </div>
            <h2 className="onboard-title">{title}</h2>
            <ul className="onboard-points">
              {current.points.map((p) => {
                const Icon = p.icon;
                return (
                  <li key={t(p.title)}>
                    <span className="onboard-point-icon">
                      <Icon size={16} strokeWidth={1.75} aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{t(p.title)}</span>
                      <span className="block text-xs leading-5 text-[var(--text-3)]">{t(p.desc)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="onboard-footer">
            <div
              className="onboard-dots"
              role="tablist"
              aria-label={t('步骤')}
              onKeyDown={(e) => {
                if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
                const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
                if (items.length === 0) return;
                const current = items.indexOf(e.target as HTMLButtonElement);
                const next = rovingIndex(current < 0 ? step : current, items.length, e.key);
                if (next === null) return;
                e.preventDefault();
                setStep(next);
                items[next]?.focus();
              }}
            >
              {STEPS.map((s, i) => (
                <button
                  key={s.key}
                  type="button"
                  role="tab"
                  aria-selected={i === step}
                  tabIndex={i === step ? 0 : -1}
                  aria-label={t('第 {v0} 步：{v1}', { v0: i + 1, v1: t(s.eyebrow) })}
                  onClick={() => setStep(i)}
                  className={`onboard-dot-btn ${i === step ? 'onboard-dot-btn-active' : ''}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {step > 0 && (
                <button type="button" className="btn" onClick={() => setStep(step - 1)}>
                  {t('上一步')}</button>
              )}
              {step < STEPS.length - 1 ? (
                <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                  {t('下一步')}<ArrowRight size={14} strokeWidth={1.75} aria-hidden />
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={finish}>
                  {t('开始整理')}<ArrowRight size={14} strokeWidth={1.75} aria-hidden />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
