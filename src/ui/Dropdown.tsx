/**
 * 自绘下拉：按钮 + 选项列表，不用系统 `<select>`。
 *
 * 开着才挂全局监听：Esc 收起自己，点外面也收起；上下键在选项间走，回车 / 空格选中。
 */
import {
  For,
  Show,
  createEffect,
  createSignal,
  on,
  onCleanup,
  type Component,
  type JSX,
} from 'solid-js'
import { IconCheck, IconChevron, type IconProps } from '@src/ui/icons'
export interface DropdownOption<T extends string> {
  readonly value: T
  readonly label: string
  readonly icon: Component<IconProps>
}

export interface DropdownProps<T extends string> {
  readonly options: readonly DropdownOption<T>[]
  readonly value: T
  /** 整条的读屏名 */
  readonly label: string
  /** 额外的类名：列表要往上开时用（`dropdown-up`） */
  readonly class?: string
  readonly onChange: (value: T) => void
}

/** 选项图标：按 option 取组件，读在 JSX 追踪处 */
function optionIcon(option: DropdownOption<string>, size: number): JSX.Element {
  const Icon = option.icon
  return <Icon size={size} />
}

export function Dropdown<T extends string>(props: DropdownProps<T>): JSX.Element {
  const [open, setOpen] = createSignal(false)
  let root: HTMLDivElement | undefined
  let toggle: HTMLButtonElement | undefined
  let list: HTMLDivElement | undefined

  /** 当前项；选项表为空时是 undefined，整条不渲染 */
  const current = (): DropdownOption<T> | undefined =>
    props.options.find((option) => option.value === props.value) ?? props.options[0]

  /** 收起并把焦点还给按钮：选项卸载后键盘用不会掉到 body 上 */
  const close = (): void => {
    setOpen(false)
    toggle?.focus()
  }

  /** 根节点的类名：额外的类名跟着来 */
  const rootClass = (): string => ['dropdown', props.class].filter(Boolean).join(' ')

  const pick = (value: T): void => {
    close()
    props.onChange(value)
  }

  createEffect(
    on(open, (isOpen) => {
      if (!isOpen) return
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          // 这条 Esc 归下拉：preventDefault 记一笔，stopPropagation 别往下传（设置面板在气泡段收 Esc）
          event.preventDefault()
          event.stopPropagation()
          close()
          return
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        // 上下键在选项之间走（焦点跟着走，回车 / 空格自然选中）
        event.preventDefault()
        const buttons = list?.querySelectorAll('button')
        if (buttons === undefined || buttons.length === 0) return
        const at = [...buttons].indexOf(document.activeElement as HTMLButtonElement)
        const step = event.key === 'ArrowDown' ? 1 : -1
        const next = at < 0 ? 0 : (at + step + buttons.length) % buttons.length
        buttons[next]?.focus()
      }
      const onPointerDown = (event: PointerEvent): void => {
        if (root === undefined || root.contains(event.target as Node)) return
        // 焦点还在选项上时才还给按钮；点页面别处不要抢焦点
        const focusInList = list?.contains(document.activeElement) ?? false
        setOpen(false)
        if (focusInList) toggle?.focus()
      }
      window.addEventListener('keydown', onKeyDown, true)
      window.addEventListener('pointerdown', onPointerDown, true)
      onCleanup(() => {
        window.removeEventListener('keydown', onKeyDown, true)
        window.removeEventListener('pointerdown', onPointerDown, true)
      })
    }),
  )

  return (
    <Show when={current()}>
      {(chosen) => (
        <div class={rootClass()} ref={root}>
          <button
            ref={toggle}
            type="button"
            class="dropdown-toggle"
            aria-haspopup="listbox"
            aria-expanded={open() ? 'true' : 'false'}
            aria-label={props.label}
            onClick={() => setOpen((value) => !value)}
          >
            {optionIcon(chosen(), 16)}
            <span>{chosen().label}</span>
            <span class="dropdown-caret" aria-hidden="true">
              <IconChevron size={14} />
            </span>
          </button>
          <Show when={open()}>
            <div class="dropdown-list" role="listbox" aria-label={props.label} ref={list}>
              <For each={props.options}>
                {(option) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={option.value === props.value ? 'true' : 'false'}
                    class="dropdown-option"
                    onClick={() => pick(option.value)}
                  >
                    {optionIcon(option, 16)}
                    <span>{option.label}</span>
                    <Show when={option.value === props.value}>
                      <span class="dropdown-check" aria-hidden="true">
                        <IconCheck size={14} />
                      </span>
                    </Show>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
      )}
    </Show>
  )
}
