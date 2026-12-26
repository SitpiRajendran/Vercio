import { $, $$ } from './common.js'

const filters = $('#filters')

filters.hidden = false
filters.addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]')
  if (!button) return
  const kind = button.dataset.filter
  for (const other of $$('button', filters)) {
    other.setAttribute('aria-pressed', String(other === button))
  }
  for (const release of $$('.release')) {
    const groups = $$('[data-kind]', release)
    for (const group of groups) group.hidden = Boolean(kind) && group.dataset.kind !== kind
    release.hidden = groups.every((group) => group.hidden)
  }
})
