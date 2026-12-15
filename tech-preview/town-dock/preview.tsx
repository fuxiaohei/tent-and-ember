/**
 * TownDock 假数据预览：只摆面板，不接世界。左：暖冬 + 花费够；中：严冬 + 缺额；右：倒春寒 + AGE I。
 */
import { render } from 'solid-js/web'
import { gameSecondsOf } from '@src/game/core/gameTime'
import type { OmenView } from '@src/game/world/gameWorld'
import { TownDock } from '@src/pages/home/TownDock'
import { setLang } from '@src/strings'
import '@src/styles/app.css'

setLang('zh-CN')

const stock = {
  food: 1300,
  fish: 1150,
  'smoked-fish': 70,
  wood: 264,
  stone: 88,
  plank: 12,
  coin: 42,
}
const town = {
  daily: { meals: 64, wood: 26, stone: 13 },
  winterDays: 5,
  winter: { meals: 320, wood: 465, stone: 65 },
}
const festival = {
  id: 'harvest' as const,
  at: gameSecondsOf(1, 'autumn', 4, 18),
  confirmed: false,
  open: true,
  result: null,
  holding: false,
}
const omenWarm: OmenView = { id: 'warm-winter', season: 'winter', active: true }
const omenHarsh: OmenView = { id: 'harsh-winter', season: 'winter', active: true }
const omenSpring: OmenView = { id: 'cold-spring', season: 'spring', active: false }

const noop = (): void => {}
const panelStyle = {
  position: 'relative',
  width: '420px',
  display: 'flex',
  'flex-direction': 'column',
  gap: '12px',
  padding: '24px',
} as const

const Panel = (props: { omen: OmenView; stock: typeof stock; age: number }) => (
  <div style={panelStyle}>
    <TownDock
      open
      age={props.age}
      choices={['food', 'fish', 'smoked-fish']}
      stock={props.stock}
      town={town}
      omen={props.omen}
      festival={festival}
      people={32}
      onToggle={noop}
      onConfirm={noop}
      onOpen={noop}
    />
  </div>
)

render(
  () => (
    <div
      style={{
        display: 'flex',
        'align-items': 'flex-end',
        background: '#eaeaea',
        'min-height': '100vh',
      }}
    >
      <Panel omen={omenWarm} stock={stock} age={2} />
      <Panel omen={omenHarsh} stock={{ ...stock, wood: 8, coin: 2 }} age={2} />
      <Panel omen={omenSpring} stock={stock} age={1} />
    </div>
  ),
  document.getElementById('root')!,
)
