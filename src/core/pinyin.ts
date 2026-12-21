/**
 * 拼音首字母：无词库依赖，用 Intl.Collator('zh...co-pinyin') 对汉字与 23 个声母边界字比较求首字母。
 * 仅用于搜索辅助匹配；取不到排序规则时返回只含 ASCII 字母的结果。
 */
const BOUNDS = '阿八擦搭蛾发噶哈击咖垃妈拿哦趴七然撒他挖昔压匝'.split('');
const LETTERS = 'abcdefghjklmnopqrstwxyz';
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
const LETTER = /^[a-z]+$/;

let collator: Intl.Collator | null | undefined;
function getCollator(): Intl.Collator | null {
  if (collator !== undefined) return collator;
  try {
    collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
  } catch {
    try {
      collator = new Intl.Collator('zh');
    } catch {
      collator = null;
    }
  }
  return collator;
}

const charCache = new Map<string, string>();
const titleCache = new Map<string, string>();

export function pinyinInitial(ch: string): string {
  if (!HAN.test(ch)) return '';
  const hit = charCache.get(ch);
  if (hit !== undefined) return hit;
  const c = getCollator();
  if (!c) return '';
  let out = '';
  for (let i = 0; i < BOUNDS.length; i++) {
    if (c.compare(ch, BOUNDS[i]) >= 0) out = LETTERS[i];
    else break;
  }
  charCache.set(ch, out);
  return out;
}

export function isHan(ch: string): boolean {
  return HAN.test(ch);
}

export function pinyinInitials(text: string): string {
  const hit = titleCache.get(text);
  if (hit !== undefined) return hit;
  let out = '';
  for (const ch of text) {
    if (HAN.test(ch)) out += pinyinInitial(ch);
    else if (/[a-z0-9]/i.test(ch)) out += ch.toLowerCase();
  }
  if (titleCache.size > 20_000) titleCache.clear();
  titleCache.set(text, out);
  return out;
}

export function isPinyinQuery(needle: string): boolean {
  return needle.length >= 2 && LETTER.test(needle);
}
