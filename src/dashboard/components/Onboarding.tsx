import { useEffect, useState } from 'react';
import { useAppStore } from '../store/app';
import { Dialog } from './Dialog';
import { BaoziLogo } from './BaoziLogo';

const STEPS = [
  {
    title: '欢迎来到包子书签整理',
    body: '书签只保存在本机浏览器里，不上传。只有扫描失效链接或使用 AI 功能时才会联网。删除、移动等操作会记在操作记录里，可以撤销；恢复书签前也会自动留一份恢复点。',
  },
  {
    title: '先看一眼总览',
    body: '总览会告诉你书签有多少、整理度几分、哪些书签该处理。整理度满分 100，失效、重复、空文件夹、没归类的书签都会扣分。',
  },
  {
    title: '慢慢来，先扫一遍',
    body: '到「链接检查」里扫一遍，看看哪些网址已经打不开。扫描时不带你的登录信息，内网地址会跳过。',
  },
];

export function Onboarding() {
  const settings = useAppStore((s) => s.settings);
  const loaded = useAppStore((s) => s.loaded);
  const setSettings = useAppStore((s) => s.setSettings);
  const [step, setStep] = useState(0);
  const open = loaded && !settings.ui.onboarded;
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);
  const current = STEPS[step];
  const finish = () => {
    void setSettings({ ...settings, ui: { ...settings.ui, onboarded: true } });
  };
  return (
    <Dialog open={open} onClose={finish} label="新手引导">
      <div className="p-6">
        <div className="mb-3 flex items-center justify-between">
          <BaoziLogo size={40} />
          <span className="seal-mark px-2 py-0.5 text-xs">
            {step + 1} / {STEPS.length}
          </span>
        </div>
        <h2 className="text-lg font-bold">{current.title}</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-2)]">{current.body}</p>
        <div className="mt-6 flex items-center justify-between">
          <button type="button" className="btn btn-ghost" onClick={finish}>
            跳过
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" className="btn" onClick={() => setStep(step - 1)}>
                上一步
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                下一步
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={finish}>
                开始整理
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
