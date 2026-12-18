import { useState } from 'react';
import { useAppStore } from '../store/app';

const STEPS = [
  {
    title: '欢迎来到包子书签整理',
    body: '这里不联网、不上传，你的书签只存在本机浏览器里。删除、移动等操作会记进操作记录，可以撤销；恢复书签树前会自动留一份快照。',
  },
  {
    title: '先看一眼总览',
    body: '总览会告诉你书签有多少、整理度几分、哪些书签该处理。整理度满分 100，失效、重复、空文件夹、没归类的书签都会扣分。',
  },
  {
    title: '慢慢来，先扫一遍',
    body: '到「失效链接」里扫一遍，看看哪些网址已经打不开。扫描时不带你的登录信息，内网地址会跳过。',
  },
];

export function Onboarding() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const [step, setStep] = useState(0);
  if (settings.ui.onboarded) return null;
  const current = STEPS[step];
  const finish = async () => {
    await setSettings({ ...settings, ui: { ...settings.ui, onboarded: true } });
  };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4">
      <div className="card w-full max-w-md p-6">
        <div className="seal-mark mb-3 inline-block px-2 py-0.5 text-xs">第 {step + 1} / {STEPS.length} 步</div>
        <h2 className="text-lg font-bold">{current.title}</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">{current.body}</p>
        <div className="mt-6 flex justify-between">
          <button className="btn" onClick={finish}>
            跳过
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button className="btn" onClick={() => setStep(step - 1)}>
                上一步
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button className="btn btn-primary" onClick={() => setStep(step + 1)}>
                下一步
              </button>
            ) : (
              <button className="btn btn-primary" onClick={finish}>
                开始整理
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
