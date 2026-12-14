import '@fontsource-variable/roboto-flex'
import './ui/tokens.css'
import './style.css'
import { startApp } from './ui/app.ts'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing #app element')
startApp(root)
