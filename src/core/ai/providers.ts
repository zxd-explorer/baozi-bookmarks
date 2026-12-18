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
}

export const AI_PRESETS: AiPreset[] = [
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'qwen', name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'ollama', name: 'Ollama（本地）', baseUrl: 'http://localhost:11434/v1' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', baseUrl: '' },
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

export function buildTagPrompt(items: { url: string; title: string }[], privacy = true): string {
  const lines = items
    .map((it, i) => `${i + 1}. ${it.title} | ${aiSafeUrl(it.url, privacy) ?? redactUrl(it.url)}`)
    .join('\n');
  return [
    '你是一个书签整理助手。为下面每个书签生成 1～5 个简短标签，写主题、技术或用途（如：性能优化、教程、设计、工具）。',
    '标签用中文或通用英文术语，不要写整句话。',
    '只输出 JSON 数组，格式：[{"index":1,"tags":["标签1","标签2"]}]，不要输出任何其他内容。',
    '',
    lines,
  ].join('\n');
}

export function parseTagResponse(text: string): Record<number, string[]> {
  let raw = text.trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) raw = fence[1].trim();
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start === -1 || end === -1) return {};
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { index?: number; tags?: unknown }[];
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
  const lines = items.map((it, i) => `${i + 1}. ${it.title} | ${aiSafeUrl(it.url, privacy) ?? redactUrl(it.url)}`).join('\n');
  return [
    '为下面每个书签生成一个更易读的标题：去掉网站名后缀和营销词，保留核心内容，不超过 30 字。',
    '只输出 JSON 数组：[{"index":1,"title":"新标题"}]，不要输出任何其他内容。',
    '',
    lines,
  ].join('\n');
}

export function parseRenameResponse(text: string): Record<number, string> {
  let raw = text.trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) raw = fence[1].trim();
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start === -1 || end === -1) return {};
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { index?: number; title?: unknown }[];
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
  let raw = text.trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) raw = fence[1].trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    const obj = JSON.parse(raw.slice(start, end + 1)) as Partial<NlCommand>;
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

export async function callChat(cfg: AiConfig, prompt: string): Promise<string> {
  if (!cfg.baseUrl) throw new Error('请填写 Base URL');
  if (!cfg.apiKey) throw new Error('请填写 API Key');
  if (!cfg.model) throw new Error('请填写模型名');
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      messages: [{ role: 'user', content: prompt }],
    }),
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
