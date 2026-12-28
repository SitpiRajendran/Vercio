const app = document.getElementById('app')
const racineHtml = document.documentElement
const estMobile = () => innerWidth < 760
const bouge = () =>
  !racineHtml.classList.contains('reduit') &&
  !racineHtml.classList.contains('pause') &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches &&
  !document.hidden
const lien = (env, suite = '') => `#/projet/${env.id}${suite ? `/${suite}` : ''}`
const moyenne = (liste, n = 5) => liste.slice(-n).reduce((total, valeur) => total + valeur, 0) / n
const cpuDe = (conteneur) => (conteneur.etat === 'ok' ? moyenne(conteneur.cpuHist) : 0)
const netDe = (conteneur) => (conteneur.etat === 'ok' ? moyenne(conteneur.netHist, 3) : 0)
const pourcent = (valeur) => `${Math.round(valeur)} %`
const portDe = (env) =>
  env.conteneurs.flatMap((item) =>
    item.ports.map((port) => ({ ...port, port, conteneur: item })),
  )[0]
const memoireDe = (env) => env.conteneurs.reduce((total, item) => total + item.mem, 0)
const taillePoint = (conteneur, facteur = 1) =>
  Math.round(Math.min(40, Math.max(11, Math.sqrt(conteneur.mem) * 1.95)) * facteur)
const nomEnv = (env) => (env.projet.envs.length > 1 ? env.nom : '')
const plusieursServeurs = () => V.etat.serveurs.length > 1
const versionPrecedente = (env) => env.deploiements.find((item) => item.etat === 'remplacee')
const enCours = (env) => ['en-cours', 'retour'].includes(env.deploiement?.statut)
const muetEnv = (env) => env.serveur.etat === 'inconnu'
const nombreConteneurs = (serveur) =>
  V.envsDe(serveur).reduce((total, env) => total + env.conteneurs.length, 0)
const envDeLaRoute = () =>
  V.env(`${route()[1]}/${route()[2] ?? ''}`) ?? V.projet(route()[1])?.envs[0]
const contenu = () => document.getElementById('contenu')
const ETATS_CONTENEUR = {
  ok: 'en marche',
  err: 'ne répond plus',
  stop: 'arrêté',
  cours: 'démarre',
  inconnu: 'sans nouvelles',
  att: 'à surveiller',
}
const etatsAvant = new WeakMap()
const chutesVues = new Set()
const portsEnAttente = new Set()
let affichageListe = false
const lireEchec = () => {
  try {
    return localStorage.getItem('vercio-maquette-echec') === '1'
  } catch {
    return false
  }
}
let simulerEchec = V.params.has('echec') || lireEchec()
let demandeFocus = false
let retabli = null
const soignes = new WeakSet()

const allure = (ko) => (ko < 1 ? 0 : ko < 40 ? 1 : ko < 200 ? 2 : 3)
const croix =
  '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.2 6.2l7.6 7.6M13.8 6.2l-7.6 7.6"/></svg>'

function mettreTexte(element, texte) {
  if (element && element.textContent !== texte) element.textContent = texte
}

function etatAffiche(conteneur) {
  const essai = conteneur.env.deploiement
  if (essai && enCours(conteneur.env) && conteneur.nom in essai.services)
    return etatsAvant.get(essai)?.[conteneur.nom] ?? 'ok'
  return conteneur.etat
}

const ampleur = (cpu) => (1.12 + Math.min(cpu, 60) / 60).toFixed(2)

function disque(conteneur, etat, facteur) {
  const taille =
    etat === 'err'
      ? Math.max(facteur < 0.6 ? 20 : 26, taillePoint(conteneur, facteur))
      : etat === 'inconnu'
        ? Math.max(16, taillePoint(conteneur, facteur))
        : taillePoint(conteneur, facteur)
  const cpu = cpuDe(conteneur)
  const chute = etat === 'err' && !chutesVues.has(conteneur.id)
  if (chute) setTimeout(() => chutesVues.add(conteneur.id), 900)
  if (etat !== 'err') chutesVues.delete(conteneur.id)
  return `<i class="disque${chute ? ' tombe' : ''}" data-etat="${etat}" data-pouls="${conteneur.id}" ${cpu >= 5 && etat === 'ok' ? 'data-actif' : ''} style="--d:${taille}px;--halo:${ampleur(cpu)};--rythme:${cpu < 10 ? 2.8 : cpu < 30 ? 2 : 1.3}s">${etat === 'err' ? croix : ''}</i>`
}

const PHASES = {
  attente: 'attend son tour',
  image: 'image en cours',
  demarre: 'démarre',
  ok: 'prête',
  echec: 'ne démarre pas',
}

function disqueNeuf(conteneur, facteur) {
  const phase = conteneur.env.deploiement.services[conteneur.nom]
  return `<i class="disque neuf" data-phase="${phase}" style="--d:${Math.max(18, taillePoint(conteneur, facteur))}px"><b></b>${phase === 'echec' ? croix : ''}</i>`
}

const neufsPartis = (env) => {
  const essai = env.deploiement
  return (
    Boolean(essai) &&
    (essai.statut === 'refuse' ||
      (essai.statut === 'retour' && !env.conteneurs.some((item) => item.etat === 'cours')))
  )
}

function points(env, facteur = 1) {
  const essai = enCours(env) ? env.deploiement : null
  const classes = [
    'points',
    essai?.etape === 3 ? 'releve' : '',
    essai && neufsPartis(env) ? 'renvoi' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return `<div class="${classes}" role="group" aria-label="Conteneurs de ${env.projet.nom}">${env.conteneurs
    .map((item, index) => {
      const etat = etatAffiche(item)
      const neuf = essai && item.nom in essai.services
      return `<button type="button" class="point" data-cle="point-${item.id}" data-conteneur="${item.id}" tabindex="${index ? -1 : 0}" aria-haspopup="dialog" aria-label="${item.nom}, ${ETATS_CONTENEUR[etat]}${neuf ? `, nouvelle version : ${PHASES[essai.services[item.nom]]}` : ''}"><span class="place">${disque(item, etat, facteur)}${neuf ? disqueNeuf(item, facteur) : ''}</span><span class="nom">${item.nom}</span></button>`
    })
    .join('')}</div>`
}

function jauge(essai) {
  const refuse = ['retour', 'refuse'].includes(essai.statut)
  return `<ol class="jauge" aria-label="Étapes du déploiement">${V.ETAPES.map((nom, index) => {
    const plein =
      essai.statut === 'reussi' || index < essai.etape
        ? 1
        : index === essai.etape
          ? essai.avance
          : 0
    const pas =
      refuse && index === essai.etape
        ? 'refusee'
        : plein === 1
          ? 'faite'
          : index === essai.etape
            ? 'active'
            : 'vide'
    return `<li data-pas="${pas}"${index === essai.etape && essai.statut === 'en-cours' ? ' aria-current="step"' : ''}><i style="--plein:${plein}"></i><span>${nom}</span></li>`
  }).join('')}</ol>`
}

const memeVersion = (essai) => essai.avant.version === essai.vers.version

function phraseEssai(env) {
  const essai = env.deploiement
  const nouvelle = essai.vers.version
  if (essai.statut === 'reussi')
    return essai.retour
      ? `${nouvelle} est revenue en ligne. Tout répond.`
      : memeVersion(essai)
        ? 'Les nouveaux réglages sont appliqués.'
        : `${nouvelle} a pris le relais. Tout répond.`
  if (essai.statut === 'refuse') return `${essai.avant.version} n’a jamais quitté la ligne.`
  const casse = Object.entries(essai.services).find(([, phase]) => phase === 'echec')
  if (casse) return `${casse[0]} n’a pas démarré. ${essai.avant.version} continue de tourner.`
  if (essai.etape === 0) return 'Vercio vérifie le projet.'
  if (essai.etape === 3) return `${nouvelle} prend le relais.`
  const actif = Object.entries(essai.services).findLast(
    ([, phase]) => phase === (essai.etape === 1 ? 'image' : 'demarre'),
  )
  if (essai.etape === 1)
    return actif ? `Téléchargement de l’image de ${actif[0]}.` : 'Téléchargement des images.'
  return actif
    ? `${actif[0]} démarre à côté de l’ancienne version.`
    : 'Les nouveaux conteneurs se préparent à côté des anciens.'
}

const depuis = (minutes) => V.ilYA(minutes).replace(/^il y a /, '')
const causeDe = (alerte) => alerte.cause.replace(/ \d+ minutes après/, ' peu après')
const alerteDe = (env) => V.attention().find((item) => item.env === env)

function poidsPiece(env, taille) {
  if (taille === 'petit') return 1
  const alerte = alerteDe(env)
  const nombre = env.conteneurs.length
  const base = Math.max(2, nombre > 6 ? Math.ceil(nombre / 2) : nombre)
  if (alerte?.genre === 'panne') return Math.max(base, 7.4)
  if (alerte?.genre === 'refusee' || enCours(env)) return Math.max(base, 3.6)
  return base
}

const MOTS_ETAT = {
  ok: 'en ligne',
  inconnu: 'sans nouvelles',
  err: 'en erreur',
  cours: 'déploiement en cours',
  att: 'à surveiller',
  stop: 'arrêté',
}
const phraseEchange = (env) => {
  const port = portDe(env)
  if (!port || muetEnv(env)) return ['', '']
  const ko = netDe(port.conteneur)
  return ko < 1
    ? ['', `${port.conteneur.nom} n’échange rien`]
    : [`${port.conteneur.nom} échange `, V.debit(ko)]
}

function piece(env, taille) {
  const etat = V.etatEnv(env)
  const alerte = alerteDe(env)
  const essai = enCours(env) ? env.deploiement : null
  const panne = alerte?.genre === 'panne' && !essai
  const port = portDe(env)
  const version = V.enLigne(env).version
  const Titre = taille === 'grand' ? 'h2' : 'h3'
  const tete = `<div class="piece-tete"><${Titre}><a href="${lien(env)}" data-cle="piece-${env.id}" aria-label="${env.projet.nom}${nomEnv(env) ? `, ${env.nom}` : ''}, ${MOTS_ETAT[etat]}, version ${version}">${env.projet.nom}</a></${Titre}>${nomEnv(env) ? `<span class="env">${env.nom}</span>` : ''}<span class="version mono" aria-hidden="true">${essai && !memeVersion(essai) ? `${essai.avant.version} → ${essai.vers.version}` : version}</span>${port ? `<span class="piece-port mono" aria-hidden="true">:${port.numero}</span>` : ''}</div>${
    taille === 'petit' || panne
      ? ''
      : `<p class="echange" data-echange="${env.id}">${phraseEchange(env)
          .map((texte) => `<span>${texte}</span>`)
          .join('')}</p>`
  }`
  let recit = ''
  if (panne)
    recit = `<div class="recit">${statut('err', `${alerte.conteneur.nom} ne répond plus`)}<p>${causeDe(alerte)}</p><div class="gestes"><button type="button" class="btn" data-geste="revenir" data-env="${env.id}" data-cle="revenir-${env.id}">Revenir à ${versionPrecedente(env).version}</button><a class="btn doux" href="${lien(env, 'logs')}/${alerte.conteneur.nom}" data-cle="logs-${env.id}">Lire les logs</a></div></div>`
  else if (essai) recit = `<div class="recit">${jauge(essai)}<p>${phraseEssai(env)}</p></div>`
  else if (alerte?.genre === 'refusee')
    recit = `<p class="note">${marque('att')}<span>${version} reste en ligne, ${env.deploiements[0].version} n’a pas démarré.</span></p>`
  return `<article class="piece${panne ? ' jour en-panne' : ''}${essai ? ' en-travaux' : ''}" data-piece="${env.id}" data-etat="${etat}" style="--poids:${poidsPiece(env, taille)}${estMobile() && env.conteneurs.length > 5 ? ';--case:76px' : ''}">${tete}${panne ? recit : ''}${points(env, taille === 'petit' ? 0.5 : 1)}${panne ? '' : recit}</article>`
}

function couper(poids, lignes) {
  const memo = new Map()
  const somme = (a, b) => poids.slice(a, b).reduce((total, valeur) => total + valeur, 0)
  const chercher = (debut, reste) => {
    const cle = `${debut}/${reste}`
    if (memo.has(cle)) return memo.get(cle)
    let meilleur = { max: Infinity, coupes: [] }
    if (reste === 1) meilleur = { max: somme(debut, poids.length), coupes: [poids.length] }
    else
      for (let fin = debut + 1; fin <= poids.length - reste + 1; fin++) {
        const suite = chercher(fin, reste - 1)
        const max = Math.max(somme(debut, fin), suite.max)
        if (max < meilleur.max) meilleur = { max, coupes: [fin, ...suite.coupes] }
      }
    memo.set(cle, meilleur)
    return meilleur
  }
  return chercher(0, lignes)
}

function repartir(liste, poids, capacite) {
  const valeurs = liste.map(poids)
  const total = valeurs.reduce((somme, valeur) => somme + valeur, 0)
  for (let lignes = Math.max(1, Math.ceil(total / capacite)); lignes <= liste.length; lignes++) {
    const { max, coupes } = couper(valeurs, lignes)
    if (max <= capacite || lignes === liste.length)
      return coupes.map((fin, index) => liste.slice(coupes[index - 1] ?? 0, fin))
  }
  return [liste]
}

function permutations(liste) {
  if (liste.length < 2) return [liste]
  return liste.flatMap((item, index) =>
    permutations([...liste.slice(0, index), ...liste.slice(index + 1)]).map((suite) => [
      item,
      ...suite,
    ]),
  )
}

function ranger(envs, poids, capacite) {
  const urgents = envs.filter((env) => rangUrgence(V.etatEnv(env)) < URGENCE.length)
  const autres = envs.filter((env) => !urgents.includes(env))
  const essais = autres.length > 6 ? [autres] : permutations(autres)
  const largeurMax = (rangees) =>
    Math.max(...rangees.map((rangee) => rangee.reduce((total, env) => total + poids(env), 0)))
  let meilleur = null
  for (const essai of essais) {
    const rangees = repartir([...urgents, ...essai], poids, capacite)
    const note = rangees.length * 1000 + largeurMax(rangees)
    if (!meilleur || note < meilleur.note - 0.01) meilleur = { note, rangees }
  }
  return meilleur?.rangees ?? []
}

const URGENCE = ['err', 'inconnu', 'att']
const rangUrgence = (etat) => (URGENCE.includes(etat) ? URGENCE.indexOf(etat) : URGENCE.length)
const parUrgence = (liste, etat) =>
  [...liste].sort((a, b) => rangUrgence(etat(a)) - rangUrgence(etat(b)))
const etatLieu = (serveur) =>
  V.etatServeur(serveur) === 'ok' && V.attention().some((item) => item.serveur === serveur)
    ? 'att'
    : V.etatServeur(serveur)
const FACADES = { grand: 164, moyen: 104, petit: 72 }

function portsOuverts(serveur) {
  return V.envsDe(serveur)
    .flatMap((env) => env.conteneurs)
    .flatMap((item) => item.ports)
    .filter((port) => port.internet).length
}

function lieu(serveur, taille, largeur, detaille = false) {
  const muet = serveur.etat === 'inconnu'
  const envs = parUrgence(V.envsDe(serveur), V.etatEnv)
  const empile = taille === 'petit' || estMobile()
  const cellule = estMobile()
    ? 63
    : taille !== 'moyen'
      ? 80
      : contenu().clientWidth < 1300
        ? 68
        : 76
  const capacite = (largeur - FACADES[taille] - (taille === 'moyen' ? 54 : 78) + 12) / cellule
  const rangees = empile
    ? envs.map((env) => [env])
    : ranger(envs, (env) => poidsPiece(env, taille) + 12 / cellule, capacite)
  const vide = envs.length === 1 && taille === 'grand' && !empile
  const disquePlein = V.attention().find(
    (item) => item.genre === 'disque' && item.serveur === serveur,
  )
  const mesures = muet
    ? `<p class="muet-dit">${marque('inconnu')}<span>Dernières nouvelles ${V.ilYA(serveur.depuis)}</span></p>`
    : `<dl class="mesures"><div><dt>Processeur</dt><dd data-cpu="${serveur.id}">${pourcent(V.dernier(serveur.cpuHist))}</dd></div><div><dt>Mémoire</dt><dd>${pourcent(serveur.mem)}</dd></div><div><dt>Disque libre</dt><dd>${serveur.libre} Go</dd></div></dl>`
  const ouverts = portsOuverts(serveur)
  return `<section class="lieu ${taille}${muet ? ' muet' : ' nuit'}" data-lieu="${serveur.id}" style="--case:${cellule}px" aria-labelledby="lieu-${serveur.id}">
<div class="facade"><p class="monde">Internet</p><p class="ouverts">${taille === 'petit' && !estMobile() ? V.pluriel(ouverts, 'port') : V.pluriel(ouverts, 'port ouvert', 'ports ouverts')}</p></div>
<div class="corps"><div class="enseigne"><div class="enseigne-texte"><h2 id="lieu-${serveur.id}">${detaille ? (muet ? 'Dernier état connu' : 'En ce moment') : `<a href="#/serveur/${serveur.id}" data-cle="lieu-${serveur.id}">${serveur.nom}</a>`}</h2>${mesures}</div><div class="pouls" role="img" aria-label="${muet ? 'Mesures arrêtées' : 'Processeur sur les 90 dernières secondes'}"><canvas data-pouls-serveur="${serveur.id}"></canvas></div></div>
${muet && taille !== 'petit' && !detaille ? `<div class="recit-muet"><p>Vercio n’arrive plus à joindre ce serveur. Ses projets tournent peut-être encore.</p><a class="btn sur-page" href="#/serveur/${serveur.id}" data-cle="voir-${serveur.id}">Que faire ?</a></div>` : ''}${disquePlein && !detaille ? `<p class="note">${marque('att')}<span>Disque presque plein. <a href="#/serveur/${serveur.id}" data-cle="disque-${serveur.id}">Voir le disque</a></span></p>` : ''}
<div class="etages">${rangees.map((rangee) => `<div class="etage" style="--voies:${Math.max(0, rangee.length - 1)}">${rangee.map((env) => piece(env, taille)).join('')}${vide ? '<a class="piece vide" href="#/nouveau" data-cle="piece-vide"><span>Installer un autre projet</span></a>' : ''}</div>`).join('')}</div></div>
<div class="reseau" aria-hidden="true"></div></section>`
}

const filH = (x, y, longueur, env, ko) =>
  `<i class="fil h" data-fil="${env}" data-allure="${allure(ko)}" style="left:${x}px;top:${y - 3}px;width:${Math.max(0, longueur)}px"></i>`
const filV = (x, haut, bas, env, ko, sens) =>
  `<i class="fil v ${sens}" data-fil="${env}" data-allure="${allure(ko)}" style="left:${x - 3}px;top:${haut}px;height:${Math.max(0, bas - haut)}px"></i>`
const debitPort = (env) => (portDe(env)?.internet ? netDe(portDe(env).conteneur) : 0)
const debitMax = (serveur) => Math.max(0, ...V.envsDe(serveur).map(debitPort))

function tracer(section) {
  const reseau = section.querySelector('.reseau')
  const boite = (element) => {
    const place = { x: 0, y: 0, l: element.offsetWidth, h: element.offsetHeight }
    for (let parent = element; parent && parent !== section; parent = parent.offsetParent) {
      place.x += parent.offsetLeft
      place.y += parent.offsetTop
    }
    return place
  }
  const facade = boite(section.querySelector('.facade'))
  const bord = facade.x + facade.l
  const lire = (element) => ({ env: V.env(element.dataset.piece), b: boite(element) })
  let html = ''
  if (estMobile()) {
    const branches = [...section.querySelectorAll('.piece[data-piece]')]
      .map(lire)
      .filter(({ env }) => portDe(env)?.internet)
    if (branches.length)
      html += filV(
        15,
        facade.y + facade.h,
        branches.at(-1).b.y + 27,
        section.dataset.lieu,
        debitMax(V.serveur(section.dataset.lieu)),
        'bas',
      )
    for (const { env, b } of branches) html += filH(19, b.y + 27, b.x - 19, env.id, debitPort(env))
    reseau.innerHTML = html
    return
  }
  const porte = (y, port) =>
    `<span class="porte${port.internet ? '' : ' fermee'}" style="right:${section.clientWidth - bord}px;top:${y - 15}px">:${port.numero}</span>`
  for (const etage of section.querySelectorAll('.etage')) {
    const e = boite(etage)
    const pieces = [...etage.querySelectorAll('.piece[data-piece]')]
      .map(lire)
      .filter(({ env }) => portDe(env))
    const loin = pieces.filter(({ b }) => b.x > e.x + 4).reverse()
    const pres = pieces.find(({ b }) => b.x <= e.x + 4)
    loin.forEach(({ env, b }, index) => {
      const ko = debitPort(env)
      const yPorte = e.y + 15 + index * 35
      const yVoie = e.y + 10 + index * 12
      const xMonte = bord + 14 + index * 12
      const xEntree = b.x + 30
      html += porte(yPorte, portDe(env))
      if (index)
        html +=
          filH(bord, yPorte, xMonte - bord, env.id, ko) +
          filV(xMonte, yVoie, yPorte, env.id, ko, 'haut') +
          filH(xMonte, yVoie, xEntree - xMonte, env.id, ko)
      else html += filH(bord, yVoie, xEntree - bord, env.id, ko)
      html += filV(xEntree, yVoie, b.y, env.id, ko, 'bas')
    })
    if (pres) {
      const y = Math.max(
        e.y + 15 + loin.length * 35,
        pres.b.y + (section.classList.contains('petit') ? Math.min(24, pres.b.h / 2) : 30),
      )
      html +=
        porte(y, portDe(pres.env)) +
        filH(bord, y, pres.b.x - bord, pres.env.id, debitPort(pres.env))
    }
  }
  reseau.innerHTML = html
}

const premieresMesures = new WeakMap()
function dessinerPouls(canvas, serveur, avance = false) {
  const style = getComputedStyle(canvas)
  const pas = parseFloat(style.getPropertyValue('--pas'))
  const rangs = parseInt(style.getPropertyValue('--rangs'), 10)
  const nombre = 30
  const muet = serveur.etat === 'inconnu'
  const mesures = [
    (avance && premieresMesures.get(canvas)) || serveur.cpuHist[0],
    ...serveur.cpuHist,
  ]
  premieresMesures.set(canvas, serveur.cpuHist[0])
  const largeur = (nombre + 1) * pas
  const hauteur = rangs * pas
  const densite = Math.max(1, devicePixelRatio)
  canvas.width = largeur * densite
  canvas.height = hauteur * densite
  canvas.style.width = `${largeur}px`
  canvas.style.height = `${hauteur}px`
  const crayon = canvas.getContext('2d')
  crayon.scale(densite, densite)
  const [eteint, allume, present, contour] = ['--trame', '--lagon', '--texte', '--contour'].map(
    (nom) => style.getPropertyValue(nom).trim(),
  )
  for (let colonne = 0; colonne <= nombre; colonne++) {
    const niveau =
      Math.sqrt((['err', 'stop'].includes(serveur.etat) ? 0 : mesures[colonne]) / 100) * rangs
    for (let rang = 0; rang < rangs; rang++) {
      const x = (colonne + 0.5) * pas
      const y = hauteur - (rang + 0.5) * pas
      crayon.beginPath()
      if (muet) {
        crayon.arc(x, y, pas * 0.15, 0, 7)
        crayon.lineWidth = 1.2
        crayon.strokeStyle = contour
        crayon.stroke()
        continue
      }
      const force = Math.min(1, Math.max(0, (niveau - rang) / 1.7))
      crayon.arc(x, y, pas * (0.1 + 0.33 * force), 0, 7)
      crayon.fillStyle = force ? (colonne === nombre ? present : allume) : eteint
      crayon.fill()
    }
  }
  canvas.getAnimations().forEach((animation) => animation.cancel())
  canvas.style.transform = `translateX(${-pas}px)`
  if (avance && bouge() && !muet)
    canvas.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-pas}px)` }], {
      duration: 600,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    })
}

function phraseEtat() {
  const liste = V.attention()
  const pannes = liste.filter((item) => item.genre === 'panne' && !enCours(item.env))
  const muets = liste.filter((item) => item.genre === 'serveur')
  const travaux = V.envs().filter(enCours)
  const vises = [...pannes.map((item) => item.env.projet), ...travaux.map((env) => env.projet)]
  const projets = new Set(
    V.envs()
      .filter((env) => ['ok', 'att'].includes(V.etatEnv(env)) && !vises.includes(env.projet))
      .map((env) => env.projet),
  ).size
  const enMarche = V.envs()
    .flatMap((env) => env.conteneurs)
    .filter((item) => item.etat === 'ok').length
  const arretes = V.envs().filter((env) => V.etatEnv(env) === 'stop')
  if (pannes.length)
    return {
      titre:
        pannes.length === 1
          ? `${pannes[0].env.projet.nom} ne répond plus.`
          : `${pannes.length} projets ne répondent plus.`,
      suite: `${V.pluriel(projets, 'autre projet', 'autres projets')} en ligne. Rien d’autre n’est touché.`,
      dit: pannes,
    }
  if (travaux.length) {
    const [env] = travaux
    const { retour, vers } = env.deploiement
    return {
      titre: `${env.projet.nom} ${retour ? 'revient à' : 'passe en'} ${vers.version}.`,
      suite: `${V.pluriel(projets, 'autre projet', 'autres projets')} en ligne pendant ce temps.`,
      dit: [],
    }
  }
  if (retabli)
    return {
      ...retabli,
      suite: `${retabli.suite} ${V.pluriel(projets, 'projet')} en ligne.`,
      dit: [],
    }
  if (muets.length)
    return {
      titre: `${muets[0].serveur.nom} est sans nouvelles.`,
      suite: `Partout ailleurs, ${V.pluriel(projets, 'projet')} en ligne et ${enMarche} conteneurs en marche.`,
      dit: muets,
    }
  if (arretes.length)
    return {
      titre: `${arretes[0].projet.nom} est à l’arrêt.`,
      suite: `${V.pluriel(projets, 'projet')} en ligne, ${V.pluriel(enMarche, 'conteneur')} en marche.`,
      dit: [],
    }
  return {
    titre: 'Tout tourne.',
    suite: `${V.pluriel(projets, 'projet')} en ligne, ${V.pluriel(enMarche, 'conteneur')} en marche.`,
    dit: [],
  }
}

const cheminAvis = (item) =>
  item.serveur
    ? `#/serveur/${item.serveur.id}`
    : lien(item.env, item.genre === 'refusee' ? 'versions' : '')

function saluerRetour() {
  if (!retabli || retabli.minuterie) return
  retabli.minuterie = setTimeout(() => {
    retabli = null
    if (route().length) return
    const { titre, suite } = phraseEtat()
    mettreTexte(document.querySelector('.etat h1'), titre)
    mettreTexte(document.querySelector('.etat .suite'), suite)
  }, 8000)
}

function noterRetour(env) {
  const essai = env.deploiement
  if (
    essai?.statut !== 'reussi' ||
    soignes.has(essai) ||
    !Object.values(etatsAvant.get(essai) ?? {}).includes('err')
  )
    return
  soignes.add(essai)
  clearTimeout(retabli?.minuterie)
  retabli = {
    titre: `${env.projet.nom} répond à nouveau.`,
    suite: `${essai.vers.version} a pris le relais.`,
  }
}

function entete() {
  saluerRetour()
  const { titre, suite, dit } = phraseEtat()
  const autres = V.attention().filter(
    (item) => !dit.some((autre) => autre.titre === item.titre) && !(item.env && enCours(item.env)),
  )
  const urgent = dit.some((item) => item.genre === 'panne')
  return `<div class="etat"><div class="etat-dit"><h1 tabindex="-1">${titre}</h1><div class="suite-ligne"><p class="suite">${suite}</p>${autres.length ? `<ul class="avis">${autres.map((item) => `<li><a href="${cheminAvis(item)}" data-cle="avis-${item.titre}">${marque(item.etat)}<span>${item.titre}</span></a></li>`).join('')}</ul>` : ''}</div></div>
<div class="etat-outils"><div class="choix" role="group" aria-label="Affichage"><button type="button" data-geste="plan" data-cle="plan" aria-pressed="${!affichageListe}">Plan</button><button type="button" data-geste="liste" data-cle="liste" aria-pressed="${affichageListe}">Liste</button></div><a class="btn ${urgent ? 'sur-page' : ''}" href="#/nouveau" data-cle="nouveau">Nouveau projet</a></div></div>`
}

function liste() {
  const multi = plusieursServeurs()
  const cellules = (env) => {
    const muet = muetEnv(env)
    const port = portDe(env)
    return `<tr><th scope="row"><a href="${lien(env)}" data-cle="ligne-${env.id}">${env.projet.nom}</a>${nomEnv(env) ? ` <span class="env">${env.nom}</span>` : ''}</th><td>${statut(V.etatEnv(env))}</td>${multi ? `<td data-nom="Serveur">${env.serveur.nom}</td>` : ''}<td data-nom="Version"><span class="mono">${V.enLigne(env).version}</span></td><td class="large" data-nom="Conteneurs">${env.conteneurs.map((item) => item.nom).join(', ')}</td><td data-nom="Processeur" data-cpu-env="${env.id}">${muet ? 'Inconnu' : pourcent(env.conteneurs.reduce((total, item) => total + cpuDe(item), 0))}</td><td data-nom="Mémoire">${muet ? 'Inconnue' : `${memoireDe(env)} Mo`}</td><td data-nom="Ouvert à Internet">${port?.internet ? `<span class="mono">:${port.numero}</span>` : 'Non'}</td></tr>`
  }
  return `<div class="tableau"><table><thead><tr><th scope="col">Projet</th><th scope="col">État</th>${multi ? '<th scope="col">Serveur</th>' : ''}<th scope="col">Version</th><th scope="col">Conteneurs</th><th scope="col">Processeur</th><th scope="col">Mémoire</th><th scope="col">Ouvert à Internet</th></tr></thead><tbody>${parUrgence(V.envs(), V.etatEnv).map(cellules).join('')}</tbody></table></div>`
}

function plan() {
  const largeur = contenu().clientWidth
  const serveurs = parUrgence(
    [...V.etat.serveurs].sort((a, b) => nombreConteneurs(b) - nombreConteneurs(a)),
    etatLieu,
  )
  if (serveurs.length === 1)
    return `<div class="lieux un">${lieu(serveurs[0], 'grand', largeur)}</div>`
  if (estMobile())
    return `<div class="lieux un">${serveurs.map((item) => lieu(item, serveurs.length > 4 ? 'petit' : 'moyen', largeur)).join('')}</div>`
  if (serveurs.length <= 4 && largeur > 1000) {
    const parts = []
    for (let index = 0; index < serveurs.length; index += 2) {
      const [a, b] = [serveurs[index], serveurs[index + 1]]
      if (!b) parts.push([a, 12])
      else {
        const part = Math.min(
          7,
          Math.max(
            5,
            Math.round((12 * nombreConteneurs(a)) / (nombreConteneurs(a) + nombreConteneurs(b))),
          ),
        )
        parts.push([a, part], [b, 12 - part])
      }
    }
    return `<div class="lieux paires">${parts.map(([item, part]) => `<div style="grid-column:span ${part}">${lieu(item, 'moyen', ((largeur + 14) * part) / 12 - 14)}</div>`).join('')}</div>`
  }
  const nombre = Math.max(1, Math.floor(largeur / 400))
  const colonnes = Array.from({ length: Math.min(nombre, 4) }, () => ({ haut: 0, items: [] }))
  serveurs.forEach((item) => {
    const cible = colonnes.reduce((a, b) => (b.haut < a.haut - 20 ? b : a))
    cible.items.push(item)
    cible.haut +=
      118 +
      V.envsDe(item).reduce((total, env) => total + (env.conteneurs.length > 6 ? 84 : 52), 0) +
      (etatLieu(item) === 'ok' ? 0 : 34)
  })
  return `<div class="lieux colonnes">${colonnes.map(({ items }) => `<div>${items.map((item) => lieu(item, 'petit', largeur / colonnes.length)).join('')}</div>`).join('')}</div>`
}

const ecranAccueil = () => poser(`${entete()}${affichageListe ? liste() : plan()}`)

function poser(html) {
  const zone = contenu()
  const cle = document.activeElement?.closest?.('[data-cle]')?.dataset.cle
  zone.innerHTML = html
  if (cle) zone.querySelector(`[data-cle="${CSS.escape(cle)}"]`)?.focus({ preventScroll: true })
  finaliser()
}

function finaliser() {
  document
    .querySelectorAll('canvas[data-pouls-serveur]')
    .forEach((canvas) => dessinerPouls(canvas, V.serveur(canvas.dataset.poulsServeur)))
  document
    .querySelectorAll('canvas[data-pouls-conteneur]')
    .forEach((canvas) => dessinerPouls(canvas, trouverConteneur(canvas.dataset.poulsConteneur)))
  document.querySelectorAll('.lieu:not(.scene)').forEach(tracer)
  document.querySelectorAll('.scene').forEach(placerScene)
}

function graphe(env) {
  const parNom = Object.fromEntries(env.conteneurs.map((item) => [item.nom, item]))
  const utilises = new Set(env.conteneurs.flatMap((item) => item.utilise))
  const estIsole = (item) => !item.ports.length && !item.utilise.length && !utilises.has(item.nom)
  const lies = env.conteneurs.filter((item) => !estIsole(item))
  const niveau = Object.fromEntries(lies.map((item) => [item.nom, item.ports.length ? 0 : 1]))
  for (let tour = 0; tour < lies.length; tour++)
    for (const item of lies)
      for (const nom of item.utilise)
        if (parNom[nom]) niveau[nom] = Math.max(niveau[nom], niveau[item.nom] + 1)
  const colonnes = Array.from({ length: Math.max(0, ...Object.values(niveau)) + 1 }, () => [])
  lies.forEach((item) => colonnes[niveau[item.nom]].push({ cle: item.nom, conteneur: item }))
  const aretes = []
  const relier = (de, vers) => {
    const noms = [de, vers]
    let avant = de
    for (let etage = (niveau[de] ?? -1) + 1; etage < niveau[vers]; etage++) {
      const cle = `voie:${vers}:${etage}`
      if (!colonnes[etage].some((item) => item.cle === cle))
        colonnes[etage].push({ cle, voie: true })
      aretes.push({ de: avant, vers: cle, noms })
      avant = cle
    }
    aretes.push({ de: avant, vers, noms })
  }
  lies.forEach((item) => item.utilise.forEach((nom) => parNom[nom] && relier(item.nom, nom)))
  const rang = {}
  const numeroter = () =>
    colonnes.forEach((colonne) =>
      colonne.forEach((item, index) => (rang[item.cle] = (index + 0.5) / colonne.length)),
    )
  numeroter()
  for (let tour = 0; tour < 8; tour++) {
    const retour = tour % 2
    for (const index of retour ? [...colonnes.keys()].reverse() : colonnes.keys()) {
      const centres = new Map(
        colonnes[index].map((item) => {
          const voisins = aretes
            .filter((arete) => (retour ? arete.de : arete.vers) === item.cle)
            .map((arete) => rang[retour ? arete.vers : arete.de])
          return [
            item.cle,
            voisins.length ? voisins.reduce((a, b) => a + b, 0) / voisins.length : rang[item.cle],
          ]
        }),
      )
      colonnes[index].sort((a, b) => centres.get(a.cle) - centres.get(b.cle))
      numeroter()
    }
  }
  return { colonnes, aretes, isoles: env.conteneurs.filter(estIsole) }
}

function noeud(conteneur, travaux, ample = false) {
  const { env } = conteneur
  const essai = travaux ? env.deploiement : null
  const etat = etatAffiche(conteneur)
  const neuf = essai && conteneur.nom in essai.services
  const phase = neuf ? essai.services[conteneur.nom] : ''
  const detail = neuf
    ? `${essai.avant.version}, ${ETATS_CONTENEUR[etat]}`
    : etat === 'ok'
      ? `<span data-activite="${conteneur.id}"><span>${pourcent(cpuDe(conteneur))}</span><i>, </i><span>${V.debit(netDe(conteneur))}</span></span>`
      : ETATS_CONTENEUR[etat]
  return `<div class="noeud${ample ? ' ample' : ''}" data-noeud="${conteneur.nom}"><button type="button" class="pilule${neuf ? ' ancienne' : ''}" data-etat="${etat}" data-conteneur="${conteneur.id}" data-cle="noeud-${conteneur.id}" aria-haspopup="dialog"><span class="place">${disque(conteneur, etat, 0.9)}</span><span class="pilule-texte"><b>${conteneur.nom}</b><span>${detail}</span>${conteneur.utilise.length ? `<span class="utilise">utilise ${conteneur.utilise.join(', ')}</span>` : ''}</span>${ample ? `<span class="pouls-conteneur" aria-hidden="true"><canvas data-pouls-conteneur="${conteneur.id}"></canvas></span>` : ''}</button>${neuf ? `<div class="pilule nouvelle" data-phase="${phase}"><span class="place">${disqueNeuf(conteneur, 0.9)}</span><span class="pilule-texte"><b>${conteneur.nom}</b><span>${essai.vers.version}, <span data-phase-texte>${essai.statut === 'reussi' ? 'en ligne' : PHASES[phase]}</span></span></span></div>` : ''}</div>`
}

const estAmple = (env) =>
  !estMobile() && graphe(env).colonnes.every((colonne) => colonne.length <= 3)

function scene(env, travaux = false) {
  const muet = muetEnv(env)
  const { colonnes, isoles } = graphe(env)
  const essai = travaux ? env.deploiement : null
  const ample = !travaux && estAmple(env)
  const classes = [
    'lieu',
    'scene',
    muet ? 'muet' : 'nuit',
    travaux ? 'travaux' : '',
    essai && (essai.etape === 3 || essai.statut === 'reussi') ? 'releve' : '',
    essai && neufsPartis(env) ? 'renvoi' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const ouvert = portDe(env)?.internet
  return `<section class="${classes}" data-scene="${env.id}" ${essai ? `data-essai="${essai.debut}" data-statut="${essai.statut}"` : ''} aria-label="Ce qui tourne dans ${env.projet.nom}"><div class="facade"><p class="monde">Internet</p><p class="ouverts">${ouvert ? '1 port ouvert' : 'Aucun port ouvert'}</p></div>
<div class="corps"><div class="toile">${colonnes.flatMap((colonne) => colonne.filter((item) => item.conteneur).map((item) => noeud(item.conteneur, travaux, ample))).join('')}</div>${isoles.length ? `<div class="a-part"><p>Sans lien déclaré</p><div>${isoles.map((item) => noeud(item, travaux)).join('')}</div></div>` : ''}</div><div class="reseau" aria-hidden="true"></div></section>`
}

function placerScene(section) {
  const env = V.env(section.dataset.scene)
  const toile = section.querySelector('.toile')
  const reseau = section.querySelector('.reseau')
  const travaux = section.classList.contains('travaux')
  const cadre = section.getBoundingClientRect()
  const facade = section.querySelector('.facade').getBoundingClientRect()
  const port = portDe(env)
  toile.removeAttribute('style')
  if (estMobile()) {
    section.querySelectorAll('.noeud').forEach((element) => element.removeAttribute('style'))
    if (!port?.internet) return void (reseau.innerHTML = '')
    const rect = section
      .querySelector(`[data-noeud="${port.conteneur.nom}"]`)
      .getBoundingClientRect()
    const y = rect.top - cadre.top + 32
    reseau.innerHTML =
      filV(15, facade.bottom - cadre.top, y, env.id, netDe(port.conteneur), 'bas') +
      filH(19, y, rect.left - cadre.left - 19, env.id, netDe(port.conteneur))
    return
  }
  const { colonnes, aretes } = graphe(env)
  const zone = toile.getBoundingClientRect()
  const ample = section.querySelector('.ample') !== null
  const demi = ample ? 59 : 28
  const pasNoeud = travaux ? 136 : ample ? 136 : 80
  const pasVoie = travaux ? 60 : 44
  const hauteurs = colonnes.map((colonne) =>
    colonne.reduce((total, item) => total + (item.voie ? pasVoie : pasNoeud), 0),
  )
  const hauteur = Math.max(travaux ? 260 : 330, ...hauteurs)
  const nombre = colonnes.length
  const largeurNoeud = Math.min(240, Math.max(150, (zone.width - (nombre - 1) * 72) / nombre))
  const ecart = nombre > 1 ? Math.min(220, (zone.width - nombre * largeurNoeud) / (nombre - 1)) : 0
  toile.style.height = `${hauteur}px`
  section.classList.toggle('serre', largeurNoeud < 200)
  const pos = {}
  colonnes.forEach((colonne, index) => {
    const x = index * (largeurNoeud + ecart)
    let y = (hauteur - hauteurs[index]) / 2
    colonne.forEach((item) => {
      const pas = item.voie ? pasVoie : pasNoeud
      const centre = travaux && !item.voie ? y + 34 : y + pas / 2
      pos[item.cle] = { x, y: centre }
      if (!item.voie)
        Object.assign(section.querySelector(`[data-noeud="${item.cle}"]`).style, {
          left: `${x}px`,
          top: `${centre - demi}px`,
          width: `${largeurNoeud}px`,
        })
      y += pas
    })
  })
  const apres = section.getBoundingClientRect()
  const dx = zone.left - cadre.left
  const dy = toile.getBoundingClientRect().top - apres.top
  const bord = facade.right - cadre.left
  const liens = new Map()
  aretes.forEach(({ de, vers, noms }) => {
    const cle = `${de}>${vers}`
    liens.set(cle, { de, vers, noms: [...(liens.get(cle)?.noms ?? []), ...noms] })
  })
  const segment = (x1, y1, x2, y2, noms) =>
    `<i class="lien-declare" data-noms="${noms.join(' ')}" style="left:${x1 + dx}px;top:${y1 + dy - 3}px;width:${Math.hypot(x2 - x1, y2 - y1)}px;transform:rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)"></i>`
  let html = ''
  for (const { de, vers, noms } of liens.values()) {
    const a = pos[de]
    const b = pos[vers]
    html += segment(a.x + largeurNoeud, a.y, b.x, b.y, noms)
    if (vers.startsWith('voie:')) html += segment(b.x, b.y, b.x + largeurNoeud, b.y, noms)
  }
  if (port) {
    const y = pos[port.conteneur.nom].y + dy
    html +=
      filH(bord, y, dx + pos[port.conteneur.nom].x - bord, env.id, debitPort(env)) +
      `<span class="porte${port.internet ? '' : ' fermee'}" style="right:${cadre.width - bord}px;top:${y - 15}px">:${port.numero}</span>`
  }
  reseau.innerHTML = html
}

const ONGLETS = [
  ['', 'En direct'],
  ['logs', 'Logs'],
  ['versions', 'Versions'],
  ['sauvegardes', 'Sauvegardes'],
  ['reglages', 'Réglages'],
]

function teteProjet(env, onglet) {
  const { projet } = env
  return `<div class="projet-tete"><span class="embleme">${icone(projet.icone)}</span><div class="projet-nom"><h1 tabindex="-1">${projet.nom}</h1><p>${alerteDe(env)?.genre === 'panne' && !enCours(env) ? statut('err', `En erreur depuis ${depuis(alerteDe(env).minutes)}`) : statut(V.etatEnv(env))}<a href="https://${projet.adresse}" target="_blank" rel="noreferrer" data-cle="adresse">${env.nom === 'Production' ? '' : 'pre.'}${projet.adresse}</a>${plusieursServeurs() ? `<span>sur <a href="#/serveur/${env.serveur.id}" data-cle="sur">${env.serveur.nom}</a></span>` : ''}</p></div>
${projet.envs.length > 1 ? `<div class="choix" role="group" aria-label="Environnement">${projet.envs.map((item) => `<a href="${lien(item, onglet)}" data-cle="env-${item.id}" ${item === env ? 'aria-current="true"' : ''}>${item.nom}</a>`).join('')}</div>` : ''}
<nav class="choix onglets" aria-label="${projet.nom}">${ONGLETS.map(([cle, nom], index) => `<a href="${lien(env, cle)}" data-cle="onglet-${cle}" aria-keyshortcuts="Alt+${index + 1}" title="Alt ${index + 1}" ${cle === onglet ? 'aria-current="page"' : ''}>${nom}</a>`).join('')}</nav></div>`
}

function volet(env) {
  const actuelle = V.enLigne(env)
  const alerte = alerteDe(env)
  const { suivante } = env
  const nouvelle = suivante.version !== actuelle.version
  if (muetEnv(env))
    return `<aside class="volet bloc"><h2>${env.serveur.nom} est sans nouvelles</h2><p>Dernière version connue : <b class="mono">${actuelle.version}</b>, mise en ligne ${V.ilYA(actuelle.minutes)}. Le site répond peut-être encore.</p><p>Déployer sera possible quand le serveur répondra.</p><div class="gestes"><a class="btn" href="#/serveur/${env.serveur.id}" data-cle="que-faire">Que faire ?</a><a class="btn doux" href="https://${env.projet.adresse}" target="_blank" rel="noreferrer">Ouvrir le site</a></div></aside>`
  if (alerte?.genre === 'panne') {
    const avant = versionPrecedente(env)
    return `<aside class="volet bloc"><h2>${alerte.conteneur.nom} ne répond plus</h2><p>${causeDe(alerte)}</p><p class="erreur mono">${alerte.log}</p><button type="button" class="btn" data-geste="revenir" data-suivre data-env="${env.id}" data-cle="revenir-${env.id}">Revenir à ${avant.version}</button><p class="petit-texte">${avant.version} tournait sans erreur avant ${actuelle.version}. Les données ne changent pas.</p>${nouvelle ? `<div class="aussi"><p><b class="mono">${suivante.version}</b> est prête : « ${suivante.message} ».</p><button type="button" class="btn doux" data-geste="deployer" data-env="${env.id}" data-cle="deployer">Déployer ${suivante.version}</button></div>` : ''}</aside>`
  }
  const refusee = alerte?.genre === 'refusee' ? env.deploiements[0] : null
  const reessai = refusee?.version === suivante.version
  return `<aside class="volet calme"><h2>Version en ligne</h2><p class="grand-chiffre">${actuelle.version}</p><p>${actuelle.message}</p><p class="petit-texte">${actuelle.auteur}, ${V.ilYA(actuelle.minutes)}</p>
${refusee ? `<p class="note">${marque('att')}<span>${refusee.version} n’a pas démarré. Le site n’a pas été coupé. <a href="${lien(env, 'versions')}" data-cle="pourquoi">Voir la cause</a></span></p>` : ''}
${nouvelle ? `<div class="aussi"><p>${reessai ? 'Poussez un correctif, puis réessayez.' : `<b class="mono">${suivante.version}</b> est prête : « ${suivante.message} ».`}</p><button type="button" class="btn lagon" data-geste="deployer" data-env="${env.id}" data-cle="deployer">${icone('rocket')}${reessai ? `Réessayer ${suivante.version}` : `Déployer ${suivante.version}`}</button></div>` : '<p class="petit-texte aussi">C’est la dernière version du dépôt.</p>'}</aside>`
}

function blocPort(env) {
  const trouve = portDe(env)
  if (!trouve) return '<p>Aucun port ouvert.</p>'
  const { port, conteneur } = trouve
  const attente = portsEnAttente.has(env.id)
  const voulu = attente ? !port.internet : port.internet
  return `<div class="port-ligne"><span class="porte-pilule" data-ouvert="${port.internet}"><b class="mono">:${port.numero}</b><span>${port.internet ? 'Tout Internet' : 'Serveur seul'}</span></span><i class="lien-declare"></i><span class="porte-pilule"><b>${conteneur.nom}</b><span>${env.projet.nom}</span></span></div><label class="bascule"><input type="checkbox" role="switch" data-port="${env.id}" data-cle="port-${env.id}" ${voulu ? 'checked' : ''} ${muetEnv(env) ? 'disabled' : ''}><i></i><span>Accessible depuis Internet</span></label>${attente ? `<div class="note attente"><p>${voulu ? 'Ouverture prête' : 'Fermeture prête'}, appliquée au prochain déploiement. D’ici là, le port reste ${port.internet ? 'ouvert' : 'fermé'}.</p><button type="button" class="btn doux" data-geste="appliquer" data-env="${env.id}" data-cle="appliquer">Déployer pour appliquer</button></div>` : ''}`
}

function enDirect(env) {
  const derniere = env.sauvegardes.at(-1)
  const faits = V.etat.activite.filter((item) => item.env === env).slice(0, 3)
  return `<div class="direct">${scene(env)}${volet(env)}</div>
<div class="trois"><section class="bloc" data-bloc-port="${env.id}"><h2>Ouvert à Internet</h2>${blocPort(env)}</section>
<section class="bloc"><h2>Sauvegarde</h2>${derniere ? `<p><b>Cette nuit à ${derniere.heure}</b>, ${derniere.mo} Mo.</p><p>Dernier essai de restauration réussi il y a ${env.sauvegardes.filter((item) => item.testee).at(-1).jours} jours.</p><a href="${lien(env, 'sauvegardes')}" data-cle="vers-sauvegardes">Toutes les sauvegardes</a>` : '<p>Ce projet n’a pas de base de données. Son dépôt suffit pour le remettre en ligne.</p>'}</section>
<section class="bloc"><h2>Derniers changements</h2><ul class="cles">${faits.map((item) => `<li><span>${item.texte}</span><span class="petit-texte">${V.ilYA(item.minutes)}</span></li>`).join('')}</ul></section></div>`
}

const ligneJournal = ({ heure, texte, ton }) =>
  `<li data-ton="${ton}"><time>${heure}</time><span>${texte}</span></li>`

function ecranDeploiement(env) {
  const essai = env.deploiement
  const refuse = ['refuse', 'retour'].includes(essai.statut)
  const reussi = essai.statut === 'reussi'
  const fini = reussi || essai.statut === 'refuse'
  const titre = reussi
    ? `${essai.vers.version} est en ligne.`
    : essai.statut === 'refuse'
      ? `${essai.vers.version} n’a pas démarré.`
      : memeVersion(essai)
        ? `${essai.vers.version} change de réglages`
        : `${essai.avant.version} <span aria-hidden="true">→</span><span class="sr">vers</span> ${essai.vers.version}`
  const duree = V.enLigne(env).duree
  return `<section class="chantier ${refuse ? 'bloc' : 'aplat-lagon'}"><div class="chantier-tete"><div><h2>${titre}</h2><p class="chantier-dit" data-dit>${phraseEssai(env)}</p></div><p class="duree"><b data-secondes>${essai.secondes} s</b>${fini ? '' : `<span>${duree} s la dernière fois</span>`}</p></div>${jauge(essai)}
${essai.statut === 'refuse' ? `<div class="chantier-fin"><p><b>La cause :</b> le module « mjml » manque dans l’image. Ajoutez-le au projet, poussez le correctif, puis réessayez.</p><div class="gestes"><a class="btn" href="${lien(env)}" data-cle="fin">Revenir au projet</a><button type="button" class="btn doux" data-geste="deployer" data-env="${env.id}" data-cle="reessayer">Réessayer</button></div></div>` : ''}${reussi ? `<div class="gestes"><a class="btn" href="https://${env.projet.adresse}" target="_blank" rel="noreferrer" data-cle="fin">Ouvrir le site</a><a class="btn doux" href="#/" data-cle="accueil">Revenir à l’accueil</a></div>` : ''}</section>
${scene(env, true)}
<details class="journal"${essai.statut === 'refuse' ? ' open' : ''}><summary data-cle="journal">${icone('chevron-right')}<b>Journal</b><span class="mono derniere" data-derniere>${essai.logs.at(-1)?.texte ?? ''}</span></summary><ol class="console" data-journal>${essai.logs.map(ligneJournal).join('')}</ol></details>`
}

function rafraichirDeploiement(env) {
  const zone = contenu()
  const section = zone.querySelector('.scene.travaux')
  const essai = env.deploiement
  if (section.dataset.essai !== String(essai.debut) || section.dataset.statut !== essai.statut)
    return ecranProjet(true)
  const modele = document.createElement('div')
  modele.innerHTML = jauge(essai)
  modele.querySelectorAll('li').forEach((item, index) => {
    const cible = zone.querySelector('.chantier .jauge').children[index]
    cible.dataset.pas = item.dataset.pas
    cible.toggleAttribute('aria-current', item.hasAttribute('aria-current'))
    if (item.hasAttribute('aria-current')) cible.setAttribute('aria-current', 'step')
    cible.firstElementChild.style.setProperty(
      '--plein',
      item.firstElementChild.style.getPropertyValue('--plein'),
    )
  })
  mettreTexte(zone.querySelector('[data-dit]'), phraseEssai(env))
  mettreTexte(zone.querySelector('[data-secondes]'), `${essai.secondes} s`)
  mettreTexte(zone.querySelector('[data-derniere]'), essai.logs.at(-1)?.texte ?? '')
  const journal = zone.querySelector('[data-journal]')
  essai.logs
    .slice(journal.children.length)
    .forEach((ligne) => journal.insertAdjacentHTML('beforeend', ligneJournal(ligne)))
  section.classList.toggle('releve', essai.etape === 3)
  section.classList.toggle('renvoi', neufsPartis(env))
  for (const [nom, phase] of Object.entries(essai.services)) {
    const neuve = section.querySelector(`[data-noeud="${nom}"] .nouvelle`)
    if (!neuve || neuve.dataset.phase === phase) continue
    neuve.dataset.phase = phase
    const rond = neuve.querySelector('.disque')
    rond.dataset.phase = phase
    if (phase === 'echec') rond.insertAdjacentHTML('beforeend', croix)
    mettreTexte(neuve.querySelector('[data-phase-texte]'), PHASES[phase])
  }
}

function lignesLog({ nom, image, etat }) {
  if (etat === 'inconnu') return ['Rien reçu depuis la coupure.']
  if (etat === 'err')
    return [
      'Error: connect ECONNREFUSED cache-redis:6379',
      'Nouvel essai dans 5 s',
      'Contrôle de santé : pas de réponse',
    ]
  if (etat === 'stop') return ['Conteneur arrêté']
  if (/postgres|mariadb/.test(image))
    return [
      'checkpoint complete: wrote 42 buffers',
      'connection received: host=api',
      'automatic vacuum of table "commandes"',
    ]
  if (/redis|memcached/.test(image))
    return [
      '1 changes in 3600 seconds. Saving...',
      'Background saving terminated with success',
      'DB saved on disk',
    ]
  if (['web', 'passerelle'].includes(nom))
    return [
      'GET / 200 12 ms',
      'GET /assets/app.css 200 2 ms',
      'GET /favicon.svg 200 1 ms',
      'GET /recherche 200 18 ms',
    ]
  if (['worker', 'taches', 'courriel'].includes(nom))
    return ['Tâche terminée en 84 ms', 'File vide, en attente', 'Nouvelle tâche reçue']
  return ['GET /api/etat 200 4 ms', 'GET /api/liste 200 31 ms', 'POST /api/visites 201 9 ms']
}

let filtreLogs = ''
let logsFiges = false
const ligneFlux = ({ heure, nom, texte, ton }) =>
  `<li data-ton="${ton}"><time>${heure}</time><b>${nom}</b><span>${texte}</span></li>`
function nouvelleLigne(conteneur, recul = 0) {
  const lignes = lignesLog(conteneur)
  return {
    heure: new Date(Date.now() - recul).toLocaleTimeString('fr-FR'),
    nom: conteneur.nom,
    texte: lignes[Math.floor(Math.random() * lignes.length)],
    ton: conteneur.etat === 'err' ? 'err' : '',
  }
}

function ecranLogs(env, service) {
  filtreLogs = env.conteneurs.some((item) => item.nom === service) ? service : ''
  logsFiges = false
  const choisis = env.conteneurs.filter((item) => !filtreLogs || item.nom === filtreLogs)
  const lignes = Array.from({ length: 22 }, (_, index) =>
    nouvelleLigne(choisis[index % choisis.length], (22 - index) * 2100),
  )
  return `<div class="logs-outils"><div class="choix" role="group" aria-label="Service"><a href="${lien(env, 'logs')}" data-cle="log-tous" ${filtreLogs ? '' : 'aria-current="true"'}>Tous</a>${env.conteneurs.map((item) => `<a href="${lien(env, 'logs')}/${item.nom}" data-cle="log-${item.nom}" ${item.nom === filtreLogs ? 'aria-current="true"' : ''}>${item.etat === 'err' ? marque('err') : ''}${item.nom}</a>`).join('')}</div><div class="gestes"><button type="button" class="btn sur-page" data-geste="figer" data-cle="figer" aria-pressed="false">Figer</button><a class="btn sur-page" href="${lien(env, 'terminal')}/${filtreLogs || env.conteneurs[0].nom}" data-cle="vers-terminal">${icone('square-terminal')}Terminal</a></div></div>
${muetEnv(env) ? `<p class="bloc">${env.serveur.nom} n’envoie plus rien depuis ${env.serveur.depuis} min. Les logs reprendront à son retour.</p>` : `<ol class="console haute" data-flux tabindex="0" aria-label="Logs en direct">${lignes.map(ligneFlux).join('')}</ol>`}`
}

function ecranTerminal(env, service) {
  const conteneur = env.conteneurs.find((item) => item.nom === service) ?? env.conteneurs[0]
  return `<section class="terminal"><h2>Terminal de ${conteneur.nom}</h2><p>Les commandes agissent sur le conteneur en service. Un fichier modifié hors d’un volume disparaît au prochain déploiement.</p><div class="console haute"><ol data-terminal><li><span>Connecté à ${conteneur.nom} (${conteneur.image})</span></li></ol><form data-formulaire="terminal"><label class="sr" for="commande">Commande</label><span aria-hidden="true">$</span><input id="commande" class="mono" autocomplete="off" spellcheck="false" placeholder="ls"></form></div></section>`
}

const LIBELLE_VERSION = {
  'en-ligne': ['ok', 'En ligne'],
  refusee: ['att', 'Refusée'],
  remplacee: ['stop', 'Remplacée'],
}

function ecranVersions(env) {
  const actuelle = V.enLigne(env)
  const muet = muetEnv(env)
  const enPanne = alerteDe(env)?.genre === 'panne'
  const { suivante } = env
  return `${suivante.version !== actuelle.version && !muet ? `<section class="prochaine calme"><div><h2 class="grand-chiffre">${suivante.version}</h2><p>${suivante.message}</p><p class="petit-texte">${suivante.auteur}, commit <span class="mono">${suivante.commit}</span></p></div><button type="button" class="btn lagon" data-geste="deployer" data-env="${env.id}" data-cle="deployer">${icone('rocket')}Déployer ${suivante.version}</button></section>` : ''}
<ol class="versions">${env.deploiements
    .map((item, index) => {
      const [etat, mot] = LIBELLE_VERSION[item.etat]
      const conseillee = enPanne && item === versionPrecedente(env)
      return `<li><b class="mono">${item.version}</b><div><p>${item.message}</p><p class="petit-texte">${item.auteur}, ${V.ilYA(item.minutes)}, en ${item.duree} s</p>${item.cause ? `<p class="erreur mono">${item.cause}</p>` : ''}</div>${muet && item.etat === 'en-ligne' ? statut('inconnu', 'Dernière connue') : enPanne && item === actuelle ? statut('err') : statut(etat, mot)}${item.etat === 'remplacee' && !muet ? `<button type="button" class="btn ${conseillee ? '' : 'doux'}" data-geste="revenir" data-suivre data-index="${index}" data-env="${env.id}" data-cle="revenir-${index}">Revenir à ${item.version}</button>` : '<span></span>'}</li>`
    })
    .join('')}</ol>`
}

let jourChoisi = 13
const nomJour = ({ jours }) =>
  jours === 0 ? 'Cette nuit' : jours === 1 ? 'La nuit dernière' : `Il y a ${jours} jours`
const detailSauvegarde = (item) =>
  `${item.heure}, ${item.mo} Mo, ${item.testee ? 'restauration essayée avec succès' : 'copie vérifiée'}`

function ecranSauvegardes(env) {
  if (!env.sauvegardes.length)
    return '<section class="bloc"><h2>Rien à sauvegarder ici</h2><p>Ce projet n’a pas de base de données. Pour le remettre en ligne, son dépôt suffit.</p></section>'
  const choisie = env.sauvegardes[jourChoisi]
  const max = Math.max(...env.sauvegardes.map((item) => item.mo))
  return `<section class="sauvegardes bloc"><div class="sauve-tete"><div><h2 class="grand-chiffre" data-jour>${nomJour(choisie)}</h2><p data-detail>${detailSauvegarde(choisie)}</p></div>${muetEnv(env) ? `<p>Restauration possible au retour de ${env.serveur.nom}.</p>` : `<button type="button" class="btn" data-geste="restaurer" data-env="${env.id}" data-cle="restaurer">Restaurer</button>`}</div>
<div class="trame-jours" role="radiogroup" aria-label="Sauvegarde à restaurer">${env.sauvegardes.map((item, index) => `<button type="button" role="radio" aria-checked="${index === jourChoisi}" tabindex="${index === jourChoisi ? 0 : -1}" data-jour-index="${index}" data-cle="jour-${index}" aria-label="${nomJour(item)}, ${detailSauvegarde(item)}"><span style="--rangs:${Math.round((item.mo / max) * 9)}"></span><b>${item.testee ? icone('check') : ''}</b></button>`).join('')}</div><p class="petit-texte">Une colonne par nuit, sa hauteur suit la taille de la copie. La coche signale une restauration essayée.</p></section>`
}

function ecranReglages(env) {
  const images = env.conteneurs.filter(
    (item, index, tous) => tous.findIndex((autre) => autre.image === item.image) === index,
  )
  return `<div class="reglages"><section class="bloc" data-bloc-port="${env.id}"><h2>Ports</h2>${blocPort(env)}</section>
<section class="bloc"><h2>Variables</h2><ul class="cles"><li><span class="mono">URL_PUBLIQUE</span><span class="mono">https://${env.projet.adresse}</span></li><li><span class="mono">LANGUE</span><span class="mono">fr</span></li>${env.sauvegardes.length ? '<li><span class="mono">BASE_MOT_DE_PASSE</span><span>Secret, jamais affiché</span></li>' : ''}</ul></section>
<section class="bloc"><h2>Failles connues des images</h2><ul class="cles">${images.map((item) => `<li><span class="mono">${item.image.split('/').at(-1)}</span>${/postgres/.test(item.image) ? statut('att', '1, corrigée en 17.7') : statut('ok', 'Aucune')}</li>`).join('')}</ul></section>
<section class="bloc"><h2>Arrêter ${env.projet.nom}</h2><p>Le site ne répondra plus. Les données restent sur le serveur et vous pourrez le relancer.</p><button type="button" class="btn doux" data-geste="arreter" data-env="${env.id}" data-cle="arreter">Arrêter…</button></section></div>`
}

function ecranProjet(force = false) {
  const [, , , onglet = '', service] = route()
  const env = envDeLaRoute()
  if (!env) return ecranAbsent()
  if (onglet === 'deploiement' && !env.deploiement && !muetEnv(env))
    return void V.deployer(env, { echec: simulerEchec })
  const deploiement = onglet === 'deploiement' && env.deploiement
  if (
    deploiement &&
    force !== true &&
    contenu().querySelector(`.scene.travaux[data-scene="${env.id}"]`)
  )
    return rafraichirDeploiement(env)
  const journalOuvert = contenu().querySelector('.journal')?.open
  const corps =
    {
      logs: () => ecranLogs(env, service),
      terminal: () => ecranTerminal(env, service),
      versions: () => ecranVersions(env),
      sauvegardes: () => ecranSauvegardes(env),
      reglages: () => ecranReglages(env),
    }[onglet] ?? (() => enDirect(env))
  poser(
    `${teteProjet(env, { deploiement: '', terminal: 'logs' }[onglet] ?? onglet)}${deploiement ? ecranDeploiement(env) : corps()}`,
  )
  if (deploiement && journalOuvert) contenu().querySelector('.journal').open = true
  const flux = contenu().querySelector('[data-flux]')
  if (flux) flux.scrollTop = flux.scrollHeight
}

let essaisJoindre = 0
const nettoyes = new Set()
function ecranServeur() {
  const serveur = V.serveur(route()[1])
  if (!serveur) return ecranAbsent()
  const largeur = contenu().clientWidth
  const envs = V.envsDe(serveur)
  if (serveur.etat === 'inconnu')
    return poser(`<div class="etat"><div class="etat-dit"><h1 tabindex="-1">${serveur.nom} est sans nouvelles.</h1><p class="suite">Dernier contact ${V.ilYA(serveur.depuis)}. Vercio ne sait pas si ses ${envs.length} projets tournent encore.</p></div><div class="etat-outils reprise"><p class="essai" role="status" data-essai>${essaisJoindre ? 'Toujours pas de réponse. Prochain essai dans 30 s.' : 'Vercio réessaie toutes les 30 s.'}</p><button type="button" class="btn" data-geste="joindre" data-cle="joindre">Réessayer maintenant</button></div></div>
${lieu(serveur, 'grand', largeur, true)}
<div class="trois"><section class="bloc"><h2>Ce que vous pouvez faire</h2><ol class="pas"><li><b>Ouvrez un de ses sites :</b> ${envs.map((env) => `<a href="https://${env.projet.adresse}" target="_blank" rel="noreferrer">${env.projet.nom}</a>`).join(', ')}. S’il répond, seul le lien avec Vercio est coupé.</li><li><b>Vérifiez que la machine est allumée</b> chez votre hébergeur.</li><li><b>Connectez-vous</b> et regardez si Docker tourne.<span class="commande"><code class="mono">ssh root@${serveur.ip}</code><button type="button" class="btn doux" data-geste="copier" data-texte="ssh root@${serveur.ip}" data-cle="copier">Copier</button></span></li></ol></section>
<section class="bloc"><h2>Ce que l’on sait encore</h2><ul class="cles">${envs.map((env) => `<li><a href="${lien(env)}" data-cle="su-${env.id}">${env.projet.nom}</a><span><span class="mono">${V.enLigne(env).version}</span>, sauvegardé cette nuit</span></li>`).join('')}<li><span>Disque au dernier contact</span><span>${serveur.libre} Go libres</span></li></ul></section>
<section class="bloc"><h2>En attendant</h2><ul class="simple"><li>Impossible de déployer vers ${serveur.nom}.</li><li>Aucune nouvelle sauvegarde de ses projets.</li><li>Vous recevez une seule alerte, pas une par projet.</li></ul></section></div>`)
  const plein = 1 - serveur.libre / serveur.disque
  const presquePlein = V.attention().some(
    (item) => item.genre === 'disque' && item.serveur === serveur,
  )
  const propre = nettoyes.has(serveur.id)
  poser(`<div class="etat"><div class="etat-dit"><h1 tabindex="-1">${serveur.nom}</h1><p class="suite">${serveur.lieu}, ${serveur.coeurs} processeurs, ${serveur.memoire} Go de mémoire, <span class="mono">${serveur.ip}</span></p></div>${presquePlein ? `<div class="etat-outils"><p class="alerte-disque">${marque('att')}<span>Plus que ${serveur.libre} Go libres sur ${serveur.disque}</span></p><button type="button" class="btn" data-geste="nettoyer" data-cle="nettoyer">Libérer 23 Go…</button></div>` : ''}</div>${lieu(serveur, 'grand', largeur, true)}
<div class="trois"><section class="bloc"><h2>Disque</h2><p class="grand-chiffre">${serveur.libre} Go libres</p><div class="niveau" role="img" aria-label="${pourcent(plein * 100)} utilisé"><i style="--plein:${plein}"></i></div><p>${propre ? 'Rien à nettoyer pour le moment.' : '23 Go d’images ne servent plus à aucun projet.'}</p>${propre || presquePlein ? '' : '<button type="button" class="btn doux" data-geste="nettoyer" data-cle="nettoyer">Libérer 23 Go…</button>'}</section>
<section class="bloc"><h2>Docker ${serveur.docker}</h2><p>À jour. Une mise à jour de Docker redémarre tous les conteneurs de ce serveur : comptez une courte coupure.</p></section>
<section class="bloc"><h2>Place disponible</h2><p>Il reste ${Math.round(serveur.memoire * (1 - serveur.mem / 100))} Go de mémoire pour d’autres projets.</p><a class="btn doux" href="#/nouveau" data-cle="nouveau-ici">Nouveau projet</a></section></div>`)
}

function ecranActivite() {
  const etats = {
    'en-ligne': ['ok', 'En ligne'],
    refusee: ['att', 'Refusée'],
    panne: ['err', 'En erreur'],
    inconnu: ['inconnu', 'Sans nouvelles'],
    remplacee: ['stop', 'Remplacée'],
  }
  poser(
    `<div class="etat"><div class="etat-dit"><h1 tabindex="-1">Activité</h1></div></div><ol class="versions activite">${V.etat.activite
      .slice(0, 20)
      .map(
        (item) =>
          `<li><span class="petit-texte">${V.ilYA(item.minutes)}</span><p><a href="${item.env ? lien(item.env) : `#/serveur/${item.serveur.id}`}">${item.env ? `${item.env.projet.nom}${nomEnv(item.env) ? `, ${item.env.nom}` : ''}` : item.serveur.nom}</a></p><div><p>${item.texte}</p><p class="petit-texte">${item.detail}${item.auteur ? `, par ${item.auteur}` : ''}</p></div>${statut(...etats[item.etat])}</li>`,
      )
      .join('')}</ol>`,
  )
}

function ecranParametres() {
  const ligne = (a, b) => `<li><span>${a}</span><span>${b}</span></li>`
  poser(`<div class="etat"><div class="etat-dit"><h1 tabindex="-1">Paramètres</h1></div></div><div class="reglages"><section class="bloc"><h2>Personnes</h2><ul class="cles">${ligne('Camille', 'Administrateur')}${ligne('Inès', 'Déployeur')}${ligne('Malo', 'Déployeur')}${ligne('Agence Nord', 'Lecteur')}</ul></section>
<section class="bloc"><h2>${plusieursServeurs() ? 'Serveurs' : 'Serveur'}</h2><ul class="cles">${V.etat.serveurs.map((item) => `<li><a href="#/serveur/${item.id}">${item.nom}</a>${statut(item.etat === 'inconnu' ? 'inconnu' : 'ok', item.etat === 'inconnu' ? 'Sans nouvelles' : 'Relié')}</li>`).join('')}</ul></section>
<section class="bloc"><h2>Alertes</h2><ul class="cles">${ligne('Un projet tombe', 'E-mail et Slack')}${ligne('Un serveur est sans nouvelles', 'E-mail et Slack')}${ligne('Un disque est presque plein', 'E-mail')}</ul></section>
<section class="bloc"><h2>Vercio</h2><p>Version 0.2.10, à jour. Vercio se sauvegarde chaque nuit à 02:30.</p></section></div>`)
}

let depotLu = false
function ecranNouveau() {
  const serveurs = V.etat.serveurs.filter((item) => item.etat === 'ok')
  const services = [
    ['web', 90],
    ['api', 180],
    ['db', 260],
  ]
    .map(
      ([nom, mem]) =>
        `<span class="point"><span class="place"><i class="disque" data-etat="ok" style="--d:${taillePoint({ mem })}px"></i></span><span class="nom">${nom}</span></span>`,
    )
    .join('')
  poser(`<div class="etat"><div class="etat-dit"><h1 tabindex="-1">Nouveau projet</h1><p class="suite">Donnez l’adresse d’un dépôt qui contient un fichier Docker Compose.</p></div></div><form class="nouveau" data-formulaire="nouveau"><div class="bloc"><label for="depot">Adresse du dépôt</label><input id="depot" class="champ mono" value="https://gitlab.com/atelier/reservations" autocomplete="off" spellcheck="false">${plusieursServeurs() ? `<fieldset><legend>Où l’installer ?</legend><div class="lieux-choix">${serveurs.map((item, index) => `<label><input type="radio" name="lieu" value="${item.id}" ${index ? '' : 'checked'}><span><b>${item.nom}</b><span>${Math.round(item.memoire * (1 - item.mem / 100))} Go de mémoire et ${item.libre} Go de disque libres</span></span></label>`).join('')}</div></fieldset>` : ''}<button class="btn" data-cle="verifier">${depotLu ? 'Installer le projet' : 'Lire le dépôt'}</button></div>
<div class="apercu-piece ${depotLu ? 'nuit' : 'muet'}" role="status">${depotLu ? `<article class="piece"><div class="piece-tete"><h2>Réservations</h2></div><div class="points">${services}</div></article><p>3 services trouvés. web sera ouvert à Internet sur le port 8120.</p>` : '<p>Les services du dépôt apparaîtront ici, avant toute installation.</p>'}</div></form>`)
}

const ecranAbsent = () =>
  poser(
    '<div class="etat"><div class="etat-dit"><h1 tabindex="-1">Introuvable</h1><p class="suite">Ce projet ou ce serveur n’existe pas dans cette installation.</p></div><div class="etat-outils"><a class="btn" href="#/">Revenir à l’accueil</a></div></div>',
  )

const ECRANS = {
  projet: ecranProjet,
  serveur: ecranServeur,
  activite: ecranActivite,
  parametres: ecranParametres,
  nouveau: ecranNouveau,
}
const afficher = () => (ECRANS[route()[0]] ?? ecranAccueil)()

function tete() {
  const [page = ''] = route()
  const liens = [
    ['', 'Accueil'],
    ['activite', 'Activité'],
    ['parametres', 'Paramètres'],
  ]
    .map(
      ([cle, nom]) =>
        `<a href="#/${cle}" ${cle === page || (!cle && !['activite', 'parametres'].includes(page)) ? 'aria-current="page"' : ''}>${nom}</a>`,
    )
    .join('')
  const pause = racineHtml.classList.contains('pause')
  app.querySelector('.tete').innerHTML =
    `<a class="logo" href="#/" aria-label="Vercio, accueil">${logo()}</a><nav class="choix" aria-label="Principal">${liens}</nav><button type="button" class="chercher" data-geste="chercher" data-cle="chercher" aria-label="Rechercher">${icone('search')}<span>Rechercher</span><kbd>Ctrl K</kbd></button><details class="compte"><summary data-cle="compte" aria-label="Menu du compte de Camille"><span aria-hidden="true">C</span></summary><div class="menu"><div class="menu-nav">${liens}</div><button type="button" data-geste="mouvement" data-cle="mouvement">${icone(pause ? 'play' : 'pause')}${pause ? 'Relancer les animations' : 'Mettre les animations en pause'}</button></div></details>`
}

let minuteBulle = 0
function annoncer(texte, visible = false) {
  mettreTexte(document.getElementById('annonce'), texte)
  if (!visible) return
  const bulle = document.getElementById('bulle')
  bulle.textContent = texte
  bulle.hidden = false
  clearTimeout(minuteBulle)
  minuteBulle = setTimeout(() => (bulle.hidden = true), 5000)
}

let ouverture = null
const trouverConteneur = (id) =>
  V.envs()
    .flatMap((env) => env.conteneurs)
    .find((item) => item.id === id)

const gestesFiche = (conteneur) =>
  etatAffiche(conteneur) === 'inconnu'
    ? `<a class="btn" href="#/serveur/${conteneur.env.serveur.id}">Que faire ?</a>`
    : `<a class="btn" href="${lien(conteneur.env, 'logs')}/${conteneur.nom}">Logs</a><a class="btn sur-page" href="${lien(conteneur.env, 'terminal')}/${conteneur.nom}">Terminal</a><button type="button" class="btn sur-page" data-geste="redemarrer" data-cle="redemarrer">Redémarrer</button>`

function contenuFiche(conteneur) {
  const { env } = conteneur
  const etat = etatAffiche(conteneur)
  const mesure = (nom, valeur, cle = '') =>
    `<div><dt>${nom}</dt><dd data-fiche="${cle}">${valeur}</dd></div>`
  const [port] = conteneur.ports
  return `<div class="fiche-tete"><div><h2 id="fiche-titre">${conteneur.nom}</h2><p><a href="${lien(env)}">${env.projet.nom}${nomEnv(env) ? `, ${env.nom}` : ''}</a></p></div><button type="button" class="fermer" data-geste="fermer-fiche" data-cle="fermer-fiche" aria-label="Fermer">${icone('x')}</button></div>
${statut(etat, { ok: 'En marche', err: 'Ne répond plus', stop: 'Arrêté', cours: 'Démarre', inconnu: 'Sans nouvelles' }[etat])}
<dl>${etat === 'inconnu' ? mesure('Mémoire au dernier contact', `${conteneur.mem} Mo`) : `${mesure('Processeur', pourcent(cpuDe(conteneur)), 'cpu')}${mesure('Mémoire', etat === 'ok' ? `${conteneur.mem} Mo` : '0 Mo')}${mesure('Réseau', V.debit(netDe(conteneur)), 'net')}`}${mesure('Port', port ? `<span class="mono">:${port.numero}</span>` : 'Aucun')}</dl>
${etat === 'ok' ? '<p class="petit-texte">Plus le point est gros, plus ce service utilise de mémoire.</p>' : ''}
<p class="fiche-image mono">${conteneur.image}</p>
<ol class="console">${lignesLog(conteneur)
    .slice(0, 3)
    .map((texte) => `<li data-ton="${/ECONN/.test(texte) ? 'err' : ''}"><span>${texte}</span></li>`)
    .join('')}</ol>
<div class="gestes" data-gestes-fiche>${gestesFiche(conteneur)}</div>`
}

function ouvrirFiche(bouton) {
  const conteneur = trouverConteneur(bouton.dataset.conteneur)
  const fiche = document.getElementById('fiche')
  document.querySelectorAll('[data-choisi]').forEach((item) => item.removeAttribute('data-choisi'))
  bouton.setAttribute('data-choisi', '')
  ouverture = { conteneur, cle: bouton.dataset.cle }
  fiche.innerHTML = contenuFiche(conteneur)
  fiche.hidden = false
  if (estMobile()) fiche.removeAttribute('style')
  else {
    const zone = (
      bouton.querySelector('.disque') && !bouton.classList.contains('pilule')
        ? bouton.querySelector('.disque')
        : bouton
    ).getBoundingClientRect()
    const { offsetWidth: l, offsetHeight: h } = fiche
    const x =
      zone.right + 14 + l < innerWidth - 12 ? zone.right + 14 : Math.max(12, zone.left - 14 - l)
    const y = Math.max(12, Math.min(zone.top - 40, innerHeight - h - 12))
    Object.assign(fiche.style, { left: `${x + scrollX}px`, top: `${y + scrollY}px` })
  }
  fiche.focus({ preventScroll: true })
}

function fermerFiche(rendreFocus = true) {
  if (!ouverture) return
  const { cle } = ouverture
  ouverture = null
  document.getElementById('fiche').hidden = true
  document.querySelectorAll('[data-choisi]').forEach((item) => item.removeAttribute('data-choisi'))
  if (rendreFocus)
    document.querySelector(`[data-cle="${CSS.escape(cle)}"]`)?.focus({ preventScroll: true })
}

function confirmer({ titre, texte, action, faire }) {
  const boite = document.getElementById('confirmation')
  boite.innerHTML = `<h2 id="confirmation-titre">${titre}</h2><p>${texte}</p><div class="gestes"><button type="button" class="btn" data-oui>${action}</button><button type="button" class="btn sur-page" data-non autofocus>Annuler</button></div>`
  boite.querySelector('[data-non]').onclick = () => boite.close()
  boite.querySelector('[data-oui]').onclick = () => {
    boite.close()
    faire()
  }
  boite.showModal()
}

function actionsRapides() {
  const nomComplet = (env) =>
    `${env.projet.nom}${nomEnv(env) && env.nom !== 'Production' ? `, ${env.nom}` : ''}`
  return parUrgence(V.envs(), V.etatEnv).flatMap((env) => {
    const nom = nomComplet(env)
    const de = /^[aeiouyéèê]/i.test(nom) ? 'd’' : 'de '
    const libre = !muetEnv(env) && !enCours(env)
    const avant = versionPrecedente(env)
    const { suivante } = env
    return [
      libre &&
        suivante.version !== V.enLigne(env).version && {
          nom: `Déployer ${nom} ${suivante.version}`,
          detail: suivante.message,
          mots: 'mettre en ligne deploy',
          dessin: 'rocket',
          geste: 'deployer',
          env,
        },
      libre &&
        avant && {
          nom: `Revenir à ${avant.version}, ${nom}`,
          detail: `${V.enLigne(env).version} en ligne`,
          mots: 'retour arrière rollback annuler',
          dessin: 'undo-2',
          geste: 'revenir',
          env,
        },
      {
        nom: `Logs ${de}${nom}`,
        detail: '',
        mots: 'journal erreurs',
        dessin: 'scroll-text',
        href: lien(env, 'logs'),
      },
      env.sauvegardes.length && {
        nom: `Sauvegardes ${de}${nom}`,
        detail: '',
        mots: 'restaurer copie backup',
        dessin: 'archive',
        href: lien(env, 'sauvegardes'),
      },
    ].filter(Boolean)
  })
}

function resultats(texte) {
  const simple = (mot) =>
    mot
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const mots = simple(texte).split(/\s+/).filter(Boolean)
  const entrees = [
    ...parUrgence(V.envs(), V.etatEnv).map((env) => ({
      nom: `${env.projet.nom}${nomEnv(env) ? `, ${env.nom}` : ''}`,
      detail: plusieursServeurs() ? env.serveur.nom : V.enLigne(env).version,
      etat: V.etatEnv(env),
      href: lien(env),
    })),
    ...V.etat.serveurs.map((item) => ({
      nom: item.nom,
      detail: 'Serveur',
      etat: item.etat === 'inconnu' ? 'inconnu' : 'ok',
      href: `#/serveur/${item.id}`,
    })),
    { nom: 'Nouveau projet', detail: 'Installer', href: '#/nouveau' },
    { nom: 'Activité', detail: 'Page', href: '#/activite' },
    ...(mots.length ? actionsRapides() : []),
  ]
  const debute = (item) => simple(item.nom).startsWith(mots[0] ?? '')
  const trouves = entrees
    .filter((item) => mots.every((mot) => simple(`${item.nom} ${item.mots ?? ''}`).includes(mot)))
    .sort((a, b) => debute(b) - debute(a))
    .slice(0, 8)
  const ligne = (item) => {
    const dedans = `${item.etat ? marque(item.etat) : icone(item.dessin ?? 'arrow-right')}<span>${item.nom}</span><span class="petit-texte">${item.detail}</span>`
    return item.geste
      ? `<li><button type="button" data-geste="proposer" data-action="${item.geste}" data-env="${item.env.id}">${dedans}</button></li>`
      : `<li><a href="${item.href}">${dedans}</a></li>`
  }
  return trouves.length
    ? trouves.map(ligne).join('')
    : '<li class="rien">Aucun projet, serveur ou action à ce nom.</li>'
}

function ouvrirRecherche() {
  const boite = document.getElementById('recherche')
  if (boite.open) return
  fermerFiche(false)
  boite.innerHTML = `<label class="sr" for="requete">Rechercher un projet, un serveur ou une action</label><input id="requete" class="champ" placeholder="Projet, serveur ou action" autocomplete="off"><ul>${resultats('')}</ul><p class="raccourcis petit-texte"><span><kbd>↓</kbd> parcourir</span><span><kbd>Alt L</kbd> plan ou liste</span><span><kbd>Alt 1</kbd> à <kbd>5</kbd> onglets d’un projet</span></p>`
  boite.showModal()
}

app.innerHTML =
  '<a class="saut" href="#contenu">Aller au contenu</a><header class="tete"></header><main id="contenu"></main><p id="annonce" class="sr" role="status"></p><p id="bulle" class="bulle" hidden></p><div id="fiche" class="fiche" role="dialog" aria-labelledby="fiche-titre" tabindex="-1" hidden></div><dialog id="recherche" class="recherche" aria-label="Rechercher"></dialog><dialog id="confirmation" class="confirmation" aria-labelledby="confirmation-titre"></dialog>'

function lancer(env, options) {
  V.deployer(env, options)
  aller(`projet/${env.id}/deploiement`)
}

function changerVue(enListe) {
  affichageListe = enListe
  ecranAccueil()
}

const GESTES = {
  plan: () => changerVue(false),
  liste: () => changerVue(true),
  chercher: ouvrirRecherche,
  mouvement: () => {
    racineHtml.classList.toggle('pause')
    tete()
    app.querySelector('.compte').open = true
    app.querySelector('[data-cle="mouvement"]').focus()
  },
  deployer: ({ dataset }) => lancer(V.env(dataset.env), { echec: simulerEchec }),
  appliquer: ({ dataset }) => lancer(V.env(dataset.env), { vers: V.enLigne(V.env(dataset.env)) }),
  revenir: ({ dataset }) => {
    const env = V.env(dataset.env)
    const options = {
      vers: dataset.index ? env.deploiements[Number(dataset.index)] : versionPrecedente(env),
      retour: true,
    }
    if ('suivre' in dataset) lancer(env, options)
    else V.deployer(env, options)
  },
  proposer: ({ dataset }) => {
    const env = V.env(dataset.env)
    const actuelle = V.enLigne(env).version
    const retour = dataset.action === 'revenir'
    const { version } = retour ? versionPrecedente(env) : env.suivante
    const nom = `${env.projet.nom}${nomEnv(env) ? `, ${env.nom}` : ''}`
    document.getElementById('recherche').close()
    confirmer({
      titre: retour ? `Revenir à ${version} ?` : `Déployer ${version} ?`,
      texte: `${nom} est en ${actuelle}. Cette version reste en place tant que ${version} n’est pas prête. Les données ne changent pas.`,
      action: retour ? `Revenir à ${version}` : `Déployer ${version}`,
      faire: () => GESTES[dataset.action]({ dataset: { env: env.id, suivre: '' } }),
    })
  },
  'fermer-fiche': () => fermerFiche(),
  redemarrer: () => {
    const zone = document.querySelector('[data-gestes-fiche]')
    const { nom } = ouverture.conteneur
    zone.innerHTML = `<p>${nom} ne répondra pas pendant quelques secondes.</p><button type="button" class="btn" data-geste="redemarrer-oui">Redémarrer ${nom}</button><button type="button" class="btn sur-page" data-geste="redemarrer-non">Annuler</button>`
    zone.querySelector('button').focus()
  },
  'redemarrer-non': () => {
    document.querySelector('[data-gestes-fiche]').innerHTML = gestesFiche(ouverture.conteneur)
    document.querySelector('[data-geste="redemarrer"]').focus()
  },
  'redemarrer-oui': () => {
    annoncer(`${ouverture.conteneur.nom} redémarre.`)
    V.agir(ouverture.conteneur, 'redemarrer')
  },
  figer: (bouton) => {
    logsFiges = !logsFiges
    bouton.setAttribute('aria-pressed', logsFiges)
    bouton.textContent = logsFiges ? 'Reprendre' : 'Figer'
  },
  arreter: ({ dataset }) => {
    const env = V.env(dataset.env)
    confirmer({
      titre: `Arrêter ${env.projet.nom} ?`,
      texte: `${env.projet.adresse} ne répondra plus tant que vous ne l’aurez pas relancé. Les données sont gardées.`,
      action: `Arrêter ${env.projet.nom}`,
      faire: () => {
        env.conteneurs.forEach((item) => V.agir(item, 'arreter'))
        annoncer(`${env.projet.nom} est arrêté.`, true)
      },
    })
  },
  restaurer: ({ dataset }) => {
    const choisie = V.env(dataset.env).sauvegardes[jourChoisi]
    confirmer({
      titre: `Restaurer la copie : ${nomJour(choisie).toLowerCase()} ?`,
      texte:
        'Ce qui a été écrit depuis sera remplacé. Vercio garde d’abord une copie des données actuelles.',
      action: 'Restaurer',
      faire: () =>
        annoncer('Restauration lancée. Une copie des données actuelles est gardée.', true),
    })
  },
  nettoyer: () => {
    const serveur = V.serveur(route()[1])
    confirmer({
      titre: `Libérer 23 Go sur ${serveur.nom} ?`,
      texte:
        'Vercio supprime les images des anciennes versions. Vous ne pourrez plus revenir qu’aux cinq dernières versions de chaque projet. Aucun site n’est coupé.',
      action: 'Libérer 23 Go',
      faire: () => {
        serveur.libre += 23
        nettoyes.add(serveur.id)
        afficher()
        contenu().querySelector('h1').focus({ preventScroll: true })
        annoncer(`23 Go libérés. ${serveur.nom} a maintenant ${serveur.libre} Go libres.`, true)
      },
    })
  },
  joindre: async (bouton) => {
    bouton.disabled = true
    bouton.textContent = 'Connexion…'
    await new Promise((resolve) => setTimeout(resolve, 1800))
    essaisJoindre++
    if (!bouton.isConnected) return
    bouton.disabled = false
    bouton.textContent = 'Réessayer maintenant'
    bouton.focus()
    mettreTexte(
      document.querySelector('[data-essai]'),
      'Toujours pas de réponse. Prochain essai dans 30 s.',
    )
  },
  copier: async ({ dataset }) => {
    try {
      await navigator.clipboard.writeText(dataset.texte)
      annoncer('Commande copiée.', true)
    } catch {
      annoncer('Copie impossible. Sélectionnez la commande à la main.', true)
    }
  },
}

document.addEventListener('click', (event) => {
  const point = event.target.closest('[data-conteneur]')
  if (point) return ouvrirFiche(point)
  if (ouverture && !event.target.closest('#fiche')) fermerFiche(false)
  if (!event.target.closest('.compte') || event.target.closest('.menu a'))
    app.querySelector('.compte').open = false
  const geste = event.target.closest('[data-geste]')
  if (geste) return GESTES[geste.dataset.geste](geste)
  const jour = event.target.closest('[data-jour-index]')
  if (jour) return choisirJour(Number(jour.dataset.jourIndex))
  if (event.target.closest('.saut')) {
    event.preventDefault()
    return contenu().querySelector('h1')?.focus()
  }
  if (event.target.tagName === 'DIALOG') event.target.close()
  if (event.target.closest('#recherche a')) document.getElementById('recherche').close()
})

function choisirJour(index) {
  jourChoisi = Math.max(0, Math.min(13, index))
  const choisie = envDeLaRoute().sauvegardes[jourChoisi]
  document.querySelectorAll('[data-jour-index]').forEach((bouton, position) => {
    bouton.setAttribute('aria-checked', position === jourChoisi)
    bouton.tabIndex = position === jourChoisi ? 0 : -1
  })
  document.querySelector(`[data-jour-index="${jourChoisi}"]`).focus()
  mettreTexte(document.querySelector('[data-jour]'), nomJour(choisie))
  mettreTexte(document.querySelector('[data-detail]'), detailSauvegarde(choisie))
}

document.addEventListener('change', (event) => {
  const { port } = event.target.dataset
  if (!port) return
  const env = V.env(port)
  if (portsEnAttente.has(port)) portsEnAttente.delete(port)
  else portsEnAttente.add(port)
  const bloc = document.querySelector(`[data-bloc-port="${port}"]`)
  bloc.innerHTML = bloc.querySelector('h2').outerHTML + blocPort(env)
  bloc.querySelector('input').focus()
  annoncer(
    portsEnAttente.has(port)
      ? 'Changement prêt, appliqué au prochain déploiement.'
      : 'Changement annulé.',
  )
})

document.addEventListener('input', (event) => {
  if (event.target.id === 'requete')
    document.querySelector('#recherche ul').innerHTML = resultats(event.target.value)
})

document.addEventListener('submit', (event) => {
  const { formulaire } = event.target.dataset
  if (!formulaire) return
  event.preventDefault()
  if (formulaire === 'terminal') {
    const champ = event.target.querySelector('input')
    const commande = champ.value.trim() || 'ls'
    const reponse =
      {
        ls: 'app  node_modules  package.json',
        date: new Date().toString(),
        ps: 'PID 1  node server.js',
      }[commande] ?? `sh: ${commande.split(' ')[0]}: not found`
    for (const texte of [`$ ${commande}`, reponse]) {
      const ligne = document.createElement('li')
      ligne.textContent = texte
      document.querySelector('[data-terminal]').append(ligne)
    }
    champ.value = ''
  }
  if (formulaire === 'nouveau') {
    if (depotLu) return annoncer('Installation demandée.', true)
    depotLu = true
    ecranNouveau()
  }
})

document.addEventListener('keydown', (event) => {
  const commande = event.ctrlKey || event.metaKey
  if (commande && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    return ouvrirRecherche()
  }
  if (event.altKey && event.code === 'KeyL' && !route().length) {
    event.preventDefault()
    return changerVue(!affichageListe)
  }
  const numero = event.altKey && /^Digit([1-5])$/.exec(event.code)?.[1]
  if (numero && route()[0] === 'projet' && envDeLaRoute()) {
    event.preventDefault()
    return void (location.hash = lien(envDeLaRoute(), ONGLETS[numero - 1][0]))
  }
  if (event.key === 'Escape') {
    if (ouverture) return fermerFiche()
    const compte = app.querySelector('.compte')
    if (compte.open) {
      compte.open = false
      compte.querySelector('summary').focus()
    }
  }
  if (event.key === 'Enter' && event.target.id === 'requete') {
    event.preventDefault()
    document.querySelector('#recherche li :is(a, button)')?.click()
  }
  const pas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!pas) return
  if (event.target.closest('#recherche')) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') return
    event.preventDefault()
    const cibles = [
      document.getElementById('requete'),
      ...document.querySelectorAll('#recherche li :is(a, button)'),
    ]
    return cibles[
      (cibles.indexOf(document.activeElement) + pas + cibles.length) % cibles.length
    ].focus()
  }
  if (event.target.matches('[data-jour-index]')) {
    event.preventDefault()
    return choisirJour(jourChoisi + pas)
  }
  if (event.target.matches('.points .point')) {
    event.preventDefault()
    const boutons = [...event.target.closest('.points').querySelectorAll('.point')]
    const suivant = boutons[(boutons.indexOf(event.target) + pas + boutons.length) % boutons.length]
    boutons.forEach((bouton) => (bouton.tabIndex = bouton === suivant ? 0 : -1))
    suivant.focus()
  }
})

function eclairer(event) {
  const survole = event.target.closest?.('.scene .noeud')
  const nom = survole?.dataset.noeud
  document.querySelectorAll('.scene').forEach((section) => {
    section.classList.toggle('eclaire', Boolean(nom))
    const proches = new Set([nom])
    section.querySelectorAll('.lien-declare[data-noms]').forEach((trait) => {
      const noms = trait.dataset.noms.split(' ')
      const lie =
        Boolean(nom) &&
        noms.some(
          (item, index) =>
            item === nom && (proches.add(noms[index % 2 ? index - 1 : index + 1]), true),
        )
      trait.toggleAttribute('data-lie', lie)
    })
    section
      .querySelectorAll('.noeud')
      .forEach((element) =>
        element.toggleAttribute('data-lie', Boolean(nom) && proches.has(element.dataset.noeud)),
      )
  })
}
document.addEventListener('mouseover', eclairer)
document.addEventListener('focusin', eclairer)

function mesurer() {
  const tous = (selecteur, faire) => document.querySelectorAll(selecteur).forEach(faire)
  const parId = new Map(
    V.envs()
      .flatMap((env) => env.conteneurs)
      .map((item) => [item.id, item]),
  )
  tous('canvas[data-pouls-serveur]', (canvas) =>
    dessinerPouls(canvas, V.serveur(canvas.dataset.poulsServeur), true),
  )
  tous('canvas[data-pouls-conteneur]', (canvas) =>
    dessinerPouls(canvas, parId.get(canvas.dataset.poulsConteneur), true),
  )
  tous('[data-cpu]', (element) =>
    mettreTexte(element, pourcent(V.dernier(V.serveur(element.dataset.cpu).cpuHist))),
  )
  tous('[data-echange]', (element) =>
    phraseEchange(V.env(element.dataset.echange)).forEach((texte, index) =>
      mettreTexte(element.children[index], texte),
    ),
  )
  tous('[data-activite]', (element) => {
    const conteneur = parId.get(element.dataset.activite)
    mettreTexte(element.firstElementChild, pourcent(cpuDe(conteneur)))
    mettreTexte(element.lastElementChild, V.debit(netDe(conteneur)))
  })
  tous('[data-pouls]', (element) => {
    const conteneur = parId.get(element.dataset.pouls)
    const cpu = conteneur ? cpuDe(conteneur) : 0
    element.toggleAttribute('data-actif', cpu >= 5 && element.dataset.etat === 'ok')
    element.style.setProperty('--halo', ampleur(cpu))
  })
  tous('[data-cpu-env]', (element) => {
    const env = V.env(element.dataset.cpuEnv)
    if (!muetEnv(env))
      mettreTexte(element, pourcent(env.conteneurs.reduce((total, item) => total + cpuDe(item), 0)))
  })
  tous('.fil[data-fil]', (fil) => {
    const env = V.env(fil.dataset.fil)
    const valeur = String(allure(env ? debitPort(env) : debitMax(V.serveur(fil.dataset.fil))))
    if (fil.dataset.allure !== valeur) fil.dataset.allure = valeur
  })
  if (ouverture) {
    mettreTexte(document.querySelector('[data-fiche="cpu"]'), pourcent(cpuDe(ouverture.conteneur)))
    mettreTexte(document.querySelector('[data-fiche="net"]'), V.debit(netDe(ouverture.conteneur)))
  }
  const flux = document.querySelector('[data-flux]')
  if (!flux || logsFiges) return
  const choisis = envDeLaRoute().conteneurs.filter((item) => !filtreLogs || item.nom === filtreLogs)
  const enBas = flux.scrollHeight - flux.scrollTop - flux.clientHeight < 40
  flux.insertAdjacentHTML(
    'beforeend',
    ligneFlux(nouvelleLigne(choisis[Math.floor(Math.random() * choisis.length)])),
  )
  if (flux.children.length > 200) flux.firstElementChild.remove()
  if (enBas) flux.scrollTop = flux.scrollHeight
}

function glisserPieces(dessiner) {
  const estompe = [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]
  const avant = new Map(
    [...document.querySelectorAll('.piece[data-piece]')].map((element) => [
      element.dataset.piece,
      element.getBoundingClientRect(),
    ]),
  )
  dessiner()
  if (!bouge()) return
  const deplacees = new Set()
  document.querySelectorAll('.piece[data-piece]').forEach((element) => {
    const ancien = avant.get(element.dataset.piece)
    const actuel = element.getBoundingClientRect()
    if (!ancien || Math.hypot(ancien.left - actuel.left, ancien.top - actuel.top) < 2) return
    deplacees.add(element.closest('.lieu'))
    element.animate(
      [
        { transform: `translate(${ancien.left - actuel.left}px, ${ancien.top - actuel.top}px)` },
        { transform: 'none' },
      ],
      { duration: 700, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    )
  })
  deplacees.forEach((section) => section.querySelector('.reseau').animate(estompe, 700))
}

function rafraichirPiece(env) {
  const actuelle = document.querySelector(`.piece[data-piece="${env.id}"]`)
  if (!actuelle) return ecranAccueil()
  const section = actuelle.closest('.lieu')
  const cle = document.activeElement?.closest?.('[data-cle]')?.dataset.cle
  const dansPiece = actuelle.contains(document.activeElement)
  const pleins = [...actuelle.querySelectorAll('.jauge i')].map((element) =>
    element.style.getPropertyValue('--plein'),
  )
  const modele = document.createElement('div')
  modele.innerHTML = piece(
    env,
    ['grand', 'moyen', 'petit'].find((nom) => section.classList.contains(nom)),
  )
  const nouvelle = modele.firstElementChild
  nouvelle.style.setProperty('--poids', actuelle.style.getPropertyValue('--poids'))
  nouvelle.style.minHeight = `${actuelle.offsetHeight}px`
  const jauges = [...nouvelle.querySelectorAll('.jauge i')]
  const finales = jauges.map((element) => element.style.getPropertyValue('--plein'))
  jauges.forEach((element, index) => element.style.setProperty('--plein', pleins[index] ?? 0))
  actuelle.replaceWith(nouvelle)
  nouvelle.offsetWidth
  jauges.forEach((element, index) => element.style.setProperty('--plein', finales[index]))
  if (dansPiece)
    (
      nouvelle.querySelector(`[data-cle="${CSS.escape(cle)}"]`) ?? nouvelle.querySelector('a')
    ).focus({ preventScroll: true })
  tracer(section)
  const { titre, suite } = phraseEtat()
  mettreTexte(document.querySelector('.etat h1'), titre)
  mettreTexte(document.querySelector('.etat .suite'), suite)
}

function completerMesures(env) {
  env.conteneurs
    .filter((item) => item.etat === 'ok' && !item.cpu && !item.net)
    .forEach((item) => {
      const net = item.ports.length ? 230 : 5
      Object.assign(item, {
        cpu: 3,
        net,
        cpuHist: item.cpuHist.map((_, index) => (index > 24 ? 3 : 0)),
        netHist: item.netHist.map((_, index) => (index > 24 ? net : 0)),
      })
    })
}

let derniereAnnonce = ''
function rendre(type, detail) {
  const [page = '', , , onglet] = route()
  if (type === 'mesure') return mesurer()
  if (type === 'deploiement') {
    const essai = detail.deploiement
    if (!etatsAvant.has(essai))
      etatsAvant.set(
        essai,
        Object.fromEntries(detail.conteneurs.map((item) => [item.nom, item.etat])),
      )
    const texte = `${detail.projet.nom} : ${phraseEssai(detail)}`
    if (texte !== derniereAnnonce) annoncer((derniereAnnonce = texte))
    if (!page && !affichageListe) return rafraichirPiece(detail)
    if (page === 'projet' && envDeLaRoute() === detail && onglet === 'deploiement') ecranProjet()
    return
  }
  if (type === 'changement') {
    completerMesures(detail)
    noterRetour(detail)
    if (detail.deploiement?.statut === 'reussi' && portsEnAttente.delete(detail.id))
      portDe(detail).port.internet = !portDe(detail).internet
    if (ouverture?.conteneur.env === detail) {
      const fiche = document.getElementById('fiche')
      const actif = fiche.contains(document.activeElement)
      fiche.innerHTML = contenuFiche(ouverture.conteneur)
      if (actif) fiche.focus({ preventScroll: true })
    }
    const redemarre = !enCours(detail) && detail.conteneurs.some((item) => item.etat === 'cours')
    if (!page && redemarre && !affichageListe) rafraichirPiece(detail)
    else if (!page) glisserPieces(ecranAccueil)
    else if (
      page === 'projet' &&
      envDeLaRoute() === detail &&
      !['logs', 'terminal'].includes(onglet)
    )
      ecranProjet(true)
    else if (page === 'serveur') ecranServeur()
    if (ouverture)
      document
        .querySelector(`[data-cle="${CSS.escape(ouverture.cle)}"]`)
        ?.setAttribute('data-choisi', '')
    return
  }
  fermerFiche(false)
  if (type === 'situation') {
    chutesVues.clear()
    portsEnAttente.clear()
    essaisJoindre = 0
    nettoyes.clear()
    clearTimeout(retabli?.minuterie)
    retabli = null
    majInterrupteur()
  }
  if (type === 'route') {
    jourChoisi = 13
    depotLu = false
    contenu().innerHTML = ''
  }
  tete()
  afficher()
  if (type === 'route' && demandeFocus)
    contenu().querySelector('h1')?.focus({ preventScroll: true })
  demandeFocus = true
}

let largeurVue = innerWidth
let attenteTaille = 0
addEventListener('resize', () => {
  if (innerWidth === largeurVue) return
  largeurVue = innerWidth
  clearTimeout(attenteTaille)
  attenteTaille = setTimeout(() => {
    fermerFiche(false)
    if (['', 'serveur'].includes(route()[0] ?? '')) afficher()
    else finaliser()
  }, 120)
})

demarrerMaquette({
  titre: 'Les lieux',
  vues: {
    '': 'Accueil',
    'projet/boutique/production': 'Projet Boutique',
    'projet/boutique/production/deploiement': 'Déploiement de Boutique',
    'projet/api-meteo/production': 'Projet API météo',
    'projet/intranet/production': 'Projet Intranet, 12 services',
    'projet/newsletter/production/versions': 'Versions de Newsletter',
    'projet/boutique/production/logs': 'Logs de Boutique',
    'projet/boutique/production/sauvegardes': 'Sauvegardes de Boutique',
    'projet/boutique/production/reglages': 'Réglages de Boutique',
    'serveur/atelier': 'Serveur Atelier',
    'serveur/archives': 'Serveur Archives (4 ou 10 serveurs)',
    nouveau: 'Nouveau projet',
    activite: 'Activité',
    parametres: 'Paramètres',
  },
  rendre,
})

function majInterrupteur() {
  const interrupteur = document.querySelector('[data-interrupteur]')
  if (!interrupteur) return
  const archives = V.serveur('archives')
  interrupteur.hidden = !archives
  interrupteur.setAttribute('aria-pressed', archives?.etat === 'ok')
}

function basculerArchives() {
  const archives = V.serveur('archives')
  const revient = archives.etat === 'inconnu'
  Object.assign(
    archives,
    revient
      ? { etat: 'ok', depuis: null, mem: archives.mem || 38 }
      : { etat: 'inconnu', depuis: 1 },
  )
  for (const env of V.envsDe(archives)) {
    env.conteneurs.forEach((item) =>
      Object.assign(
        item,
        revient
          ? { etat: 'ok', detail: 'En marche' }
          : { etat: 'inconnu', detail: 'Sans nouvelles', cpu: 0, net: 0 },
      ),
    )
    if (revient) completerMesures(env)
  }
  clearTimeout(retabli?.minuterie)
  retabli = revient
    ? {
        titre: `${archives.nom} répond à nouveau.`,
        suite: `Ses ${V.envsDe(archives).length} projets tournent.`,
      }
    : null
  essaisJoindre = 0
  fermerFiche(false)
  afficher()
  majInterrupteur()
  if (revient)
    annoncer(
      `${archives.nom} répond à nouveau. Ses ${V.envsDe(archives).length} projets tournent.`,
      route().length > 0,
    )
}

const interrupteur = document.createElement('button')
interrupteur.type = 'button'
interrupteur.dataset.interrupteur = ''
interrupteur.textContent = 'Archives revient'
interrupteur.addEventListener('click', basculerArchives)
document.querySelector('.maquette-barre').append(interrupteur)
majInterrupteur()

const boutonEchec = document.createElement('button')
boutonEchec.type = 'button'
boutonEchec.textContent = 'Simuler un échec'
boutonEchec.setAttribute('aria-pressed', simulerEchec)
boutonEchec.addEventListener('click', () => {
  simulerEchec = !simulerEchec
  boutonEchec.setAttribute('aria-pressed', simulerEchec)
  try {
    localStorage.setItem('vercio-maquette-echec', simulerEchec ? '1' : '0')
  } catch {
    return
  }
})
document.querySelector('.maquette-barre').append(boutonEchec)
addEventListener('storage', () => (simulerEchec = lireEchec()))
document.fonts.ready.then(finaliser)
