import type { MetaEntry } from '../types';
import { isIntranet } from '../url';

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  privacy: boolean;
}

export interface AiPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
}

export const AI_PRESETS: AiPreset[] = [
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'qwen', name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'moonshot', name: 'Moonshot Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { id: 'baichuan', name: '百川智能', baseUrl: 'https://api.baichuan-ai.com/v1', model: 'Baichuan4' },
  { id: 'minimax', name: 'MiniMax', baseUrl: 'https://api.minimaxi.com/v1', model: 'MiniMax-Text-01' },
  { id: 'stepfun', name: '阶跃星辰', baseUrl: 'https://api.stepfun.com/v1', model: 'step-2-16k' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { id: 'opencode-go', name: 'OpenCode Go', baseUrl: 'https://opencode.ai/inference/go/openai/v1', model: 'deepseek-v4.1-flash' },
  { id: 'spark', name: '讯飞星火', baseUrl: 'https://spark-api-open.xf-yun.com/v1', model: '4.0Ultra' },
  { id: 'ollama', name: 'Ollama（本地）', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1' },
  { id: 'lmstudio', name: 'LM Studio（本地）', baseUrl: 'http://localhost:1234/v1', model: '' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', baseUrl: '', model: '' },
];

export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    u.username = '';
    u.password = '';
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return url;
  }
}

export function aiSafeUrl(url: string, privacy: boolean): string | null {
  if (isIntranet(url)) return null;
  return privacy ? redactUrl(url) : url;
}

export function aiEligible<T extends { url: string }>(items: T[]): T[] {
  return items.filter((it) => !isIntranet(it.url));
}

function formatItems(items: { url: string; title: string }[], privacy: boolean): string {
  return items
    .map((it, i) => `${i + 1}. ${it.title} | ${aiSafeUrl(it.url, privacy) ?? redactUrl(it.url)}`)
    .join('\n');
}

export function extractJson(text: string, open: string, close: string): string | null {
  let raw = text.trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) raw = fence[1].trim();
  const start = raw.indexOf(open);
  const end = raw.lastIndexOf(close);
  if (start === -1 || end === -1) return null;
  return raw.slice(start, end + 1);
}

export function buildTagPrompt(items: { url: string; title: string }[], privacy = true): string {
  const lines = formatItems(items, privacy);
  return [
    '你是一个书签整理助手。为下面每个书签生成 1～5 个简短标签，写主题、技术或用途（如：性能优化、教程、设计、工具）。',
    '标签用中文或通用英文术语，不要写整句话。',
    '只输出 JSON 数组，格式：[{"index":1,"tags":["标签1","标签2"]}]，不要输出任何其他内容。',
    '',
    lines,
  ].join('\n');
}

export function parseTagResponse(text: string): Record<number, string[]> {
  const raw = extractJson(text, '[', ']');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { index?: number; tags?: unknown }[];
    const out: Record<number, string[]> = {};
    for (const item of parsed) {
      if (typeof item.index !== 'number' || !Array.isArray(item.tags)) continue;
      const tags = [
        ...new Set(
          item.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ].slice(0, 5);
      if (tags.length > 0) out[item.index] = tags;
    }
    return out;
  } catch {
    return {};
  }
}

export function buildRenamePrompt(items: { url: string; title: string }[], privacy = true): string {
  const lines = formatItems(items, privacy);
  return [
    '为下面每个书签生成一个更易读的标题：去掉网站名后缀和营销词，保留核心内容，不超过 30 字。',
    '只输出 JSON 数组：[{"index":1,"title":"新标题"}]，不要输出任何其他内容。',
    '',
    lines,
  ].join('\n');
}

export function parseRenameResponse(text: string): Record<number, string> {
  const raw = extractJson(text, '[', ']');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { index?: number; title?: unknown }[];
    const out: Record<number, string> = {};
    for (const item of parsed) {
      if (typeof item.index !== 'number' || typeof item.title !== 'string') continue;
      const title = item.title.trim();
      if (title) out[item.index] = title.slice(0, 80);
    }
    return out;
  } catch {
    return {};
  }
}

export function buildNlCommandPrompt(input: string): string {
  return [
    '把用户的中文整理指令转成 JSON 动作，只能使用这些动作：',
    '{"action":"move","filter":{"site":"github.com","folder":"开发"},"to":"目标文件夹"}',
    '{"action":"tag","filter":{"site":"github.com"},"tag":"代码"}',
    '{"action":"delete","filter":{"is":"dead"}}',
    'filter 可用字段：site、folder、tag、text、is（dead|dup|untagged）。',
    '只输出一个 JSON 对象，不要解释。',
    `用户指令：${input}`,
  ].join('\n');
}

export interface NlCommand {
  action: 'move' | 'tag' | 'delete';
  filter: { site?: string; folder?: string; tag?: string; text?: string; is?: 'dead' | 'dup' | 'untagged' };
  to?: string;
  tag?: string;
}

export function parseNlCommand(text: string): NlCommand | null {
  const raw = extractJson(text, '{', '}');
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Partial<NlCommand>;
    if (obj.action !== 'move' && obj.action !== 'tag' && obj.action !== 'delete') return null;
    if (!obj.filter || typeof obj.filter !== 'object') return null;
    if (obj.action === 'move' && (!obj.to || typeof obj.to !== 'string')) return null;
    if (obj.action === 'tag' && (!obj.tag || typeof obj.tag !== 'string')) return null;
    return {
      action: obj.action,
      filter: obj.filter,
      to: obj.to,
      tag: obj.tag,
    };
  } catch {
    return null;
  }
}

const OPENCODE_SESSION_ID =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `baozi-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** OpenCode Go 网关要求每条请求带上会话标识头，否则返回 400 MissingSessionID。 */
export function aiRequestHeaders(baseUrl: string, apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  try {
    const u = new URL(baseUrl);
    if (u.hostname === 'opencode.ai' && u.pathname.includes('/inference/go/')) {
      headers['x-opencode-session'] = OPENCODE_SESSION_ID;
    }
  } catch {
    // 非法地址交给调用方的 fetch 报错
  }
  return headers;
}

export async function callChat(cfg: AiConfig, prompt: string, signal?: AbortSignal): Promise<string> {
  if (!cfg.baseUrl) throw new Error('请填写 Base URL');
  if (!cfg.apiKey) throw new Error('请填写 API Key');
  if (!cfg.model) throw new Error('请填写模型名');
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: aiRequestHeaders(cfg.baseUrl, cfg.apiKey),
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`AI 接口返回 ${res.status}${body ? `：${body.slice(0, 120)}` : ''}`);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI 返回内容为空');
  return content;
}

export function applyTags(meta: Record<string, MetaEntry>, urlKey: string, tags: string[]): Record<string, MetaEntry> {
  const entry = meta[urlKey] ?? {};
  const merged = [...new Set([...(entry.tags ?? []), ...tags])].slice(0, 12);
  return { ...meta, [urlKey]: { ...entry, tags: merged } };
}
