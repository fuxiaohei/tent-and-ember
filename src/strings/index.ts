/**
 * 语种选择点：`strings` 是当前语种那本字典，组件照旧 `import { strings }`，不感知语种。
 *
 * 它跟着 `lang` 走 —— 读过它的 JSX / memo 在切换时自动重算；模块顶层读一次就存下的地方
 * 拿不到后续切换，文案要在 JSX 里读。
 */
import { createSignal } from 'solid-js'
import { en, type Strings } from '@src/strings/en'
import { browserLanguages, readLang, writeLang, type Lang } from '@src/strings/lang'
import { zhCN } from '@src/strings/zh-CN'

const DICTIONARIES: Readonly<Record<Lang, Strings>> = { en, 'zh-CN': zhCN }

const [lang, setLangState] = createSignal<Lang>(readLang(browserLanguages()))

/** 当前语种的字典 */
export const strings: Strings = new Proxy(en, {
  get: (_, key) => DICTIONARIES[lang()][key as keyof Strings],
})

/** 切换语种：界面立刻换，并存进浏览器 */
export function setLang(next: Lang): void {
  setLangState(next)
  writeLang(next)
}

export { lang, type Lang }
export type { Strings }
