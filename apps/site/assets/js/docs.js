import { $, element } from './common.js'

const MAX_HITS = 8
const MIN_LETTERS = 2
const simplify = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

function startSearch() {
  const input = $('#search')
  const hits = $('#hits')
  const groups = $('.side-groups')
  let loading

  const load = () => {
    loading ??= fetch(input.dataset.index)
      .then((response) => response.json())
      .then((entries) =>
        entries.map((entry) => ({
          ...entry,
          name: simplify(`${entry.title} ${entry.heading}`),
          body: simplify(entry.text),
        })),
      )
    return loading
  }

  const score = ({ name, body }, words) => {
    if (!words.every((word) => name.includes(word) || body.includes(word))) return 0
    return 1 + words.filter((word) => name.includes(word)).length * 10
  }

  const toItem = ({ title, heading, url }) => {
    const item = element('li')
    const link = element('a')
    link.href = url
    link.append(element('strong', '', heading || title))
    if (heading) link.append(title)
    item.append(link)
    return item
  }

  async function search() {
    const query = simplify(input.value.trim())
    const active = query.length >= MIN_LETTERS
    hits.hidden = !active
    groups.hidden = active
    if (!active) return
    const words = query.split(/\s+/)
    const entries = await load()
    if (simplify(input.value.trim()) !== query) return
    const found = entries
      .map((entry) => ({ entry, points: score(entry, words) }))
      .filter(({ points }) => points > 0)
      .sort((a, b) => b.points - a.points)
      .slice(0, MAX_HITS)
      .map(({ entry }) => toItem(entry))
    const empty = element('li')
    empty.append(element('p', '', hits.dataset.empty))
    hits.replaceChildren(...(found.length ? found : [empty]))
  }

  input.addEventListener('focus', load, { once: true })
  input.addEventListener('input', search)
}

function foldMenuOnPhones() {
  const narrow = matchMedia('(max-width: 960px)')
  const update = () => {
    $('.side-groups').open = !narrow.matches
  }
  narrow.addEventListener('change', update)
  update()
}

function startBuilder() {
  const root = $('#builder')
  if (!root) return
  const image = $('#image')
  const port = $('#port')
  const isOn = (id) => $(`#${id}`).checked

  function draw() {
    port.value = port.value.replace(/\D/g, '').slice(0, 5)
    const inner = port.value || '3000'
    const lines = [
      'services:',
      '  web:',
      `    image: ${image.value.trim() || 'ghcr.io/acme/site:latest'}`,
      `    ports: ['127.0.0.1:8080:${inner}']`,
      '    environment:',
      '      DATABASE_URL: ${DATABASE_URL}',
      ...(isOn('data-volume') ? ['    volumes:', '      - data:/app/data'] : []),
      ...(isOn('health')
        ? [
            '    healthcheck:',
            `      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:${inner}/health']`,
            '      interval: 10s',
            '      retries: 5',
          ]
        : []),
      ...(isOn('redis') ? ['  redis:', '    image: redis:7'] : []),
      ...(isOn('data-volume') ? ['', 'volumes:', '  data:'] : []),
    ]
    $('#compose').textContent = lines.join('\n')
    $('#no-health').hidden = isOn('health')
  }

  root.addEventListener('input', draw)
  root.hidden = false
  draw()
}

startSearch()
foldMenuOnPhones()
startBuilder()
