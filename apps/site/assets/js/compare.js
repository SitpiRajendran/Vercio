import { $, $$ } from './common.js'

const root = $('#picker')
const list = $('.ranking', root)
const items = $$('li', list)

root.addEventListener('change', () => {
  const needs = $$('input:checked', root).map(({ value }) => value)
  const matches = (item) => {
    const strengths = item.dataset.has.split(' ')
    return needs.filter((need) => strengths.includes(need)).length
  }
  for (const item of items) {
    const meter = $('meter', item)
    meter.max = Math.max(needs.length, 1)
    meter.value = matches(item)
    $('.score', item).textContent = root.dataset.match
      .replace('{n}', matches(item))
      .replace('{total}', needs.length)
  }
  const reorder = () => list.append(...items.toSorted((a, b) => matches(b) - matches(a)))
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (document.startViewTransition && !calm) document.startViewTransition(reorder)
  else reorder()
})
