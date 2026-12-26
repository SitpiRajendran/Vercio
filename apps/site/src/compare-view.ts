import { formatDate, GITHUB, type Lang } from './config.ts'
import { esc } from './html.ts'
import { fill, ui } from './i18n.ts'
import { pathOf } from './routes.ts'
import { CHECKED_ON, COMPARE_TEXT, CRITERIA, TOOLS, type Criterion, type ToolId } from './tools.ts'

const criteria = Object.keys(CRITERIA) as Criterion[]
const everyTool = Object.keys(TOOLS) as ToolId[]
const DEFAULT_NEEDS: Criterion[] = ['compose', 'databases']

function readCell(id: ToolId, criterion: Criterion, lang: Lang) {
  const cell = TOOLS[id].cells[criterion]
  const [verdict, note] = Array.isArray(cell) ? cell : [cell]
  return { verdict, label: COMPARE_TEXT[verdict][lang], note: note?.[lang] }
}

export function table(ids: ToolId[], lang: Lang) {
  const row = (criterion: Criterion) =>
    `<tr><th scope="row">${CRITERIA[criterion][lang]}</th>${ids
      .map((id) => {
        const { verdict, label, note } = readCell(id, criterion, lang)
        return `<td><span class="verdict ${verdict}">${label}</span>${note ? `<small>${note}</small>` : ''}</td>`
      })
      .join('')}</tr>`
  return `<div class="scroll" tabindex="0"><table class="versus"><thead><tr><th scope="col">${COMPARE_TEXT.criterion[lang]}</th>${ids.map((id) => `<th scope="col">${TOOLS[id].name}</th>`).join('')}</tr></thead><tbody>${criteria.map(row).join('')}<tr><th scope="row">${COMPARE_TEXT.license[lang]}</th>${ids.map((id) => `<td>${TOOLS[id].license[lang]}</td>`).join('')}</tr></tbody></table></div>`
}

export function tableMarkdown(ids: ToolId[], lang: Lang) {
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`
  return [
    row([COMPARE_TEXT.criterion[lang], ...ids.map((id) => TOOLS[id].name)]),
    row(['---', ...ids.map(() => '---')]),
    ...criteria.map((criterion) =>
      row([
        CRITERIA[criterion][lang],
        ...ids.map((id) => {
          const { label, note } = readCell(id, criterion, lang)
          return note ? `${label} (${note})` : label
        }),
      ]),
    ),
    row([COMPARE_TEXT.license[lang], ...ids.map((id) => TOOLS[id].license[lang])]),
  ].join('\n')
}

const score = (id: ToolId, needs: Criterion[]) =>
  needs.filter((need) => readCell(id, need, 'en').verdict === 'yes').length

export function picker(lang: Lang) {
  const total = DEFAULT_NEEDS.length
  const ranked = [...everyTool].sort((a, b) => score(b, DEFAULT_NEEDS) - score(a, DEFAULT_NEEDS))
  return `<div class="picker" id="picker" data-match="${COMPARE_TEXT.match[lang]}">
<fieldset><legend>${COMPARE_TEXT.need[lang]}</legend><div class="needs">${criteria
    .map(
      (id) =>
        `<label><input type="checkbox" value="${id}"${DEFAULT_NEEDS.includes(id) ? ' checked' : ''}><span>${CRITERIA[id][lang]}</span></label>`,
    )
    .join('')}</div></fieldset>
<ol class="ranking" aria-live="polite">${ranked
    .map((id) => {
      const strengths = criteria.filter((need) => readCell(id, need, lang).verdict === 'yes')
      const points = score(id, DEFAULT_NEEDS)
      const link =
        id === 'vercio'
          ? `<a href="${pathOf('home', lang)}#install">${ui[lang].install}</a>`
          : `<a href="${pathOf(`compare/${id}`, lang)}">${COMPARE_TEXT.details[lang]}<span class="sr"> Vercio, ${TOOLS[id].name}</span></a>`
      return `<li data-has="${strengths.join(' ')}"><strong>${TOOLS[id].name}</strong><meter min="0" max="${total}" value="${points}" aria-hidden="true"></meter><span class="score">${fill(COMPARE_TEXT.match[lang], { n: points, total })}</span>${link}</li>`
    })
    .join('')}</ol>
</div>
${table(everyTool, lang)}`
}

const sourceIds = (id?: ToolId): ToolId[] =>
  id ? [id] : everyTool.filter((tool) => tool !== 'vercio')
const checkedText = (lang: Lang) =>
  fill(COMPARE_TEXT.checked[lang], { d: formatDate(CHECKED_ON, lang) })

export const sources = (
  lang: Lang,
  id?: ToolId,
) => `<aside class="sources"><h2 id="sources">${COMPARE_TEXT.sources[lang]}</h2><p>${checkedText(lang)} <a href="${GITHUB}/issues">${COMPARE_TEXT.report[lang]}</a>.</p>
${sourceIds(id)
  .map(
    (tool) =>
      `<p><strong>${TOOLS[tool].name}</strong> ${TOOLS[tool].sources.map(([label, url]) => `<a href="${esc(url)}" rel="noopener">${esc(label)}</a>`).join(', ')}</p>`,
  )
  .join('')}</aside>`

export const sourcesMarkdown = (lang: Lang, id?: ToolId) =>
  [
    `## ${COMPARE_TEXT.sources[lang]}`,
    checkedText(lang),
    ...sourceIds(id).map(
      (tool) =>
        `**${TOOLS[tool].name}**: ${TOOLS[tool].sources.map(([label, url]) => `[${label}](${url})`).join(', ')}`,
    ),
  ].join('\n\n')

export const allTools = everyTool
