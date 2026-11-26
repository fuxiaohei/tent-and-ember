import '@src/styles/app.css'
import './assets.css'
import { render } from 'solid-js/web'
import { AssetsView } from '@src/pages/assets/AssetsView'

const root = document.getElementById('root')
if (!root) throw new Error('#root not found')

render(() => <AssetsView />, root)
