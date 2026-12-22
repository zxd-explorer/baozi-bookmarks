import { t } from '../i18n';
import type { MetaEntry } from '../types';
import { isIntranet } from '../url';
import { mergeTags } from '../tags';

export type ReasoningEffort = 'low' | 'medium' | 'high';

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  privacy: boolean;
  reasoningEffort?: ReasoningEffort;
}

export const REASONING_EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high'];

export interface AiPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
}

export const AI_PRESETS: AiPreset[] = [
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash' },
  { id: 'qwen', name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'moonshot', name: 'Moonshot Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro' },
  { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash' },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { id: 'baichuan', name: '百川智能', baseUrl: 'https://api.baichuan-ai.com/v1', model: 'Baichuan4' },
  { id: 'minimax', name: 'MiniMax', baseUrl: 'https://api.minimaxi.com/v1', model: 'MiniMax-M3' },
  { id: 'stepfun', name: '阶跃星辰', baseUrl: 'https://api.stepfun.com/v1', model: 'step-5' },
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
    .filter((it) => !isIntranet(it.url))
    .map((it, i) => `${i + 1}. ${it.title} | ${aiSafeUrl(it.url, privacy) ?? ''}`)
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
    t('你是一个书签整理助手。为下面每个书签生成 1～5 个简短标签，写主题、技术或用途（如：性能优化、教程、设计、工具）。'),
    t('标签用中文或通用英文术语，不要写整句话。'),
    t('只输出 JSON 数组，格式：[{"index":1,"tags":["标签1","标签2"]}]，不要输出任何其他内容。'),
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
    t('为下面每个书签生成一个更易读的标题：去掉网站名后缀和营销词，保留核心内容，不超过 30 字。'),
    t('只输出 JSON 数组：[{"index":1,"title":"新标题"}]，不要输出任何其他内容。'),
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
    t('把用户的中文整理指令转成 JSON 动作，只能使用这些动作：'),
    t('{"action":"move","filter":{"site":"github.com","folder":"开发"},"to":"目标文件夹"}'),
    t('{"action":"tag","filter":{"site":"github.com"},"tag":"代码"}'),
    '{"action":"delete","filter":{"is":"dead"}}',
    t('filter 可用字段：site、folder、tag、text、is（dead|dup|untagged）。'),
    t('只输出一个 JSON 对象，不要解释。'),
    t('用户指令：{v0}', { v0: input }),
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

export function isAiConfigured(cfg: AiConfig): boolean {
  return Boolean(cfg.baseUrl.trim() && cfg.apiKey.trim() && cfg.model.trim());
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
    const u = new URL(baseUrl.trim());
    const isOpenCodeHost = u.hostname === 'opencode.ai' || u.hostname === 'www.opencode.ai';
    if (isOpenCodeHost && u.pathname.includes('/inference/go/')) {
      headers['x-opencode-session'] = OPENCODE_SESSION_ID;
    }
  } catch {
    // 非法地址交给调用方的 fetch 报错
  }
  return headers;
}

const AI_TIMEOUT_MS = 120_000;

function aiErrorDetail(body: string): string {
  try {
    const obj = JSON.parse(body) as { error?: { message?: unknown } };
    const msg = obj.error?.message;
    if (typeof msg === 'string' && msg) return msg.slice(0, 120);
  } catch {
    // 非 JSON 错误体按原文截断
  }
  return body.slice(0, 120);
}

function aiHttpError(status: number, body: string): Error {
  const hint =
    status === 401 || status === 403
      ? t('密钥无效或没有权限')
      : status === 404
        ? t('接口地址或模型名不对（接口地址通常到 /v1 这一级）')
        : status === 429
          ? t('请求太频繁或额度用完了，稍后再试')
          : status >= 500
            ? t('服务商暂时故障，稍后再试')
            : '';
  const detail = body ? aiErrorDetail(body) : '';
  return new Error(t('AI 接口返回 {v0}{v1}{v2}', { v0: status, v1: hint ? `：${hint}` : '', v2: detail ? `（${detail}）` : '' }));
}

function chatSignal(timeoutMs: number, signal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

export async function callChat(cfg: AiConfig, prompt: string, signal?: AbortSignal, onDelta?: (chunk: string) => void): Promise<string> {
  const baseUrl = cfg.baseUrl.trim();
  const apiKey = cfg.apiKey.trim();
  const model = cfg.model.trim();
  if (!baseUrl) throw new Error(t('请填写 Base URL'));
  if (!apiKey) throw new Error(t('请填写 API Key'));
  if (!model) throw new Error(t('请填写模型名'));
  const base = baseUrl.replace(/\/+$/, '');
  const { signal: requestSignal, cleanup } = chatSignal(AI_TIMEOUT_MS, signal);
  const post = (effort?: string) =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: aiRequestHeaders(baseUrl, apiKey),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        stream: Boolean(onDelta),
        ...(effort ? { reasoning_effort: effort } : {}),
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: requestSignal,
    });
  try {
    let res = await post(cfg.reasoningEffort);
    if (!res.ok && cfg.reasoningEffort) {
      const firstBody = await res.text().catch(() => '');
      // 部分兼容网关不认识 reasoning_effort：退回不带该参数重试一次
      if (res.status === 400 || res.status === 422) {
        res = await post(undefined);
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          throw aiHttpError(res.status, body || firstBody);
        }
      } else {
        throw aiHttpError(res.status, firstBody);
      }
    } else if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw aiHttpError(res.status, body);
    }
    if (onDelta && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let raw = '';
      let content = '';
      let sawEvent = false;
      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const chunk = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
          sawEvent = true;
          const piece = chunk.choices?.[0]?.delta?.content;
          if (piece) {
            content += piece;
            onDelta(piece);
          }
        } catch {
          // 忽略非 JSON 行
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        raw += text;
        buf += text;
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) handleLine(line);
      }
      const tail = decoder.decode();
      if (tail) {
        raw += tail;
        buf += tail;
      }
      if (buf) handleLine(buf);
      if (sawEvent) {
        if (!content) throw new Error(t('AI 返回内容为空'));
        return content;
      }
      // 服务端忽略了 stream，把已读内容当 JSON 解析
      const data = JSON.parse(raw.trim()) as { choices?: { message?: { content?: string } }[] };
      const fallback = data.choices?.[0]?.message?.content;
      if (!fallback) throw new Error(t('AI 返回内容为空'));
      onDelta(fallback);
      return fallback;
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error(t('AI 返回内容为空'));
    return content;
  } catch (err) {
    if (signal?.aborted && !(err instanceof Error && (err.message.startsWith('AI 接口返回') || err.message.startsWith(t('AI 接口返回'))))) {
      throw new DOMException('aborted', 'AbortError');
    }
    if (requestSignal.aborted && (requestSignal.reason as DOMException | undefined)?.name === 'TimeoutError') {
      throw new Error(t('AI 服务超过 2 分钟没有响应，请稍后再试'));
    }
    throw err;
  } finally {
    cleanup();
  }
}



export function applyTags(meta: Record<string, MetaEntry>, urlKey: string, tags: string[]): Record<string, MetaEntry> {
  const entry = meta[urlKey] ?? {};
  return { ...meta, [urlKey]: { ...entry, tags: mergeTags(entry.tags, tags) } };
}
