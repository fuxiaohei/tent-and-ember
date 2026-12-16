import '@src/styles/app.css'
import './rescard.css'
import { render } from 'solid-js/web'
import { ResCardView } from '@src/pages/rescard/ResCardView'

const root = document.getElementById('root')
if (root) render(() => <ResCardView />, root)
