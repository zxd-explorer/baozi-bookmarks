// Firefox 提供 browser.* Promise API；统一把 chrome 指向它，保证 background/popup/dashboard 一致使用 Promise 调用。
const g = globalThis as { browser?: unknown; chrome?: unknown };
if (typeof g.browser !== 'undefined') g.chrome = g.browser;

export {};
