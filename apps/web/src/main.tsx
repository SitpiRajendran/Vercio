import { createRoot } from 'react-dom/client'
import { loadLanguage } from '@/lib/i18n'

const root = document.getElementById('root')
if (!root) throw new Error('#root introuvable')

await loadLanguage()
const { App } = await import('./app')
createRoot(root).render(<App />)
