import { $, $$, clamp, data as t, element, followScroll } from './common.js'

const SHOPS = [
  { message: 'feat: yellow mug', name: 'Mug Citron', color: 'yellow' },
  { message: 'feat: coral mug', name: 'Mug Corail', color: 'coral' },
  { message: 'feat: violet mug', name: 'Mug Iris', color: 'violet' },
  { message: 'feat: mint mug', name: 'Mug Menthe', color: 'mint' },
]
const STEP_MS = 850
const VISIBLE_VERSIONS = 3
const VISIBLE_LOGS = 4
const LAST_STAGE = 4
const READING_START = 0.85
const READING_END = 0.6

const calm = matchMedia('(prefers-reduced-motion: reduce)')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, calm.matches ? 0 : ms))

function startSimulator() {
  const root = $('#sim')
  const push = $('[data-push]', root)
  const bug = $('[data-bug]', root)
  const log = $('.log', root)
  const status = $('.sim-status', root)
  const shop = $('.shop', root)
  const state = { busy: false, stage: LAST_STAGE, failed: false, live: 0, next: 1 }
  let versions = [{ id: 0, shop: SHOPS[0] }]

  const setBug = (on) => bug.setAttribute('aria-checked', String(on))
  const hasBug = () => bug.getAttribute('aria-checked') === 'true'

  function trimVersions() {
    const kept = versions.slice(0, VISIBLE_VERSIONS)
    if (!kept.some(({ id }) => id === state.live)) {
      kept[VISIBLE_VERSIONS - 1] = versions.find(({ id }) => id === state.live)
    }
    versions = kept
  }

  function versionStatus({ id, bad }) {
    if (id === state.live) return element('strong', 'ok', t.live)
    if (bad) return element('strong', 'bad', t.fail)
    const button = element('button', '', t.back)
    button.type = 'button'
    button.disabled = state.busy
    button.addEventListener('click', () => goBack(id))
    return button
  }

  function draw() {
    const { busy, stage, failed, live } = state
    push.disabled = busy
    bug.disabled = busy
    push.textContent = busy ? t.busy : t.push
    $$('.steps li', root).forEach((step, index) => {
      const isLast = index === LAST_STAGE - 1
      if (failed && isLast) step.className = 'lost'
      else if (stage === LAST_STAGE) step.className = 'done'
      else if (index < stage) step.className = 'full'
      else step.className = busy && index === stage ? 'doing' : ''
    })
    const current = versions.find(({ id }) => id === live).shop
    const starting = busy && stage === LAST_STAGE - 1
    shop.className = `shop ${current.color}${starting ? ' starting' : ''}`
    $('.shop-name', shop).textContent = current.name
    $('.shop-wait', shop).hidden = !starting
    $('.versions', root).replaceChildren(
      ...versions.map((version) => {
        const row = element('li')
        row.append(
          element('span', `swatch ${version.shop.color}`),
          element('span', 'mono grow', version.shop.message),
          versionStatus(version),
        )
        return row
      }),
    )
  }

  async function play(script) {
    log.replaceChildren()
    for (const [text, tone, change] of script) {
      Object.assign(state, change)
      log.append(element('div', tone, text))
      status.textContent = state.failed && text !== t.l4 ? `${t.l4}. ${text}.` : `${text}.`
      status.classList.toggle('bad', state.failed)
      if (log.children.length > VISIBLE_LOGS) log.firstElementChild.remove()
      draw()
      await wait(STEP_MS)
    }
    state.busy = false
    draw()
  }

  async function deploy() {
    const broken = hasBug()
    const id = state.next++
    versions = [{ id, shop: SHOPS[id % SHOPS.length], bad: broken }, ...versions]
    trimVersions()
    Object.assign(state, { busy: true, failed: false, stage: 0 })
    const start = [
      [t.l0, '', { stage: 1 }],
      [t.l1, '', { stage: 2 }],
      [t.l2, '', { stage: 3 }],
    ]
    const end = broken
      ? [
          [t.l4, 'bad', { failed: true }],
          [t.l5, '', {}],
          [t.l6, 'ok', { busy: false }],
        ]
      : [[t.l3, 'ok', { stage: LAST_STAGE, busy: false, live: id }]]
    await play([...start, ...end])
    if (broken) setBug(false)
  }

  function goBack(id) {
    if (state.busy) return
    Object.assign(state, { busy: true, failed: false, stage: 2 })
    play([
      [t.l2, '', { stage: 3 }],
      [t.l3, 'ok', { stage: LAST_STAGE, busy: false, live: id }],
    ])
  }

  push.addEventListener('click', deploy)
  bug.addEventListener('click', () => setBug(!hasBug()))
}

function startPorts() {
  const root = $('#ports')
  root.addEventListener('click', (event) => {
    const port = event.target.closest('.port')
    if (!port) return
    const open = port.getAttribute('aria-checked') !== 'true'
    port.setAttribute('aria-checked', String(open))
    $('.state', port).textContent = open ? t.all : t.loc
    const count = $$('.port[aria-checked="true"]', root).length
    $('.count', root).textContent = [t.o0, t.o1][count] ?? t.on.replace('{n}', count)
  })
}

function startBackups() {
  const root = $('#backups')
  const range = $('#when')
  const button = $('[data-restore]', root)
  range.addEventListener('input', () => {
    const daysAgo = Number(range.max) - Number(range.value)
    $$('.bars span', root).forEach((bar, index) =>
      bar.classList.toggle('on', index === Number(range.value)),
    )
    $('[data-when]', root).textContent = [t.now, t.d1][daysAgo] ?? t.dn.replace('{n}', daysAgo)
    button.textContent = t.restore
  })
  button.addEventListener('click', () => {
    button.textContent = t.restored
  })
}

function startUpdate() {
  const button = $('[data-update]')
  button.addEventListener('click', async () => {
    button.disabled = true
    button.textContent = t.upg
    await wait(1400)
    $('.pg').textContent = '17.7'
    button.textContent = t.done
  })
}

function startScan() {
  const button = $('[data-scan]')
  const results = $$('#scan .result')
  button.addEventListener('click', async () => {
    button.disabled = true
    button.textContent = t.scanning
    for (const result of results) {
      result.className = 'result waiting'
      result.textContent = t.wait2
    }
    for (const result of results) {
      await wait(800)
      const { fix } = result.dataset
      result.className = `result ${fix ? 'warn' : 'ok'}`
      result.textContent = fix ? t.fix.replace('{v}', fix) : t.clean
    }
    button.disabled = false
    button.textContent = t.scan
  })
}

function startInstall() {
  const root = $('#install')
  const tabs = $$('[data-step]', root)
  const panels = $$('.step-panel', root)
  const show = (step) => {
    tabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(index === step)))
    panels.forEach((panel, index) => {
      panel.hidden = index !== step
    })
  }
  tabs.forEach((tab, index) => tab.addEventListener('click', () => show(index)))
  $('.tabs', root).hidden = false
  root.classList.add('tabbed')
  show(0)

  const tools = $$('[data-tool]', root)
  for (const tool of tools) {
    tool.addEventListener('click', () => {
      for (const other of tools) other.setAttribute('aria-pressed', String(other === tool))
      for (const code of $$('[data-tool-code]', root)) {
        code.hidden = code.dataset.toolCode !== tool.dataset.tool
      }
    })
  }
  const domain = $('#domain')
  domain.addEventListener('input', () => {
    $('[data-domain]', root).textContent = domain.value.trim() || 'vercio.example.com'
  })
}

function inkWordsOnScroll() {
  const text = $('.also')
  const words = text.textContent.split(' ').map((word) => element('span', '', word))
  text.replaceChildren(...words.flatMap((word) => [word, ' ']))
  followScroll(() => {
    const { top, bottom } = text.getBoundingClientRect()
    const start = innerHeight * READING_START
    const distance = start - innerHeight * READING_END + bottom - top
    const inked = Math.round(clamp((start - top) / distance) * words.length)
    words.forEach((word, index) => word.classList.toggle('unread', index >= inked))
  })
}

startSimulator()
startPorts()
startBackups()
startUpdate()
startScan()
startInstall()
inkWordsOnScroll()
