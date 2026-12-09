/**
 * 调试栏上方的人口栏：经验 / 人口 / 工作三段，纯展示。
 * 人口与工作是整数计数（不会到千），不走 formatResource 的档位格式。
 */
import type { PopulationCount } from '@src/game/core/balance'
import type { ExperienceView } from '@src/game/core/experience'
import { Show } from 'solid-js'
import { strings } from '@src/strings'
import { IconExperience, IconPeople, IconWork } from '@src/ui/icons'

interface PopulationBarProps {
  readonly count: PopulationCount
  readonly experience: ExperienceView
}

export function PopulationBar(props: PopulationBarProps) {
  const people = (): string => String(props.count.people)
  const work = (): string => `${props.count.working}/${props.count.jobs}`
  const xp = (): string => `${props.experience.value} / ${props.experience.cap}`
  /** 条满宽 = 总最大值，刻度与压暗区按当前上限 */
  const pct = (value: number): string => `${(value / props.experience.max) * 100}%`

  return (
    <div class="home_pop" role="group" aria-label={strings.population.group}>
      <span
        class="home_pop-item"
        title={strings.experience.hint(
          String(props.experience.value),
          String(props.experience.cap),
          String(props.experience.max),
        )}
        aria-label={strings.experience.aria(
          String(props.experience.value),
          String(props.experience.cap),
          String(props.experience.max),
        )}
      >
        <span class="home_pop-icon">
          <IconExperience size={20} />
        </span>
        <Show when={props.experience.age >= 2}>
          <span class="home_pop-age">
            {props.experience.age >= 3 ? strings.experience.age3 : strings.experience.age2}
          </span>
        </Show>
        <span class="home_xp-track" aria-hidden="true">
          <span class="home_xp-fill" style={{ width: pct(props.experience.value) }} />
          <span class="home_xp-dim" style={{ left: pct(props.experience.cap) }} />
          <span class="home_xp-cap" style={{ left: pct(props.experience.cap) }} />
        </span>
        <span class="home_pop-value home_pop-value-xp">{xp()}</span>
      </span>
      <span class="home_sep" aria-hidden="true" />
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
