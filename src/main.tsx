import { render } from 'solid-js/web'
import { App } from '@src/App'
import '@src/styles/app.css'

const root = document.getElementById('root')
if (!root) throw new Error('找不到 #root 容器')

render(() => <App />, root)