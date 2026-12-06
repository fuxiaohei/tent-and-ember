import { createEffect } from 'solid-js'
import { render } from 'solid-js/web'
import { StartView } from '@src/pages/start/StartView'
import { lang } from '@src/strings'
import '@src/styles/app.css'

const root = document.getElementById('root')
if (!root) throw new Error('找不到 #root 容器')

render(() => {
  // <html lang> 跟着语种走：读屏与中文字体回落都看它
  createEffect(() => {
    document.documentElement.lang = lang()
  })
  return <StartView />
}, root)
