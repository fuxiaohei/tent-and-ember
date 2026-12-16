/**
 * 资源卡样式展示：固定存量与趋势，AGE I/II 两行与 AGE III 三行上下对照。
 * 纯展示页，不进游戏世界。
 */
import { ResourceCard } from '@src/pages/home/ResourceCard'
import {
  kindsTable,
  type ResourceKind,
  type ResourceStock,
  type ResourceTrend,
  type TrendStates,
} from '@src/game/core/resources'
import { strings } from '@src/strings'

const VALUES: Readonly<Record<ResourceKind, number>> = {
  wood: 65,
  stone: 40,
  food: 120,
  fish: 12,
  plank: 24,
  'smoked-fish': 8,
  coin: 350,
  clay: 30,
  brick: 16,
  metal: 12,
  tools: 6,
}

const DIRECTIONS: Readonly<Record<ResourceKind, ResourceTrend>> = {
  wood: 'up',
  stone: 'flat',
  food: 'down',
  fish: 'flat',
  plank: 'up',
  'smoked-fish': 'flat',
  coin: 'up',
  clay: 'up',
  brick: 'flat',
  metal: 'down',
  tools: 'flat',
}

const STOCK: ResourceStock = kindsTable((kind) => VALUES[kind])
const TRENDS: TrendStates = kindsTable((kind) => DIRECTIONS[kind])

export function ResCardView() {
  return (
    <main class="rescard_page">
      <h1 class="rescard_title">{strings.resources.label}</h1>
      <section class="rescard_case">
        <h2 class="rescard_case-title">AGE I / II</h2>
        <ResourceCard stock={STOCK} trends={TRENDS} age={2} />
      </section>
      <section class="rescard_case">
        <h2 class="rescard_case-title">AGE III</h2>
        <ResourceCard stock={STOCK} trends={TRENDS} age={3} />
      </section>
    </main>
  )
}
