/**
 * 语种下拉：设置面板里用。选项是语种自称，当前语种与切换都走 `@src/strings`。
 */
import { lang, setLang, strings } from '@src/strings'
import { LANGS, LANG_NAMES, type Lang } from '@src/strings/lang'
import { Dropdown, type DropdownOption } from '@src/ui/Dropdown'
import { IconGlobe } from '@src/ui/icons'

const OPTIONS: readonly DropdownOption<Lang>[] = LANGS.map((value) => ({
  value,
  label: LANG_NAMES[value],
  icon: IconGlobe,
}))

export function LangSelect() {
  return (
    <Dropdown options={OPTIONS} value={lang()} label={strings.lang.label} onChange={setLang} />
  )
}
