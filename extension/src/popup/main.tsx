// Popup entry. The stylesheet (popup.css) comes in through index.html.
// The same page also opens in a tab on the extension's first load (`?welcome=1`): it is then centered. With
// `?update=1` it is the extension's update page (update-page.tsx).
import { render } from 'preact'
import { isUpdateSurface } from '../background/update'
import { isWelcomeSurface } from '../background/welcome'
import { App } from './App'
import { UpdatePage } from './update-page'

const update = isUpdateSurface(location.search)
if (isWelcomeSurface(location.search) || update) document.documentElement.dataset.surface = 'tab'
const root = document.getElementById('app')
if (root) render(update ? <UpdatePage go={new URLSearchParams(location.search).get('go') === '1'} /> : <App />, root)
