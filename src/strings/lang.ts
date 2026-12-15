/**
 * 语种表与偏好存取：语种存在浏览器（`tent-and-ember/lang`），不入存档 —— 换台电脑读档不跟着换语言。
 */

/** 语种表：加语种 = 这里加一行 + 一份字典 */
export const LANGS = ['en', 'zh-CN'] as const

export type Lang = (typeof LANGS)[number]

/** 语种自称，不翻译：看不懂当前语言的人也找得到自己的 */
export const LANG_NAMES: Readonly<Record<Lang, string>> = {
  en: 'English',
  'zh-CN': '简体中文',
}

const LANG_KEY = 'tent-and-ember/lang'

/** 只认表里的值；缺省、坏值都是 null */
export function parseLang(raw: string | null): Lang | null {
  return LANGS.find((lang) => lang === raw) ?? null
}

/** 没存过时的缺省：按偏好顺序找第一个认得的浏览器语言，都不认得用英文 */
export function defaultLang(languages: readonly string[]): Lang {
  for (const language of languages) {
    const code = language.toLowerCase()
    if (code.startsWith('zh')) return 'zh-CN'
    if (code.startsWith('en')) return 'en'
  }
  return 'en'
}

/** 浏览器的语言偏好，按喜好排序；没有 navigator（node 测试）时是空表 */
export function browserLanguages(): readonly string[] {
  return typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])
}

/** 存过的语种；没存过、坏值、读不了（隐私模式）都退到浏览器语言。没有 window（node 测试）时不碰存储 */
export function readLang(languages: readonly string[]): Lang {
  try {
    const raw = typeof window === 'undefined' ? null : localStorage.getItem(LANG_KEY)
    return parseLang(raw) ?? defaultLang(languages)
  } catch {
    return defaultLang(languages)
  }
}

export function writeLang(lang: Lang): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // 隐私模式 / 满：偏好不落盘，本次会话照常切换
  }
}
