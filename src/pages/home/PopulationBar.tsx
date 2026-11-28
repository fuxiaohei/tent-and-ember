/**
 * 调试栏上方的人口栏：人口 / 工作两段，纯展示。
 * 数值是整数计数（人口不会到千），不走 formatResource 的档位格式。
 */
import type { PopulationCount } from '@src/game/core/balance'
import { strings } from '@src/strings'
import { IconPeople, IconWork } from '@src/ui/icons'

interface PopulationBarProps {
  readonly count: PopulationCount
}

export function PopulationBar(props: PopulationBarProps) {
  const people = (): string => String(props.count.people)
  const work = (): string => `${props.count.working}/${props.count.jobs}`

  return (
    <div class="home_pop" role="group" aria-label={strings.population.label}>
      <span
        class="home_pop-item"
        title={strings.population.name.people}
        aria-label={strings.population.peopleAria(people())}
      >
        <span class="home_pop-icon">
          <IconPeople size={20} />
        </span>
        <span class="home_pop-value">{people()}</span>
      </span>
      <span class="home_sep" aria-hidden="true" />
      <span
        class="home_pop-item"
        title={strings.population.name.jobs}
        aria-label={strings.population.jobsAria(String(props.count.working), String(props.count.jobs))}
      >
        <span class="home_pop-icon">
          <IconWork size={20} />
        </span>
        <span class="home_pop-value home_pop-value-wide">{work()}</span>
      </span>
    </div>
  )
}
