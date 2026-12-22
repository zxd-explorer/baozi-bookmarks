import { t } from '../../core/i18n';
import { PageHeader } from '../components/PageHeader';
import { Steps } from '../components/Guide';
import { useUiStore } from '../store/ui';

const STEPS = [
  { title: '看总览', body: '整理度满分 100。「需要处理」会显示失效链接、重复书签、空文件夹和未归类书签；都清空时会显示一条绿色健康横幅。' },
  { title: '扫描链接', body: '点「链接检查」→「开始扫描」，浏览器弹窗问是否允许访问网站时点允许。结果会实时出来，按网站折叠展示，可逐个网站全选后批量处理。' },
  { title: '清理重复和空文件夹', body: '「重复书签」会把同一个网址收藏多次的列在一起，默认保留访问最多或最早收藏的那条，也可以一键清理；「文件夹」里可以删除空文件夹、合并单条书签文件夹。' },
  { title: '给书签贴标签（可选）', body: '到「AI 助手」页填好接口地址、密钥和模型名，再回「标签」点「AI 打标签」。不配 AI 也能正常用其他功能。' },
  { title: '放心试，随时能撤销', body: '批量改动都会记在「备份与恢复」页的「可撤销操作记录」里，点撤销就能还原。删除和恢复前也会自动创建恢复点。' },
];

const FAQ = [
  { q: '我的书签会被上传吗？', a: '不会。书签数据只保存在本机浏览器里。只有你主动用 AI 功能时，才会把书签标题和去掉查询参数的网址发给 AI 服务商。', link: null },
  { q: '扫描会不会影响我的登录状态？', a: '不会。扫描请求不带登录信息；内网地址和带账号密码的链接会自动跳过。', link: null },
  { q: '删错了怎么办？', a: '到「备份与恢复」页的操作记录里点撤销。你事后又手动改过的书签，撤销时会自动跳过。', link: { label: '去备份与恢复', route: 'transfer' as const } },
  { q: '没有配置 AI 能用吗？', a: '能。总览、扫描、重复、空文件夹、导入导出、时间线都不需要 AI。', link: { label: '去 AI 助手', route: 'ai' as const } },
  { q: '「整理度」怎么算的？', a: '满分 100，每条失效链接扣 3 分，每条重复扣 2 分，每个空文件夹扣 1 分，每条没归类的书签扣 1 分，扣到 0 为止。', link: { label: '看总览', route: 'overview' as const } },
  { q: '什么是「未归类」？', a: '直接放在「书签栏」或「其他书签」里、也没有贴标签的书签。', link: null },
];

export function GuidePage() {
  const setRoute = useUiStore((s) => s.setRoute);
  const steps = STEPS.map((s) => ({ title: t(s.title), body: t(s.body) }));
  return (
    <div className="page">
      <PageHeader title={t('使用指南')} subtitle={t('五步上手，常见问题')}>
        <button type="button" className="btn btn-ghost" onClick={() => setRoute('overview')}>
          {t('回到总览')}</button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="card">
          <div className="card-head">
            <h2 className="text-[15px] font-semibold">{t('五步上手')}</h2>
          </div>
          <div className="card-body">
            <Steps steps={steps} />
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="text-[15px] font-semibold">{t('常见问题')}</h2>
          </div>
          <div className="card-body space-y-2">
            {FAQ.map((item) => (
              <details key={item.q} className="panel px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium">{t(item.q)}</summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  {t(item.a)}
                  {item.link && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost ml-2"
                      onClick={() => setRoute(item.link!.route)}
                    >
                      {t(item.link.label)}
                    </button>
                  )}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2 className="text-[15px] font-semibold">{t('怎么导出浏览器书签')}</h2>
        </div>
        <div className="card-body grid grid-cols-1 gap-3 text-sm text-[var(--text-2)] md:grid-cols-3">
          <p className="rounded-[var(--radius-sm)] p-3" style={{ background: 'var(--sub)' }}>{t('Chrome / Edge：打开 chrome://bookmarks 或 edge://bookmarks，右上角「更多」→「导出书签」。')}</p>
          <p className="rounded-[var(--radius-sm)] p-3" style={{ background: 'var(--sub)' }}>{t('Firefox：书签管理器 → 导入和备份 → 导出书签为 HTML。')}</p>
          <p className="rounded-[var(--radius-sm)] p-3" style={{ background: 'var(--sub)' }}>{t('Safari：文件 → 导出 → 书签。')}</p>
        </div>
      </section>
    </div>
  );
}
