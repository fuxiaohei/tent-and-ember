/**
 * 鱼回补：鱼汛 / 鱼荒调整回补步长。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { OMEN_FISH_BOOM, OMEN_FISH_FAMINE } from '@src/game/core/balance'
import { recoverFish } from '@src/game/core/hex/fish'
import { Fish, Grid, Time } from '@src/game/world/schema'
import { activeOmenOf } from './omen'

/**
 * 鱼回补：每 2 游戏小时 +1 到 cap。数学在 `core/hex/fish.ts` 的 `recoverFish`，
 * 一轮没变化就原样交回、不写资源。鱼汛 / 鱼荒那季换回补步长。
 */
export const fishRecovery = System(
  'Game/FishRecovery',
  {
    resources: { fish: writeResource(Fish), grid: readResource(Grid), time: readResource(Time) },
  },
  ({ resources }) => {
    const stocks = resources.fish.get()
    const now = resources.time.get().seconds
    const omen = activeOmenOf(resources.grid.get().seed, now)
    const rate =
      omen === 'fish-boom' ? OMEN_FISH_BOOM : omen === 'fish-famine' ? OMEN_FISH_FAMINE : 1
    const next = recoverFish(stocks, now, rate)
    if (next !== stocks) resources.fish.set(next)
  },
)
