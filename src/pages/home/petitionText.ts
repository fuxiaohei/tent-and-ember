/**
 * 愿望的读数文案：目标条第二行、名片「想要」行与三条 toast 共用一份措辞。
 */
import type { PetitionWish } from '@src/game/core/petition'
import { strings } from '@src/strings'

/** 愿望的短文案：`building` 那条直接用建筑名，如「熏鱼坊」 */
export function wishText(wish: PetitionWish): string {
  return strings.petition.wish(
    wish.kind,
    wish.building === undefined ? '' : strings.assets.buildings[wish.building],
  )
}
