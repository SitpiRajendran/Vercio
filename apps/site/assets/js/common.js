const readJson = (id) => JSON.parse(document.getElementById(id)?.textContent ?? 'null')

export const data = readJson('data')
export const strings = readJson('strings')
export const $ = (selector, root = document) => root.querySelector(selector)
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]

const TOLD_MS = 1800

export function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

async function copyWithFeedback(button, readText) {
  const label = (button.dataset.label ??= button.textContent)
  try {
    await navigator.clipboard.writeText(await readText())
    button.textContent = strings.copied
  } catch {
    button.textContent = strings.copyFailed
  }
  button.classList.add('told')
  setTimeout(() => {
    button.textContent = label
    button.classList.remove('told')
  }, TOLD_MS)
}

async function fetchText(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(response.statusText)
  return response.text()
}

function addCopyButtons() {
  for (const block of $$('.prose .code:not(:has(button))')) {
    const button = element('button', 'copy', strings.copy)
    button.type = 'button'
    button.dataset.copy = ''
    block.append(button)
  }
}

function closeMenusOnLeave() {
  const closeExcept = (target) => {
    for (const menu of $$('.drop[open]')) if (!menu.contains(target)) menu.open = false
  }
  document.addEventListener('click', (event) => closeExcept(event.target))
  document.addEventListener('focusin', (event) => closeExcept(event.target))
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    const menu = $('.drop[open]')
    if (!menu) return
    menu.open = false
    $('summary', menu).focus()
  })
}

function moveRailsOnScroll() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const allRails = $$('.rails')
  let queued = false

  const update = () => {
    queued = false
    for (const rails of allRails) {
      const { top, bottom, height } = rails.parentElement.getBoundingClientRect()
      if (bottom < 0 || top > innerHeight) continue
      const travelled = rails.closest('.foot') ? innerHeight - top : -top
      const progress = Math.min(Math.max(travelled / height, 0), 1)
      rails.style.setProperty('--scroll', progress.toFixed(4))
    }
  }

  const schedule = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(update)
  }
  addEventListener('scroll', schedule, { passive: true })
  addEventListener('resize', schedule, { passive: true })
  schedule()
}

if (!document.documentElement.dataset.ready) {
  document.documentElement.dataset.ready = 'true'
  addCopyButtons()
  closeMenusOnLeave()
  moveRailsOnScroll()
  document.addEventListener('click', (event) => {
    const copy = event.target.closest('[data-copy]')
    if (copy) copyWithFeedback(copy, () => $('pre', copy.closest('.code')).textContent)
    const page = event.target.closest('[data-copy-url]')
    if (page) copyWithFeedback(page, () => fetchText(page.dataset.copyUrl))
  })
}
