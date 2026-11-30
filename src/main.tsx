import { render } from 'solid-js/web'
import { StartView } from '@src/pages/start/StartView'
import '@src/styles/app.css'

const root = document.getElementById('root')
if (!root) throw new Error('找不到 #root 容器')

render(() => <StartView />, root)
