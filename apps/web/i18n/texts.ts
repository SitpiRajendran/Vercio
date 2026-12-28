import ts from 'typescript'

export interface TextEdit {
  start: number
  end: number
  text: string
}

export interface SourceText {
  key: string
  line: number
  edits: (translate: string) => TextEdit[]
}

const PLAIN_IDENTIFIER = /^[a-z0-9_.:/@#-]*$/
const FRENCH = /[àâçéèêëîïôùûœÀÂÇÉÈÊËÎÏÔÙÛŒ’«»]|^[A-Z][a-z]+( |$)/
const FRENCH_PUNCTUATION = /[«»]|\s[:;?!]/
const WORD = /[A-Za-zÀ-ÿ]{2}/
const TECHNICAL_ATTRIBUTES = new Set(['className', 'id', 'htmlFor', 'key', 'to', 'href', 'type'])
const COMPARISONS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
])

const ENTITIES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&apos;': "'",
  '&quot;': '"',
  '&nbsp;': '\u00a0',
  '&amp;': '&',
}

function decodeEntities(text: string): string {
  return text.replace(/&[a-z]+;/g, (entity) => ENTITIES[entity] ?? entity)
}

const STYLE_CLASSES = /(^| )(hover|aria-invalid):/

export function looksFrench(key: string): boolean {
  if (STYLE_CLASSES.test(key)) return false
  return FRENCH.test(key) || / [a-z]+ /.test(key)
}

/** Textes affichables d'un fichier source, avec le remplacement qui les branche au dictionnaire. */
export function sourceTexts(fileName: string, code: string): SourceText[] {
  const source = ts.createSourceFile(
    fileName,
    code,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const found: SourceText[] = []
  const add = (node: ts.Node, key: string, edits: SourceText['edits']) =>
    found.push({
      key,
      edits,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
    })

  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) || ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
    if (ts.isJsxAttribute(node) && TECHNICAL_ATTRIBUTES.has(node.name.getText(source))) return
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'cn') return
    if (ts.isJsxText(node)) {
      const [start, end] = textBounds(node.text)
      const key = decodeEntities(node.text.slice(start, end).replace(/\s*\n\s*/g, ' '))
      if (WORD.test(key) || FRENCH_PUNCTUATION.test(key)) {
        add(node, key, (translate) => [
          {
            start: node.pos + start,
            end: node.pos + end,
            text: `{${translate}(${JSON.stringify(key)})}`,
          },
        ])
      }
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (isDisplayed(node)) {
        const wrap = ts.isJsxAttribute(node.parent)
        add(node, node.text, (translate) => {
          const call = `${translate}(${JSON.stringify(node.text)})`
          return [{ start: node.getStart(source), end: node.end, text: wrap ? `{${call}}` : call }]
        })
      }
    } else if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
      const key = node.templateSpans.reduce(
        (text, span, index) => `${text}{${index}}${span.literal.text}`,
        node.head.text,
      )
      if (WORD.test(key)) {
        add(node, key, (translate) => [
          {
            start: node.head.getStart(source),
            end: node.head.end,
            text: `${translate}(${JSON.stringify(key)}, (`,
          },
          ...node.templateSpans.map((span, index) => ({
            start: span.literal.getStart(source),
            end: span.literal.end,
            text: index === node.templateSpans.length - 1 ? '))' : '), (',
          })),
        ])
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/**
 * Le français met une espace à l'intérieur des guillemets et avant « : ; ? ! », pas l'anglais :
 * elle fait alors partie du texte à traduire.
 */
function textBounds(raw: string): [start: number, end: number] {
  let start = raw.length - raw.trimStart().length
  let end = raw.trimEnd().length
  if (start >= end) return [0, 0]
  if (/[»:;?!]/.test(raw[start]!) && !raw.slice(0, start).includes('\n')) start = 0
  if (raw[end - 1] === '«' && !raw.slice(end).includes('\n')) end = raw.length
  return [start, end]
}

function isDisplayed(node: ts.StringLiteralLike): boolean {
  if (!WORD.test(node.text) || PLAIN_IDENTIFIER.test(node.text)) return false
  const { parent } = node
  if (ts.isBinaryExpression(parent) && COMPARISONS.has(parent.operatorToken.kind)) return false
  if (ts.isCaseClause(parent) || ts.isElementAccessExpression(parent)) return false
  if (ts.isTaggedTemplateExpression(parent)) return false
  return !(ts.isPropertyAssignment(parent) && parent.name === node)
}
