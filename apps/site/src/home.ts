import { rails } from './brand.ts'
import { latest } from './changelog.ts'
import { formatDate, GITHUB, SITE_URL, type Lang } from './config.ts'
import { esc } from './html.ts'
import { homeText, ui } from './i18n.ts'
import { event, HOME_DESCRIPTION, HOME_TITLE, type Page } from './layout.ts'
import { pathOf, urlOf } from './routes.ts'

const RAW = 'https://raw.githubusercontent.com/SitpiRajendran/Vercio/main/'
const INSTALL = {
  curl: `mkdir vercio && cd vercio
curl -fsSLO ${RAW}docker-compose.yml
curl -fsSLO ${RAW}install.sh
sh install.sh`,
  wget: `mkdir vercio && cd vercio
wget ${RAW}docker-compose.yml
wget ${RAW}install.sh
sh install.sh`,
  Docker: `mkdir vercio && cd vercio
docker run --rm -v "$PWD:/w" -w /w alpine:3.20 wget \\
  ${RAW}docker-compose.yml \\
  ${RAW}install.sh
sh install.sh`,
}
const NGINX = `map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    server_name <span data-domain>vercio.example.com</span>;
    # listen 443 ssl; …

    location / {
        proxy_pass http://127.0.0.1:9000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;
    }
}`
const PORTS = [
  { port: 443, service: 'web', project: 'Boutique', open: true },
  { port: 8081, service: 'api', project: 'Blog', open: true },
  { port: 5432, service: 'db', project: 'Boutique', open: false },
]
const IMAGES = [
  ['boutique/web:latest', ''],
  ['postgres:17', ''],
  ['blog/api:latest', '2.4.1'],
] as const
const BACKUPS = 14
const QUESTIONS = [1, 2, 3, 4, 5]

const mug = `<svg class="mug" viewBox="0 0 260 220" role="img" aria-label="Mug"><ellipse cx="118" cy="200" rx="92" ry="11" fill="#0a1216" fill-opacity=".16"/><path class="mug-line" d="M186 74h18a34 34 0 0 1 0 82h-22" fill="none" stroke-width="18" stroke-linecap="round"/><path class="mug-fill" d="M38 40h156v116a42 42 0 0 1-42 42H80a42 42 0 0 1-42-42Z"/><path d="M160 40h34v116a42 42 0 0 1-42 42h-20c18-6 28-22 28-42Z" fill="#0a1216" fill-opacity=".14"/><ellipse class="mug-fill" cx="116" cy="40" rx="78" ry="14"/><ellipse cx="116" cy="41" rx="66" ry="9.5" fill="#3a2016"/><path d="M58 66v84" stroke="#fff" stroke-opacity=".45" stroke-width="9" stroke-linecap="round"/></svg>`
const plus = `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3v16M3 11h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`

const simulator = (t: Record<string, string>) => `<div class="sim" id="sim">
<div class="sim-panel">
<div class="sim-controls"><button type="button" class="btn" data-push>${t.push}</button><button type="button" class="switch" role="switch" aria-checked="false" data-bug>${t.bug}<span class="track"></span></button></div>
<ol class="steps">${[t.s1, t.s2, t.s3, t.s4].map((name) => `<li class="done"><span class="gauge"><span></span></span><span class="step-name">${name}</span></li>`).join('')}</ol>
<div class="log" role="log" aria-label="Log"><div>${t.ready}</div></div>
<p class="sim-status" role="status">${t.ready}</p>
<div class="history"><h2 class="small-title">${t.hist}</h2><ul class="versions"><li><span class="swatch yellow"></span><span class="mono grow">feat: yellow mug</span><strong class="ok">${t.live}</strong></li></ul></div>
</div>
<div class="shop yellow"><div class="shop-bar"><span class="dot"></span>boutique.example.com</div><div class="shop-body">${mug}<div class="shop-name">Mug Citron</div><div class="shop-price">18 €</div></div><div class="shop-wait" hidden>${t.wait}</div></div>
</div>`

const ports = (t: Record<string, string>) => `<article class="tile wide night" id="ports">
<div class="tile-head"><div><h3>${t.ph}</h3><p>${t.pp}</p></div><strong class="count" aria-live="polite">${t.on!.replace('{n}', '2')}</strong></div>
${PORTS.map(
  ({ port, service, project, open }) => `<div class="route">
<button type="button" class="port" role="switch" aria-checked="${open}" aria-label="Port ${port}, ${t.all}"><span class="mono">:${port}</span><span class="state">${open ? t.all : t.loc}</span></button>
<svg class="wire" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="5" x2="100" y2="5" stroke-width="4" vector-effect="non-scaling-stroke"/></svg>
<div class="service"><strong>${service}</strong><span>${project}</span></div></div>`,
).join('\n')}
</article>`

const backups = (t: Record<string, string>) => `<article class="tile lagoon" id="backups">
<h3>${t.bh}</h3><p>${t.bp}</p>
<div class="tile-end"><div class="bars" aria-hidden="true">${Array.from({ length: BACKUPS }, (_, index) => `<span${index === BACKUPS - 1 ? ' class="on"' : ''}></span>`).join('')}</div>
<label class="sr" for="when">${t.bl}</label><input id="when" type="range" min="0" max="${BACKUPS - 1}" value="${BACKUPS - 1}">
<div class="row"><strong aria-live="polite" data-when>${t.now}</strong><button type="button" class="btn" data-restore>${t.restore}</button></div></div>
</article>`

const updates = (t: Record<string, string>) => `<article class="tile pale" id="updates">
<h3>${t.uh}</h3><p>${t.up}</p>
<div class="tile-end"><div class="pg" aria-live="polite">17.6 → 17.7</div><button type="button" class="btn" data-update>${t.upd}</button></div>
</article>`

const scan = (t: Record<string, string>) => `<article class="tile wide grey" id="scan">
<div class="tile-head"><div><h3>${t.sh}</h3><p>${t.sp}</p></div><button type="button" class="btn" data-scan>${t.scan}</button></div>
<ul class="images">${IMAGES.map(([name, fix]) => `<li><span class="mono">${name}</span><span class="result ${fix ? 'warn' : 'ok'}" data-fix="${fix}">${fix ? t.fix!.replace('{v}', fix) : t.clean}</span></li>`).join('')}</ul>
</article>`

const codeBlock = (code: string, copy: string, tool: string) =>
  `<div class="code"><pre tabindex="0"><code>${code}</code></pre><button type="button" class="btn lite" data-copy ${event('copy-install', { tool })}>${copy}</button></div>`

const install = (t: Record<string, string>, lang: Lang) => {
  const steps = [
    `<div class="chips" data-tools>${Object.keys(INSTALL)
      .map(
        (name, index) =>
          `<button type="button" aria-pressed="${index === 0}" data-tool="${name}">${name}</button>`,
      )
      .join('')}</div>
${Object.entries(INSTALL)
  .map(
    ([name, code], index) =>
      `<div data-tool-code="${name}"${index ? ' hidden' : ''}>${codeBlock(esc(code), t.copy!, name)}</div>`,
  )
  .join('')}`,
    `<label class="field-label" for="domain">${t.dom}</label><input class="field" id="domain" type="text" value="vercio.example.com" spellcheck="false" autocomplete="off">${codeBlock(NGINX, t.copy!, 'nginx')}`,
    codeBlock('grep VERCIO_SETUP_CODE .env', t.copy!, 'code'),
    `<a class="btn lite" href="${pathOf('docs/new-app', lang)}">${t.guide}</a>`,
  ]
  return `<section class="install" id="install"><div class="wrap">
<h2 class="display">${t.ih}</h2><p class="lead">${t.ip}</p>
<div class="install-grid">
<div class="tabs" hidden>${steps.map((_, index) => `<button type="button" aria-pressed="${index === 0}" data-step="${index}"><span class="mono">${index + 1}</span>${t[`i${index + 1}`]}</button>`).join('')}</div>
<div class="step-panels">${steps.map((content, index) => `<div class="step-panel"><h3 class="step-title">${index + 1}. ${t[`i${index + 1}`]}</h3><p>${t[`x${index + 1}`]}</p>${content}</div>`).join('')}</div>
</div></div></section>`
}

export function homePage(lang: Lang): Page {
  const t = homeText[lang]
  const versionLine = `<p class="version"><a href="${pathOf('changelog', lang)}"><span class="mono">${latest.tag}</span> ${formatDate(latest.date, lang)}</a></p>`
  return {
    key: 'home',
    lang,
    title: HOME_TITLE[lang],
    description: HOME_DESCRIPTION[lang],
    scripts: ['home'],
    data: t,
    bodyClass: 'home',
    graph: [
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_URL}/#software`,
        name: 'Vercio',
        description: HOME_DESCRIPTION[lang],
        url: urlOf('home', lang),
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Linux, Docker',
        softwareVersion: latest.version,
        dateModified: latest.date,
        license: 'https://www.gnu.org/licenses/agpl-3.0.html',
        downloadUrl: GITHUB,
        releaseNotes: urlOf('changelog', lang),
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'FAQPage',
        inLanguage: lang,
        mainEntity: QUESTIONS.map((n) => ({
          '@type': 'Question',
          name: t[`q${n}`],
          acceptedAnswer: { '@type': 'Answer', text: t[`a${n}`] },
        })),
      },
    ],
    main: `<section class="hero">${rails}<div class="wrap">
<h1>${t.h1a}<br>${t.h1b}</h1>
<p class="hero-sub">${t.sub}</p>
<div class="actions"><a class="btn" href="#install" ${event('install', { from: 'hero' })}>${t.cta}</a><a class="btn lite" href="${pathOf('docs', lang)}">${t.docs}</a></div>
${versionLine}
${simulator(t)}
<p class="sim-note">${t.note}</p>
</div></section>
<section class="wrap features">
<h2 class="display">${t.b}</h2>
<div class="tiles">${ports(t)}${backups(t)}${updates(t)}${scan(t)}</div>
<p class="also">${t.also}</p>
</section>
${install(t, lang)}
<section class="wrap faq"><h2 class="display">${t.fh}</h2><div class="faq-list">${QUESTIONS.map((n) => `<details><summary>${t[`q${n}`]}${plus}</summary><p>${t[`a${n}`]}</p></details>`).join('')}
<p class="faq-more"><a href="${pathOf('compare/index', lang)}">${ui[lang].compare}</a><a href="${pathOf('docs', lang)}">${ui[lang].docsTitle}</a></p></div></section>`,
  }
}
