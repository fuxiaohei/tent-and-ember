import '@src/styles/app.css'
import './bench.css'
import { render } from 'solid-js/web'
import { BenchView } from '@src/pages/bench/BenchView'

const root = document.getElementById('root')
if (!root) throw new Error('#root not found')

render(() => <BenchView />, root)
