import { render } from 'solid-js/web'
import { MapView } from '@src/pages/map/MapView'
import '@src/styles/app.css'
import '@src/pages/map/map.css'

const root = document.getElementById('root')
if (root) render(() => <MapView />, root)
