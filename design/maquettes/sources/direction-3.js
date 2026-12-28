const MIN = 60000
const HEURE = 60
const JOURNEE = 1440
const GARDE_MESURES = 10
const ECHELLES = [
  [HEURE, '1 h', 'la dernière heure', 1],
  [JOURNEE, '24 h', 'les dernières 24 heures', 10],
  [7 * JOURNEE, '7 jours', 'les 7 derniers jours', 60],
  [30 * JOURNEE, '30 jours', 'les 30 derniers jours', 240],
]
const app = document.getElementById('app')
const $ = (selecteur, racine = document) => racine.querySelector(selecteur)
const $$ = (selecteur, racine = document) => [...racine.querySelectorAll(selecteur)]
const borner = (valeur, bas, haut) => Math.min(haut, Math.max(bas, valeur))
const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1)

const ui = {
  echelle: HEURE,
  t: 0,
  plis: new Set(),
  echec: V.params.has('echec'),
  service: null,
  sauvegarde: null,
  envs: [],
  entrees: new WeakSet(),
}

const chevron = (sens) =>
  `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="${{ gauche: 'm15 18-6-6 6-6', droite: 'm9 18 6-6-6-6', bas: 'm6 9 6 6 6-6' }[sens]}"/></svg>`
const instants = new WeakMap()
function age(objet, champ = 'minutes') {
  if (!instants.has(objet)) instants.set(objet, {})
  const connus = instants.get(objet)
  if (connus[champ]?.valeur !== objet[champ])
    connus[champ] = { valeur: objet[champ], ms: Date.now() - objet[champ] * MIN }
  return (Date.now() - connus[champ].ms) / MIN
}
const copiesDe = (env) => env.sauvegardes.slice(-7)
function ageSauvegarde(item) {
  const matin = new Date()
  matin.setHours(3, 0, 0, 0)
  const ecoule = (Date.now() - matin) / MIN
  return ecoule + (item.jours + (ecoule < 0 ? 1 : 0)) * JOURNEE
}
const dateDe = (minutes) => new Date(Date.now() - minutes * MIN)
const heureDe = (minutes) =>
  dateDe(minutes).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
function jourDe(minutes) {
  const date = dateDe(minutes)
  const ecart = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / (JOURNEE * MIN),
  )
  if (ecart === 0) return 'aujourd’hui'
  if (ecart === 1) return 'hier'
  if (ecart < 7) return date.toLocaleDateString('fr-FR', { weekday: 'long' })
  return `${date.getDate() === 1 ? '1er' : date.getDate()} ${date.toLocaleDateString('fr-FR', { month: 'long' })}`
}
const momentDe = (minutes) => `${jourDe(minutes)}, ${heureDe(minutes)}`
function duree(minutes) {
  if (minutes < 1) return 'moins d’une minute'
  if (minutes < HEURE) return `${Math.floor(minutes + 0.02)} min`
  if (minutes < JOURNEE) return `${Math.round(minutes / HEURE)} h`
  const jours = Math.round(minutes / JOURNEE)
  return `${jours} jour${jours > 1 ? 's' : ''}`
}
function chrono(minutes) {
  if (minutes >= HEURE) return duree(minutes)
  const secondes = Math.floor(minutes * 60)
  return secondes < 60
    ? `${secondes} s`
    : `${Math.floor(secondes / 60)} min ${String(secondes % 60).padStart(2, '0')} s`
}

const valides = (env) => env.deploiements.filter((item) => item.etat !== 'refusee')
const versionA = (env, t) => valides(env).find((item) => age(item) >= t - 0.001)
const panneOuverte = (env) => env.incidents.find((item) => !item.fin)
const panneA = (env, t) =>
  env.incidents.find((item) => age(item, 'debut') >= t && (!item.fin || age(item, 'fin') < t))
const perdu = (env) => env.serveur.etat === 'inconnu'
function etatA(env, t) {
  if (!t) return V.etatEnv(env)
  if ((perdu(env) && age(env.serveur, 'depuis') >= t) || absenceA(env.serveur, t)) return 'inconnu'
  if (panneA(env, t)) return 'err'
  return versionA(env, t) ? 'ok' : 'stop'
}
const precedente = (env) =>
  valides(env).find((item, rang) => rang > 0 && item.version !== V.enLigne(env).version)
const sauvegardeA = (env, t) =>
  [...copiesDe(env)].reverse().find((item) => ageSauvegarde(item) >= t)
const lien = (env, suite = '') => `#/projet/${env.id}${suite ? `/${suite}` : ''}`
const plusieursEnvs = (env) => env.projet.envs.length > 1
const nomDe = (env) =>
  plusieursEnvs(env) ? `${env.projet.nom} (${env.nom.toLowerCase()})` : env.projet.nom
const plusieursServeurs = () => V.etat.serveurs.length > 1
const disquePlein = (item) => item.etat === 'ok' && item.libre / item.disque < 0.1
const etatServeur = (item) =>
  disquePlein(item) && V.etatServeur(item) === 'ok' ? 'att' : V.etatServeur(item)
const enAlerte = (envs) =>
  envs.some((env) => perdu(env) || panneOuverte(env) || V.etatEnv(env) === 'err')
const absenceA = (serveur, t) =>
  serveur.absence && age(serveur.absence, 'debut') >= t && age(serveur.absence, 'fin') < t
const manque = (item) =>
  (item.cause ?? '').includes('mjml') ? 'il manque le module « mjml »' : 'un service s’est arrêté'
const attention = () =>
  V.attention().map((item) =>
    item.genre === 'refusee'
      ? {
          ...item,
          court: `${nomDe(item.env)} : ${item.env.deploiements[0].version} n’a pas démarré`,
          titre: `${nomDe(item.env)} est resté en ${V.enLigne(item.env).version}`,
          cause: `${item.env.deploiements[0].version} n’a pas démarré : ${manque(item.env.deploiements[0])}. ${V.enLigne(item.env).version} est toujours en ligne.`,
        }
      : item.genre === 'disque'
        ? { ...item, court: `${item.serveur.nom} : ${item.serveur.libre} Go libres` }
        : item,
  )
const refusRecent = (env) => (env.deploiements[0]?.etat === 'refusee' ? env.deploiements[0] : null)

const hacher = (texte) =>
  [...texte].reduce((total, lettre) => (total * 31 + lettre.charCodeAt(0)) % 9973, 7)
const bruit = (n) => {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
const mesures = new WeakMap()
function mesuresDe(env) {
  if (!mesures.has(env)) {
    const exposes = env.conteneurs.filter((item) => item.ports.length)
    mesures.set(
      env,
      Array.from({ length: 30 }, (_, rang) =>
        exposes.reduce((total, item) => total + item.netHist[rang], 0),
      ),
    )
  }
  return mesures.get(env)
}
const plafond = (env) => Math.max(...mesuresDe(env), 1) * 1.15
function echangeA(env, t) {
  if (t > GARDE_MESURES) return null
  const etat = etatA(env, Math.max(t, 0.01))
  if (etat === 'inconnu') return null
  return etat === 'ok' ? mesuresDe(env)[borner(29 - Math.floor(t * 3), 0, 29)] : 0
}
const echangeActuel = (env) =>
  env.conteneurs.reduce(
    (total, item) =>
      total + (item.ports.length && item.etat === 'ok' ? V.dernier(item.netHist) : 0),
    0,
  )

function evenements(envs = V.envs()) {
  return envs
    .flatMap((env) => [
      ...env.deploiements.map((item) => ({
        env,
        t: age(item),
        etat: item.etat === 'refusee' ? 'att' : 'ok',
        titre:
          item.etat === 'refusee'
            ? `${item.version} n’a pas démarré sur ${nomDe(env)}`
            : `${nomDe(env)} est passé en ${item.version}`,
        detail: `${item.message}, par ${item.auteur}`,
      })),
      ...env.incidents.map((item) => ({
        env,
        t: age(item, 'debut'),
        etat: 'err',
        titre: `${nomDe(env)} est passé en erreur`,
        detail: item.fin
          ? `Réparé après ${duree(age(item, 'debut') - age(item, 'fin'))}`
          : `Le service ${item.service} ne répond plus`,
      })),
    ])
    .concat(
      [...new Set(envs.map((env) => env.serveur))]
        .filter((item) => item.etat === 'inconnu')
        .map((item) => ({
          serveur: item,
          t: age(item, 'depuis'),
          etat: 'inconnu',
          titre: `${item.nom} ne donne plus de nouvelles`,
          detail: 'Dernier contact avec ce serveur',
        })),
    )
    .concat(
      [...new Set(envs.map((env) => env.serveur))]
        .filter((item) => item.absence)
        .flatMap((item) => [
          {
            serveur: item,
            t: age(item.absence, 'fin'),
            etat: 'ok',
            titre: `${item.nom} répond de nouveau`,
            detail: 'Vercio n’a rien redémarré',
          },
          {
            serveur: item,
            t: age(item.absence, 'debut'),
            etat: 'inconnu',
            titre: `${item.nom} ne donnait plus de nouvelles`,
            detail: `Pendant ${duree(age(item.absence, 'debut') - age(item.absence, 'fin'))}`,
          },
        ]),
    )
    .sort((a, b) => a.t - b.t)
}
function echelleUtile(envs) {
  if (
    envs.some(
      (env) => ['err', 'inconnu'].includes(V.etatEnv(env)) || refusRecent(env) || env.deploiement,
    )
  )
    return HEURE
  const visibles = envs.filter((env) => age(env.deploiements[0]) < 7 * JOURNEE).length
  return visibles >= envs.length / 2 ? 7 * JOURNEE : 30 * JOURNEE
}

const avanceReelle = (essai) => {
  const etats = Object.values(essai.services)
  if (essai.etape === 1)
    return Math.max(0, etats.filter((item) => item !== 'attente').length - 1) / etats.length
  if (essai.etape === 2) return etats.filter((item) => item === 'ok').length / etats.length
  return essai.avance
}
const progres = (essai) => Math.min(1, (essai.etape + avanceReelle(essai)) / 4)
function detailEtape(essai) {
  const etats = Object.values(essai.services)
  if (essai.etape === 1)
    return `Image, service ${Math.max(1, etats.filter((item) => item !== 'attente').length)} sur ${etats.length}`
  if (essai.etape === 2)
    return `Démarrage, service ${Math.min(etats.length, etats.filter((item) => item === 'ok').length + 1)} sur ${etats.length}`
  return V.ETAPES[essai.etape]
}

function largeurNom(nom, mini) {
  const h = mini / 0.86
  const police = $('.seul')
    ? innerWidth > 860
      ? borner(innerWidth * 0.044, 30, 64)
      : 24
    : 12 + h * 0.14
  return nom.length * police * 0.57 + h * 0.36
}
function segments(env, E, W, mini) {
  const abscisse = (minutes) => W * (1 - minutes / E)
  const sortie = []
  let bord = W
  const essai = env.deploiement
  if (essai?.statut === 'en-cours' || essai?.statut === 'retour') {
    const largeur = borner(W * 0.24, 150, 330)
    sortie.push({ genre: 'arrive', x0: W - largeur, x1: W, essai })
    bord = W - largeur
  }
  const panne = panneOuverte(env)
  const coupure = perdu(env) ? age(env.serveur, 'depuis') : panne ? age(panne, 'debut') : null
  if (coupure !== null) {
    const x = Math.min(abscisse(coupure), bord - mini)
    sortie.push({
      genre: perdu(env) ? 'inconnu' : 'panne',
      x0: Math.max(0, x),
      x1: bord,
      minutes: coupure,
    })
    bord = x
  }
  const versions = valides(env)
  const tombee =
    versions[1] &&
    env.incidents.some(
      (item) =>
        item.fin && age(item, 'debut') < age(versions[1]) && age(item, 'debut') > age(versions[0]),
    )
  for (const [rang, item] of versions.entries()) {
    if (bord <= 0) break
    const minimum =
      rang === 1 && tombee
        ? largeurNom(item.version, mini) + mini * 0.7 + 16
        : rang
          ? 8
          : largeurNom(item.version, mini) + (coupure === null ? mini + 12 : 16)
    const vivante = !rang && coupure === null
    const x = Math.min(abscisse(age(item)), bord - minimum)
    sortie.push({
      genre: rang ? 'avant' : 'ligne',
      x0: Math.max(0, x),
      x1: bord,
      items: [item],
      vivante,
      rompue: !rang && coupure !== null ? (perdu(env) ? 'nette' : 'brisee') : '',
      entame: x < 0,
    })
    bord = x
  }
  const groupes = []
  for (const piece of sortie) {
    const voisin = V.dernier(groupes)
    const etroit = (candidat) => candidat.x1 - candidat.x0 < 34
    if (
      voisin &&
      piece.genre === 'avant' &&
      etroit(piece) &&
      voisin.genre === 'avant' &&
      (etroit(voisin) || voisin.items.length > 1)
    ) {
      voisin.x0 = piece.x0
      voisin.items.push(...piece.items)
    } else groupes.push(piece)
  }
  const limite = groupes.find((piece) => piece.vivante)?.x0 ?? W
  for (const incident of env.incidents.filter((item) => item.fin)) {
    const x1 = Math.min(abscisse(age(incident, 'fin')), limite - 4)
    const x0 = Math.min(abscisse(age(incident, 'debut')), x1 - mini * 0.7)
    if (x1 > 0)
      groupes.push({
        genre: 'passee',
        x0: Math.max(0, x0),
        x1,
        minutes: age(incident, 'debut') - age(incident, 'fin'),
      })
  }
  if (env.serveur.absence) {
    const x1 = Math.min(abscisse(age(env.serveur.absence, 'fin')), W - mini * 1.3)
    const x0 = Math.min(abscisse(age(env.serveur.absence, 'debut')), x1 - mini)
    if (x1 > 0)
      groupes.push({
        genre: 'absence',
        x0: Math.max(0, x0),
        x1,
        minutes: age(env.serveur.absence, 'debut') - age(env.serveur.absence, 'fin'),
      })
  }
  return groupes
}

const place = (piece, W) =>
  `left:${((piece.x0 / W) * 100).toFixed(3)}%;width:${(((piece.x1 - piece.x0) / W) * 100).toFixed(3)}%`
const croix =
  '<svg class="croix" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="14"/><path d="M9.4 9.4l9.2 9.2M18.6 9.4l-9.2 9.2"/></svg>'

function dessinerPieces(env, W, { bouton = false, mini = 40 } = {}) {
  return segments(env, ui.echelle, W, mini)
    .map((piece) => {
      const largeur = piece.x1 - piece.x0
      const style = place(piece, W)
      if (piece.genre === 'arrive') {
        const neuve = !ui.entrees.has(piece.essai)
        ui.entrees.add(piece.essai)
        return `<span class="piece arrive${neuve ? ' entre' : ''}" style="${style}"><span class="corps"><span class="plein" data-progres style="transform:scaleX(${progres(piece.essai)})"></span><span class="mots"><b>${piece.essai.vers.version}</b><span class="message" data-etape>${detailEtape(piece.essai).replace('service ', '')}</span></span></span></span>`
      }
      if (piece.genre === 'panne')
        return `<span class="piece panne" style="${style}" data-info="En erreur depuis ${duree(piece.minutes)}"><span class="corps">${largeur > 122 ? `<b class="duree-panne" data-chrono="${env.id}">${chrono(piece.minutes)}</b>` : ''}${croix}</span></span>`
      if (piece.genre === 'passee')
        return `<span class="piece passee" style="${style}" data-info="En erreur pendant ${duree(piece.minutes)}"><span class="corps">${croix}</span></span>`
      if (piece.genre === 'inconnu')
        return `<span class="piece inconnu" style="${style}" data-info="Sans nouvelles depuis ${duree(piece.minutes)}"><span class="corps"><span class="anneau"></span></span></span>`
      if (piece.genre === 'absence')
        return `<span class="piece absence" style="${style}" data-info="Sans nouvelles pendant ${duree(piece.minutes)}"><span class="corps"></span></span>`
      const [item] = piece.items
      const compte = piece.items.length
      const nom = compte > 1 ? (largeur > 96 ? `${compte} versions` : compte) : item.version
      const mots =
        piece.genre === 'ligne' || largeur > ($('.seul') ? 98 : 62) || compte > 1
          ? `<span class="mots"><b>${nom}</b>${compte === 1 && largeur > (mini > 80 ? 660 : piece.vivante ? 400 : 320) ? `<span class="message">${item.message}</span>` : ''}</span>`
          : ''
      const fin = piece.vivante
        ? `${largeur > 560 && !env.serveur.absence ? `<span class="debit">échange <span data-debit="${env.id}">${V.debit(echangeActuel(env))}</span></span>` : ''}<span class="vie" data-vie="${env.id}" data-etat="${V.etatEnv(env) === 'stop' ? 'stop' : 'ok'}"></span>`
        : ''
      const classes = `piece ${piece.genre}${piece.rompue ? ` ${piece.rompue}` : ''}${piece.entame ? ' entame' : ''}`
      const info =
        compte > 1
          ? `${compte} versions, de ${V.dernier(piece.items).version} à ${item.version}`
          : `${item.version} : ${item.message}, par ${item.auteur}`
      const contenu = `<span class="corps">${mots}${fin}</span>`
      return bouton
        ? `<button type="button" class="${classes}" style="${style}" data-info="${info}" data-choisir="${age(V.dernier(piece.items))}" data-jusque="${piece.x1 >= W - 1 ? 0 : (1 - piece.x1 / W) * ui.echelle}" data-f="piece-${env.deploiements.indexOf(item)}" aria-label="${info}, ${V.ilYA(age(item))}">${contenu}</button>`
        : `<span class="${classes}" style="${style}" data-info="${info}">${contenu}</span>`
    })
    .join('')
}
function dessinerRefus(env, W, h) {
  return env.deploiements
    .filter((item) => item.etat === 'refusee' && age(item) < ui.echelle)
    .map((item) => {
      const x = (1 - age(item) / ui.echelle) * W
      const droite = x > W - h - 220
      const cause = !droite && W - x > 480 + h ? ` : ${manque(item)}` : ''
      return `<span class="refus${droite ? ' a-gauche' : ''}" style="${droite ? `right:${Math.max(W - x, h + 8).toFixed(1)}px` : `left:${x.toFixed(1)}px`}">${marque('att')}<span><b>${item.version}</b> n’a pas démarré${cause}</span></span>`
    })
    .join('')
}
const dessinerEncoches = (env) =>
  copiesDe(env)
    .filter((item) => ageSauvegarde(item) < ui.echelle)
    .map(
      (item) =>
        `<i class="encoche" data-info="Sauvegarde de ${item.mo} Mo${item.testee ? ', restauration testée' : ''}" style="left:${((1 - ageSauvegarde(item) / ui.echelle) * 100).toFixed(2)}%"></i>`,
    )
    .join('')
const dessinerVoie = (env, W, options) =>
  `${dessinerPieces(env, W, options)}${dessinerRefus(env, W, options.mini / 0.86)}${options.bouton ? '' : dessinerEncoches(env)}`

function barresEchange(env, nombre) {
  const pas = GARDE_MESURES / nombre
  return Array.from({ length: nombre }, (_, rang) => {
    const valeur = echangeA(env, (nombre - rang - 0.5) * pas)
    return `<span class="barre-t${valeur === null ? ' vide' : ''}"><span${rang === nombre - 1 ? ` data-vif="${env.id}"` : ''} style="transform:translateY(${valeur ? Math.round((1 - valeur / plafond(env)) * 100) : 100}%)"></span></span>`
  }).join('')
}
function dessinerEchange(env) {
  if (ui.echelle !== HEURE)
    return `<span class="note">Vercio garde 10 minutes de mesures.<button type="button" data-echelle="${HEURE}" data-f="voir-echange">Voir la dernière heure</button></span>`
  return `<span class="note courte">Vercio garde 10 minutes de mesures</span><span class="barres courtes">${barresEchange(env, 20)}</span>`
}
function dessinerSante(env, W) {
  const abscisse = (minutes) => W * (1 - minutes / ui.echelle)
  const panne = panneOuverte(env)
  const debut = Math.max(0, abscisse(age(V.dernier(valides(env)))))
  const coupure = perdu(env) ? age(env.serveur, 'depuis') : panne ? age(panne, 'debut') : 0
  const arret = coupure ? Math.min(abscisse(coupure), W - 34) : W
  const passees = env.incidents.filter((item) => item.fin && age(item, 'debut') < ui.echelle)
  const nom = ECHELLES.find(([minutes]) => minutes === ui.echelle)[2]
  const texte =
    arret - debut > 290
      ? passees.length
        ? V.pluriel(passees.length, 'erreur')
        : coupure
          ? 'Aucune erreur relevée avant'
          : `Aucune erreur relevée dans ${nom}`
      : ''
  return `<span class="piece ligne ${coupure ? (panne ? 'brisee' : 'nette') : ''}" style="${place({ x0: debut, x1: Math.max(arret, debut + 6) }, W)}"><span class="corps"><span class="mots">${texte}</span></span></span>${
    coupure
      ? `<span class="piece ${panne ? 'panne' : 'inconnu'}" style="${place({ x0: Math.max(0, arret), x1: W }, W)}"><span class="corps">${panne ? croix : '<span class="anneau"></span>'}</span></span>`
      : ''
  }${passees
    .map((item) => {
      const x1 = Math.min(abscisse(age(item, 'fin')), W - 24)
      return `<span class="piece passee" style="${place({ x0: Math.max(0, Math.min(abscisse(age(item, 'debut')), x1 - 30)), x1 }, W)}"><span class="corps">${croix}</span></span>`
    })
    .join('')}`
}
function dessinerCause(env, W) {
  const panne = panneOuverte(env)
  if (!panne) return ''
  const mise = age(V.enLigne(env))
  const chute = age(panne, 'debut')
  const x0 = W * (1 - mise / ui.echelle)
  const x1 = W * (1 - chute / ui.echelle)
  if (x1 - x0 < 64 || x0 < 0) return ''
  return `<span class="cause" style="${place({ x0, x1 }, W)}"><b>${duree(mise - chute)}</b></span>`
}
function dessinerCopies(env) {
  const copies = copiesDe(env)
  const visibles = copies.filter((item) => ageSauvegarde(item) < ui.echelle)
  if (!copies.length)
    return '<span class="note">Pas de base de données : rien à sauvegarder.</span>'
  if (!visibles.length)
    return `<span class="note">Aucune dans cette période. La dernière : ${momentDe(ageSauvegarde(V.dernier(copies)))}.</span>`
  const maximum = Math.max(...copies.map((item) => item.mo))
  return visibles
    .map(
      (item) =>
        `<span class="copie" data-jours="${item.jours}" data-info="Sauvegarde : ${item.mo} Mo${item.testee ? ', restauration testée' : ''}" style="left:clamp(8px, ${((1 - ageSauvegarde(item) / ui.echelle) * 100).toFixed(2)}%, 100% - 8px);height:${Math.round(34 + (item.mo / maximum) * 66)}%"></span>`,
    )
    .join('')
}

function graduations(W) {
  const etroit = W < 560
  const sortie = []
  const date = new Date()
  if (ui.echelle <= JOURNEE) {
    const pas = ui.echelle === HEURE ? (etroit ? 20 : 10) : etroit ? 360 : 180
    const total = date.getHours() * 60 + date.getMinutes()
    date.setHours(0, Math.floor(total / pas) * pas, 0, 0)
    for (; Date.now() - date < ui.echelle * MIN; date.setMinutes(date.getMinutes() - pas))
      sortie.push([
        (Date.now() - date) / MIN,
        date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      ])
  } else {
    const pas = ui.echelle === 7 * JOURNEE ? (etroit ? 2 : 1) : etroit ? 10 : 5
    date.setHours(0, 0, 0, 0)
    for (; Date.now() - date < ui.echelle * MIN; date.setDate(date.getDate() - pas))
      sortie.push([
        (Date.now() - date) / MIN,
        date.toLocaleDateString(
          'fr-FR',
          ui.echelle === 7 * JOURNEE
            ? { weekday: 'short', day: 'numeric' }
            : { day: 'numeric', month: 'short' },
        ),
      ])
  }
  return sortie
    .map(([minutes, texte]) => [W * (1 - minutes / ui.echelle), texte])
    .filter(([x]) => x > 34)
    .map(([x, texte]) => [Math.min(x, W - 34), texte])
}

const axe = () => `<div class="axe"><div class="axe-outils">
  <div class="echelles" role="group" aria-label="Période affichée">${ECHELLES.map(([minutes, nom]) => `<button type="button" data-echelle="${minutes}" data-f="echelle-${minutes}" aria-pressed="${ui.echelle === minutes}">${nom}</button>`).join('')}</div>
  <div class="pas"><button type="button" data-saut="1" data-f="saut-1" title="Changement précédent (Maj + ←)" aria-label="Changement précédent">${chevron('gauche')}</button><button type="button" data-saut="-1" data-f="saut-2" title="Changement suivant (Maj + →)" aria-label="Changement suivant">${chevron('droite')}</button></div>
  </div><div class="regle" data-regle><div class="graduations" aria-hidden="true"></div><span class="poignee" aria-hidden="true"></span><input type="range" step="any" min="0" max="1" value="1" data-curseur data-f="curseur" aria-label="Remonter le temps"></div></div>`
const couche =
  '<div class="couche" aria-hidden="true"><div class="futur"></div><div class="trait"></div><div class="survol" hidden></div></div><div class="bulle" aria-hidden="true" hidden></div>'

const ligne = (env) =>
  `<li class="ligne" data-ligne="${env.id}"><div class="etiquette"><div class="nom"><a href="${lien(env)}" data-f="nom-${env.id}">${env.projet.nom}</a>${plusieursEnvs(env) ? `<span class="env">${env.nom}</span>` : ''}</div><div class="sous" data-sous="${env.id}"></div></div><div class="voie" data-voie="${env.id}"></div></li>`

function sousTitre(env) {
  const etat = etatA(env, ui.t)
  const actuelle = V.enLigne(env)
  const puce = (forme, texte) => `<span class="puce">${statut(forme, texte)}</span>`
  if (!ui.t) {
    if (etat === 'err') return puce('err', `En erreur, ${duree(age(panneOuverte(env), 'debut'))}`)
    if (etat === 'inconnu') return puce('inconnu', 'Sans nouvelles')
    if (etat === 'cours')
      return puce('cours', env.deploiement?.statut === 'en-cours' ? 'Mise en ligne' : 'Redémarrage')
    if (etat === 'att' && age(refusRecent(env)) >= ui.echelle)
      return puce('att', `${refusRecent(env).version} n’a pas démarré`)
    if (etat === 'stop') return puce('stop', 'Arrêté')
    return `${actuelle.version} depuis ${duree(age(actuelle))}`
  }
  const alors = versionA(env, ui.t)
  if (!alors) return 'Aucune version connue'
  if (etat === 'err') return puce('err', `${alors.version} en erreur`)
  if (etat === 'inconnu') return puce('inconnu', 'Sans nouvelles')
  if (alors.version === actuelle.version) return `${alors.version}, comme maintenant`
  if (perdu(env)) return `${alors.version} à ce moment`
  return `<button type="button" class="retour" data-retour="${env.id}" data-version="${alors.version}" data-f="retour-${env.id}" aria-label="Revenir à ${alors.version} pour ${nomDe(env)}">${icone('undo-2')}Revenir à ${alors.version}</button>`
}

function phraseMoment(envs) {
  const t = ui.t
  const perdus = envs.filter((env) => etatA(env, t) === 'inconnu')
  const pannes = envs.filter((env) => etatA(env, t) === 'err')
  const etat = pannes.length
    ? `${pannes.map(nomDe).join(' et ')} ${pannes.length > 1 ? 'étaient' : 'était'} en erreur.`
    : perdus.length
      ? `${perdus[0].serveur.nom} ne donnait déjà plus de nouvelles.`
      : 'Tout tournait.'
  const dernier = evenements(envs).find((item) => item.t >= t - 0.001 && item.env)
  if (!dernier || dernier.etat === 'err') return etat
  const version = dernier.titre
  const ecart = dernier.t - t
  return `${etat} ${ecart < ui.echelle / 90 ? `À cet instant : ${version}.` : `Dernier changement, ${duree(ecart)} plus tôt : ${version}.`}`
}
const teteDuPasse = (envs) =>
  `<h1 class="affiche">${majuscule(momentDe(ui.t))}</h1><p class="chapo">${phraseMoment(envs)}</p><div class="gestes"><button type="button" class="btn" data-maintenant data-f="maintenant">Afficher maintenant</button></div>`

function accueil() {
  const envs = V.envs()
  const seul = envs.length === 1
  const dense = envs.length > 14
  ui.envs = envs
  const alertes = attention()
  const urgence = ['panne', 'serveur', 'refusee', 'disque']
    .map((genre) => alertes.find((item) => item.genre === genre))
    .find(Boolean)
  const reste = alertes.filter((item) => item !== urgence)
  const gravite = (etat) => ['err', 'inconnu', 'cours', 'att', 'stop', 'ok'].indexOf(etat)
  let corps = ''
  if (plusieursServeurs())
    corps = [...V.etat.serveurs]
      .sort((a, b) => gravite(etatServeur(a)) - gravite(etatServeur(b)))
      .map((item) => groupe(item, dense))
      .join('')
  else
    corps = `<ul class="lignes">${[...envs]
      .sort((a, b) => gravite(V.etatEnv(a)) - gravite(V.etatEnv(b)))
      .map(ligne)
      .join('')}</ul>`
  app.innerHTML = `${entete('')}<main id="contenu">
  <section class="surface ${seul ? 'seul' : dense ? 'dense' : ''} ${enAlerte(envs) ? 'alerte' : ''}" data-fil>
    <div class="cadre"><div class="tete" data-tete></div>${axe()}<div class="pistes" data-pistes>${couche}${corps}</div>
    <p class="legende" data-legende hidden><i></i>Sauvegarde</p>
    ${seul ? `<div class="echange-seul"><p><b data-debit="${envs[0].id}">${V.debit(echangeActuel(envs[0]))}</b> échangés par ${envs[0].conteneurs.find((item) => item.ports.length).nom}, 10 dernières minutes</p><div class="barres" data-echange-plein="${envs[0].id}"></div></div>` : ''}</div>
  </section>
  <div class="cadre suite${reste.length ? ' deux' : ''}">${reste.length ? `<section class="bloc calme"><h2>Aussi à regarder</h2><ul class="points">${reste.map(pointAttention).join('')}</ul></section>` : ''}
  <section class="bloc"><h2>Derniers changements</h2><ul class="journal">${evenements().slice(0, 6).map(changement).join('')}</ul></section></div></main>`
  const aussi = reste
    .map(
      (item) =>
        `<a class="aussi" href="${item.env ? lien(item.env) : `#/serveur/${item.serveur.id}`}">${marque(item.etat)}${item.court ?? item.titre}</a>`,
    )
    .join('')
  ui.dessinerTete = () => {
    if (ui.t) return teteDuPasse(envs)
    if (urgence?.genre === 'panne') {
      const { env } = urgence
      const vers = precedente(env)
      return `<h1 class="affiche">${urgence.titre}.</h1><p class="chapo">${urgence.cause}</p><div class="gestes"><button type="button" class="btn" data-retour="${env.id}" data-version="${vers.version}" data-f="reparer">${icone('undo-2')}Revenir à ${vers.version}</button><a class="btn clair" href="${lien(env, `logs/${urgence.conteneur.nom}`)}">Voir les logs</a>${aussi}</div>`
    }
    if (urgence?.genre === 'serveur')
      return `<h1 class="affiche">${urgence.titre}.</h1><p class="chapo">${urgence.cause}</p><div class="gestes"><a class="btn" href="#/serveur/${urgence.serveur.id}">Voir ce que l’on sait</a>${aussi}</div>`
    if (urgence?.genre === 'disque')
      return `<h1 class="affiche">Tout tourne, mais le disque de ${urgence.serveur.nom} est presque plein.</h1><p class="chapo">${urgence.cause}</p><div class="gestes"><a class="btn" href="#/serveur/${urgence.serveur.id}">Voir le serveur</a></div>`
    if (urgence)
      return `<h1 class="affiche">Tout tourne, mais ${urgence.titre}.</h1><p class="chapo">${urgence.cause}</p><div class="gestes"><a class="btn" href="${lien(urgence.env, `fil/${age(urgence.env.deploiements[0]).toFixed(2)}`)}">Voir ce qui a bloqué</a>${aussi}</div>`
    const dernier = evenements(envs)[0]
    const lieu = plusieursServeurs()
      ? `sur ${V.etat.serveurs.length} serveurs`
      : `sur ${V.etat.serveurs[0].nom}`
    return `<h1 class="affiche">Tout tourne.</h1><p class="chapo">${V.pluriel(V.etat.projets.length, 'projet')} ${lieu}. Dernier changement ${V.ilYA(dernier.t)} : ${dernier.titre}.</p>`
  }
}
function pointAttention(item) {
  const env = item.env
  const action = env
    ? `<a class="btn doux" href="${lien(env, item.genre === 'refusee' ? `fil/${age(env.deploiements[0]).toFixed(2)}` : '')}">Voir ce qui a bloqué</a>`
    : `<a class="btn doux" href="#/serveur/${item.serveur.id}">Voir le serveur</a>`
  return `<li>${marque(item.etat)}<div><h3>${item.titre}</h3><p>${insecables(item.cause)}</p>${action}</div></li>`
}
const changement = (item) =>
  `<li><span class="quand">${majuscule(V.ilYA(item.t))}</span><span class="quoi"><a href="${item.env ? lien(item.env, `fil/${item.t.toFixed(2)}`) : `#/serveur/${item.serveur.id}`}">${item.titre}</a><span>${item.detail}</span></span>${marque(item.etat)}</li>`

function groupe(item, dense) {
  const envs = V.envsDe(item)
  if (!envs.length) return ''
  const etat = V.etatServeur(item)
  const disque = disquePlein(item)
    ? `<span class="puce">${statut('att', `${item.libre} Go libres`)}</span>`
    : ''
  const cle = item.id
  const ouvert = dense ? (etat !== 'ok') !== ui.plis.has(cle) : !ui.plis.has(cle)
  const charge =
    item.etat === 'ok'
      ? `<span class="charge">Processeur <b data-cpu="${cle}">${Math.round(V.dernier(item.cpuHist))} %</b></span><span class="charge">Mémoire <b>${item.mem} %</b></span>${disque}`
      : `<span class="puce">${statut('inconnu', `Sans nouvelles depuis ${duree(age(item, 'depuis'))}`)}</span>`
  const titre = `<h2><button type="button" data-pli="${cle}" data-f="pli-${cle}" aria-expanded="${ouvert}">${chevron('bas')}${item.nom}</button></h2>`
  if (!ouvert)
    return `<section class="groupe plie"><div class="ligne repli"><div class="etiquette groupe-tete">${titre}</div><div class="voie" data-repli="${cle}"></div></div></section>`
  return `<section class="groupe" data-etat="${item.etat}" data-groupe="${cle}">
    <div class="groupe-tete">${titre}<span class="lieu">${item.lieu}</span>${charge}<a href="#/serveur/${cle}" aria-label="Voir le serveur ${item.nom}">Voir le serveur</a></div>
    <ul class="lignes">${envs.map(ligne).join('')}</ul>${item.etat === 'inconnu' ? `<div class="contact" data-contact="${cle}"></div>` : ''}
  </section>`
}

const ONGLETS = [
  ['', 'Historique'],
  ['logs', 'Logs'],
  ['donnees', 'Données'],
  ['acces', 'Accès'],
  ['reglages', 'Réglages'],
]
function projet(env, onglet, argument) {
  ui.envs = [env]
  const actif = onglet === 'fil' ? '' : onglet
  const contenu =
    {
      '': ongletFil,
      logs: ongletLogs,
      donnees: ongletDonnees,
      acces: ongletAcces,
      reglages: ongletReglages,
    }[actif] ?? ongletFil
  const fil = contenu === ongletFil
  const envsProjet = env.projet.envs
  const tete = `<div class="projet-titre"><a class="retour-accueil" href="#/">${icone('arrow-left')}Tous les projets</a><h1>${env.projet.nom}</h1>
    ${envsProjet.length > 1 ? `<nav class="envs" aria-label="Environnements">${envsProjet.map((item) => `<a href="${lien(item, actif)}" ${item === env ? 'aria-current="page"' : ''}>${item.nom}</a>`).join('')}</nav>` : ''}
    <nav class="onglets" aria-label="Sections de ${env.projet.nom}">${ONGLETS.map(([cle, nom]) => `<a href="${lien(env, cle)}" data-f="onglet-${cle}" ${cle === actif ? 'aria-current="page"' : ''}>${nom}</a>`).join('')}</nav></div>`
  app.innerHTML = `${entete('')}<main id="contenu">
  <section class="surface projet ${fil ? '' : 'courte'} ${enAlerte([env]) ? 'alerte' : ''}" ${fil ? 'data-fil' : ''}><div class="cadre">${tete}<div class="tete" data-tete></div>${fil ? pistesProjet(env) : ''}</div></section>
  <div class="cadre suite">${contenu(env, argument)}</div></main>`
  ui.dessinerTete = () => {
    const actuelle = V.enLigne(env)
    const etat = V.etatEnv(env)
    const ou = plusieursServeurs()
      ? ` Serveur : <a href="#/serveur/${env.serveur.id}">${env.serveur.nom}</a>.`
      : ''
    if (ui.t) {
      const alors = versionA(env, ui.t)
      const refus = env.deploiements.find(
        (item) => item.etat === 'refusee' && Math.abs(age(item) - ui.t) < ui.echelle / 150,
      )
      const possible = alors && alors.version !== actuelle.version && !perdu(env)
      const panne = panneA(env, ui.t)
      const texte = refus
        ? `${refus.version} n’a pas démarré : il manque le module « mjml ». ${alors?.version ?? 'La version précédente'} est restée en ligne.`
        : !alors
          ? 'Vercio ne connaît aucune version aussi ancienne.'
          : panne
            ? `${alors.version} était en erreur : ${panne.service} ne répondait plus.`
            : etatA(env, ui.t) === 'inconnu'
              ? 'Vercio n’avait déjà plus de nouvelles.'
              : `${alors.version} tournait, sans erreur relevée.`
      return `<p class="etat-projet"><strong>${majuscule(momentDe(ui.t))}.</strong> ${texte}</p><div class="gestes">${possible ? `<button type="button" class="btn" data-retour="${env.id}" data-version="${alors.version}" data-f="retour-projet">${icone('undo-2')}Revenir à cet état</button>` : ''}<button type="button" class="btn ${possible ? 'clair' : ''}" data-maintenant data-f="maintenant">Afficher maintenant</button></div>`
    }
    if (env.deploiement?.statut === 'en-cours')
      return `<p class="etat-projet">${env.deploiement.vers.version} est en train d’arriver. ${env.deploiement.avant.version} reste en ligne.${ou}</p><div class="gestes"><a class="btn" href="${lien(env, 'deploiement')}">Suivre la mise en ligne</a></div>`
    if (etat === 'inconnu')
      return `<p class="etat-projet">${env.serveur.nom} ne donne plus de nouvelles depuis ${duree(age(env.serveur, 'depuis'))}. Le projet tourne peut-être encore : Vercio ne peut pas le vérifier.</p><div class="gestes"><a class="btn" href="#/serveur/${env.serveur.id}">Voir ce que l’on sait</a></div>`
    const suivante =
      env.suivante.version === actuelle.version
        ? `Redéployer ${actuelle.version}`
        : `Déployer ${env.suivante.version}`
    if (etat === 'err') {
      const panne = panneOuverte(env)
      const vers = precedente(env)
      return `<p class="etat-projet">${panne ? `${majuscule(panne.service)} est tombé ${duree(age(actuelle) - age(panne, 'debut'))} après la mise en ligne de ${actuelle.version}. Il cherche « cache-redis », qui n’existe pas.` : 'Un service ne répond plus.'}${ou}</p><div class="gestes"><button type="button" class="btn" data-retour="${env.id}" data-version="${vers.version}" data-f="reparer">${icone('undo-2')}Revenir à ${vers.version}</button><button type="button" class="btn clair" data-deployer="${env.id}" data-f="deployer">${suivante}</button></div>`
    }
    const texte =
      etat === 'att'
        ? `${majuscule(V.ilYA(age(refusRecent(env))))}, ${refusRecent(env).version} n’a pas démarré : ${manque(refusRecent(env))}. ${actuelle.version} est toujours en ligne.`
        : etat === 'stop'
          ? 'Au moins un service est arrêté.'
          : etat === 'cours'
            ? 'Un service redémarre.'
            : `${actuelle.version} est en ligne depuis ${duree(age(actuelle))}.`
    return `<p class="etat-projet">${texte}${ou}</p><div class="gestes"><button type="button" class="btn" data-deployer="${env.id}" data-f="deployer">${icone('rocket')}${suivante}</button><a class="btn clair" href="https://${env.projet.adresse}">Ouvrir le site${icone('arrow-up-right')}</a></div>`
  }
}
const piste = (cle, nom, contenu) =>
  `<div class="ligne piste-${cle}"><div class="etiquette"><h2 class="nom">${nom}</h2><div class="sous" data-valeur="${cle}"></div></div>${contenu}</div>`
const pistesProjet = (env) => `${axe()}<div class="pistes" data-pistes>${couche}
  ${piste('versions', 'Versions', `<div class="voie" data-voie="${env.id}" data-boutons></div>`)}
  ${panneOuverte(env) ? `<div class="ligne piste-cause" aria-hidden="true"><div class="etiquette"></div><div class="lien-cause" data-cause="${env.id}"></div></div>` : ''}
  ${piste('sante', 'Santé', `<div class="voie" data-sante="${env.id}"></div>`)}
  ${piste('sauvegardes', 'Sauvegardes', `<div class="copies" data-copies="${env.id}"></div>`)}
  ${piste('echange', 'Échanges', `<div class="echange" data-echange="${env.id}"></div>`)}</div>`

const ongletFil = (env) =>
  `<div class="deux${env.conteneurs.length > 6 ? ' beaucoup' : ''}"><section class="bloc"><h2>Versions</h2><ul class="versions" data-versions="${env.id}"></ul></section><section class="bloc"><h2>Services maintenant</h2><ul class="services ${env.conteneurs.length > 6 ? 'nombreux' : ''}" data-services="${env.id}">${services(env)}</ul></section></div>`
function listeVersions(env) {
  const choisie = ui.t ? versionA(env, ui.t) : V.enLigne(env)
  const refusChoisi = ui.t
    ? env.deploiements.find(
        (item) => item.etat === 'refusee' && Math.abs(age(item) - ui.t) < ui.echelle / 150,
      )
    : null
  return env.deploiements
    .map((item, rang) => {
      const ouverte = item === (refusChoisi ?? choisie)
      const enLigne = item.etat === 'en-ligne'
      const suivant = env.deploiements
        .slice(0, rang)
        .reverse()
        .find((candidat) => candidat.etat !== 'refusee')
      const periode =
        item.etat === 'refusee'
          ? 'N’a jamais pris le relais'
          : enLigne
            ? `Depuis ${momentDe(age(item))}`
            : `De ${momentDe(age(item))} à ${momentDe(age(suivant))}`
      const copie = sauvegardeA(env, suivant ? age(suivant) : 0)
      const donnees = !env.sauvegardes.length
        ? 'Pas de base : rien à perdre en revenant'
        : copie
          ? `Sauvegarde : ${momentDe(ageSauvegarde(copie))}, ${copie.mo} Mo`
          : 'Plus de sauvegarde de cette époque'
      const etiquetteEtat = enLigne
        ? perdu(env)
          ? statut('inconnu')
          : panneOuverte(env)
            ? statut('err', 'En erreur')
            : statut('ok')
        : item.etat === 'refusee'
          ? statut('att', 'N’a pas démarré')
          : `<span class="quand">${V.ilYA(age(item))}</span>`
      return `<li class="${ouverte ? 'ouverte' : ''}"><button type="button" class="version-tete" data-choisir="${enLigne ? 0 : age(item)}" data-f="version-${rang}" aria-expanded="${ouverte}"><b>${item.version}</b><span class="version-message">${item.message}</span>${etiquetteEtat}</button>${
        ouverte
          ? `<div class="version-corps"><dl><div><dt>Commit</dt><dd class="mono">${item.commit}</dd></div><div><dt>Auteur</dt><dd>${item.auteur}</dd></div><div><dt>${item.etat === 'refusee' ? 'Essai de' : 'Mise en ligne en'}</dt><dd>${item.duree} s</dd></div><div class="large"><dt>Période</dt><dd>${periode}</dd></div>${item.cause ? `<div class="large"><dt>Cause</dt><dd class="mono">${item.cause}</dd></div>` : `<div class="large"><dt>Données</dt><dd>${donnees}</dd></div>`}</dl>${!enLigne && item.etat !== 'refusee' && !perdu(env) && item.version !== V.enLigne(env).version ? `<button type="button" class="btn" data-retour="${env.id}" data-version="${item.version}" data-f="retour-liste">Revenir à ${item.version}</button>` : ''}</div>`
          : ''
      }</li>`
    })
    .join('')
}
const DETAILS = {
  ok: 'En marche',
  err: 'Ne répond plus',
  cours: 'Démarrage',
  stop: 'Arrêté',
  inconnu: 'Sans nouvelles',
}
const mesureService = (item) =>
  item.etat === 'ok'
    ? `${Math.round(V.dernier(item.cpuHist))} % processeur, ${item.mem} Mo${item.env.conteneurs.length > 6 ? '' : `, échange ${V.debit(V.dernier(item.netHist))}`}`
    : DETAILS[item.etat]
function services(env) {
  const rang = (item) => ['err', 'inconnu', 'cours', 'stop', 'ok'].indexOf(item.etat)
  return [...env.conteneurs]
    .sort((a, b) => rang(a) - rang(b))
    .map(
      (item) =>
        `<li>${marque(item.etat)}<div class="service-nom"><b>${item.nom}</b><span data-mesure="${item.id}">${mesureService(item)}</span></div><a class="btn doux petit" href="${lien(env, `logs/${item.nom}`)}" data-f="logs-${item.nom}" aria-label="Logs de ${item.nom}">Logs</a>${
          item.etat === 'inconnu'
            ? ''
            : `<div class="menu-boite"><button type="button" class="btn doux petit rond" data-menu data-f="menu-${item.nom}" aria-expanded="false" aria-label="Actions pour ${item.nom}">${icone('ellipsis')}</button><div class="menu" hidden><button type="button" data-agir="redemarrer" data-conteneur="${item.id}">${item.etat === 'stop' ? 'Démarrer' : 'Redémarrer'}</button>${item.etat === 'stop' ? '' : `<button type="button" data-agir="arreter" data-conteneur="${item.id}">Arrêter</button>`}</div></div>`
        }</li>`,
    )
    .join('')
}

function lignesLogs(env, nom) {
  const suivis = env.conteneurs.filter((item) => !nom || item.nom === nom)
  const panne = env.incidents[0]
  const textes = [
    'GET / 200 en 18 ms',
    'GET /health 200 en 2 ms',
    'connexion réutilisée',
    'POST /session 204 en 31 ms',
    'GET /assets/app.css 304 en 1 ms',
    'tâche terminée en 212 ms',
  ]
  const lignes = suivis.flatMap((item) =>
    Array.from({ length: Math.ceil(26 / suivis.length) }, (_, rang) => ({
      t: 0.2 + (rang + bruit(hacher(item.id) + rang)) * 0.4 * suivis.length,
      nom: item.nom,
      texte: textes[Math.floor(bruit(hacher(item.nom) * 3 + rang) * textes.length)],
    })).filter(
      (entree) =>
        !(panne && panne.service === item.nom && !panne.fin && entree.t < age(panne, 'debut')) &&
        !(perdu(env) && entree.t < age(env.serveur, 'depuis')),
    ),
  )
  if (panne && suivis.some((item) => item.nom === panne.service)) {
    const debut = age(panne, 'debut')
    lignes.push(
      { t: debut + 0.3, nom: panne.service, texte: 'recherche du cache « cache-redis »' },
      { t: debut + 0.1, nom: panne.service, texte: `Error: ${panne.cause}`, ton: 'err' },
      { t: debut, nom: panne.service, texte: 'processus arrêté (code 1)', ton: 'err' },
    )
  }
  return lignes.sort((a, b) => b.t - a.t)
}
const ligneLog = (item) =>
  `<li class="${item.ton ?? ''}"><time>${dateDe(item.t).toLocaleTimeString('fr-FR')}</time><b>${item.nom}</b><span>${item.texte}</span></li>`
function ongletLogs(env, nom) {
  ui.service = env.conteneurs.some((item) => item.nom === nom) ? nom : null
  return `<section class="bloc"><h2>Logs</h2><nav class="filtres" aria-label="Service"><a href="${lien(env, 'logs')}" ${ui.service ? '' : 'aria-current="true"'}>Tous</a>${env.conteneurs.map((item) => `<a href="${lien(env, `logs/${item.nom}`)}" ${item.nom === ui.service ? 'aria-current="true"' : ''}>${marque(item.etat)}${item.nom}</a>`).join('')}</nav>
  ${perdu(env) ? '<p class="aide">Ces lignes datent d’avant la perte de contact.</p>' : ''}<ol class="console" data-logs="${env.id}" tabindex="0" aria-label="Lignes de log">${lignesLogs(env, ui.service).map(ligneLog).join('') || '<li><span>Aucune ligne récente.</span></li>'}</ol></section>`
}
function ongletDonnees(env) {
  const base = env.conteneurs.find((item) => /postgres|mariadb/.test(item.image))
  if (!base)
    return `<section class="bloc"><h2>Pas de base de données</h2><p class="aide">${env.projet.nom} ne garde rien sur le serveur. Revenir à une ancienne version ne fait donc perdre aucune donnée.</p></section>`
  const copies = copiesDe(env)
  const choix = copies.find((item) => item.jours === ui.sauvegarde) ?? V.dernier(copies)
  const maximum = Math.max(...copies.map((item) => item.mo))
  return `<div class="deux"><section class="bloc calme"><h2>${majuscule(momentDe(ageSauvegarde(choix)))}</h2><p class="aide">${choix.mo} Mo. ${choix.testee ? 'Restauration testée avec succès.' : 'Pas encore testée par une restauration.'}</p>
  <div class="frise" role="group" aria-label="Les 7 dernières sauvegardes">${copies.map((item) => `<button type="button" data-copie="${item.jours}" data-f="copie-${item.jours}" aria-pressed="${item === choix}" aria-label="${momentDe(ageSauvegarde(item))}, ${item.mo} Mo"><span style="height:${Math.round((item.mo / maximum) * 100)}%"></span></button>`).join('')}</div>
  ${perdu(env) ? '' : `<button type="button" class="btn" data-restaurer="${env.id}" data-f="restaurer">Restaurer cette sauvegarde</button>`}</section>
  <section class="bloc"><h2>Base de données</h2><dl class="faits"><div><dt>Moteur</dt><dd class="mono">${base.image}</dd></div><div><dt>Service</dt><dd>${base.nom}</dd></div><div><dt>Rythme</dt><dd>Chaque nuit à 03:00</dd></div><div><dt>Sauvegardes gardées</dt><dd>Les 7 dernières réussies</dd></div></dl></section></div>`
}
const lignePort = ({ env, item, port }, detail) =>
  `<li><span class="port" data-ouvert="${port.internet}"><b class="mono">:${port.numero}</b><span>${port.internet ? 'Tout Internet' : 'Serveur seul'}</span></span><span class="fil-port" data-ouvert="${port.internet}"></span><span class="port cible"><b>${item.nom}</b><span>${detail}</span></span><button type="button" class="bascule" role="switch" aria-checked="${port.internet}" aria-label="Ouvrir le port ${port.numero} à Internet" data-port="${port.numero}" data-env="${env.id}" data-f="port-${env.id}-${port.numero}"></button></li>`
const portsDe = (envs) =>
  envs.flatMap((env) =>
    env.conteneurs.flatMap((item) => item.ports.map((port) => ({ env, item, port }))),
  )
const ongletAcces = (
  env,
) => `<div class="deux"><section class="bloc fort"><h2>Qui peut entrer ?</h2><ul class="ports">${portsDe(
  [env],
)
  .map((acces) => lignePort(acces, env.projet.nom))
  .join('')}</ul></section>
  <section class="bloc"><h2>Images</h2><ul class="images">${env.conteneurs
    .slice(0, 6)
    .map(
      (item) =>
        `<li><span class="mono">${item.image.split('/').pop()}</span><span>Aucune faille connue</span></li>`,
    )
    .join('')}</ul></section></div>`
const ongletReglages = (
  env,
) => `<div class="deux"><section class="bloc"><h2>Variables</h2><dl class="faits">${[
  ['PUBLIC_URL', `https://${env.projet.adresse}`],
  ['TZ', 'Europe/Paris'],
  ['LOG_LEVEL', 'info'],
  ['SESSION_SECRET', '•••••••••••••'],
]
  .map(([nom, valeur]) => `<div><dt class="mono">${nom}</dt><dd class="mono">${valeur}</dd></div>`)
  .join('')}</dl></section>
  <section class="bloc"><h2>Arrêter ${env.projet.nom}</h2><p class="aide">Les visiteurs ne pourront plus ouvrir le site. Les données et les versions sont gardées.</p><button type="button" class="btn doux" data-tout-arreter="${env.id}" data-f="tout-arreter" ${perdu(env) ? 'disabled' : ''}>Arrêter le projet</button></section></div>`

function deploiement(env) {
  ui.envs = [env]
  ui.phase = null
  ui.essai = undefined
  ui.dessinerTete = null
  app.innerHTML = `${entete('')}<main id="contenu"><section class="surface scene-surface"><div class="cadre">
    <div class="projet-titre"><a class="retour-accueil" href="${lien(env)}">${icone('arrow-left')}${nomDe(env)}</a></div>
    <div class="scene-tete"><div><h1 class="affiche" data-titre></h1><p class="chapo" data-sous-titre></p></div><p class="compteur" data-compteur aria-hidden="true"></p></div>
    <div class="scene" data-scene aria-hidden="true"><div class="scene-voie"><div class="ancienne"><span class="voile"></span><span class="mots"><b data-ancienne></b><span class="message" data-ancienne-etat></span></span><span class="vie" data-etat="ok"></span>${croix}</div><div class="prolonge"><span class="mots"><b data-prolonge></b><span class="message" data-prolonge-message></span></span><span class="vie" data-etat="ok"></span></div></div>
      <div class="nouvelle"><p><b data-nouvelle></b><span data-detail-etape></span></p><ol class="etapes">${V.ETAPES.map((nom, rang) => `<li data-etape-rang="${rang}"><span class="jauge"><span></span></span><span class="etape-nom">${nom}</span></li>`).join('')}</ol></div>
      <span class="refus tombee">${marque('att')}<span><b data-refusee></b> n’a pas démarré</span></span></div>
    <div class="gestes" data-gestes></div><p class="sr" role="status" data-annonce></p></div></section>
    <div class="cadre suite"><div class="deux journal-deploiement"><section class="console-bloc"><h2>Journal</h2><ol class="phases">${V.ETAPES.map((nom, rang) => `<li data-phase-rang="${rang}" data-etat="attente"><div class="phase-tete"><span class="jauge"><span></span></span><h3>${nom}</h3><span data-duree></span></div><ol class="lignes-log"></ol></li>`).join('')}</ol></section><section class="bloc"><h2>Services</h2><ul class="services" data-essai-services></ul></section></div></div></main>`
  suivreDeploiement(env, true)
}
function suivreDeploiement(env, premier = false) {
  const scene = $('[data-scene]')
  if (!scene) return
  const essai = env.deploiement
  const actuelle = essai?.avant ?? V.enLigne(env)
  const vers = essai?.vers ?? env.suivante
  if (ui.essai !== essai) {
    ui.essai = essai
    ui.instantsEtapes = []
    ui.lignesVues = 0
    $$('.lignes-log').forEach((liste) => liste.replaceChildren())
    $$('[data-duree]').forEach((element) => (element.textContent = ''))
  }
  const retombe =
    essai?.statut === 'refuse' ||
    (essai?.statut === 'retour' && V.dernier(essai.logs)?.texte.startsWith('Retour automatique'))
  const phase = !essai
    ? 'pret'
    : essai.statut === 'en-cours'
      ? 'cours'
      : essai.statut === 'reussi'
        ? 'releve'
        : retombe
          ? 'chute'
          : 'refus'
  const enPanne = Boolean(panneOuverte(env)) || (essai?.panneAvant ?? false)
  if (essai && essai.panneAvant === undefined) essai.panneAvant = enPanne
  if (premier) {
    scene.classList.add('fige')
    if (phase === 'cours' && Date.now() - essai.debut < 1500) scene.dataset.phase = 'pret'
    else scene.dataset.phase = phase
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        scene.classList.remove('fige')
        scene.dataset.phase = ui.phase
      }),
    )
  } else if (!scene.classList.contains('fige')) scene.dataset.phase = phase
  const ecrire = (cle, texte) => {
    const cible = $(`[data-${cle}]`)
    if (cible.textContent !== texte) cible.textContent = texte
  }
  const absent = perdu(env)
  const textes = {
    pret: [
      `${env.projet.nom} : ${vers.version} est prête.`,
      absent
        ? `${env.serveur.nom} ne donne plus de nouvelles : impossible de la mettre en ligne pour l’instant.`
        : `${vers.message}, par ${vers.auteur}. ${actuelle.version} restera en ligne jusqu’à la relève.`,
    ],
    cours: [
      essai?.retour
        ? `${env.projet.nom} revient à ${vers.version}.`
        : `${env.projet.nom} passe en ${vers.version}.`,
      enPanne
        ? `${actuelle.version} est en erreur. ${vers.version} démarre à côté, puis prend sa place.`
        : `${actuelle.version} est toujours en ligne.`,
    ],
    refus: [
      `${env.projet.nom} : ${vers.version} ne démarre pas.`,
      `${actuelle.version} est toujours en ligne.`,
    ],
    chute: [
      `${env.projet.nom} est resté en ${actuelle.version}.`,
      `${vers.version} n’a pas démarré : il manque le module « mjml » dans l’image. ${actuelle.version} est toujours en ligne.`,
    ],
    releve: [
      `${env.projet.nom} est en ${vers.version}.`,
      `${essai?.donnees ? `${essai.donnees} ` : ''}${vers.version === actuelle.version ? 'Le projet a redémarré avec la même version.' : essai?.retour ? (enPanne ? `${vers.version} a remplacé ${actuelle.version}. Le projet répond de nouveau.` : `${actuelle.version} est retirée. Vous pourrez la redéployer.`) : `${vers.version} a remplacé ${actuelle.version}. ${actuelle.version} reste prête si vous voulez revenir.`}`,
    ],
  }[phase]
  ecrire('titre', textes[0])
  ecrire('sous-titre', textes[1])
  ecrire('ancienne', actuelle.version)
  ecrire('ancienne-etat', phase === 'releve' ? '' : enPanne ? 'en erreur' : 'en ligne')
  ecrire('nouvelle', vers.version)
  ecrire(
    'detail-etape',
    essai && phase !== 'releve' ? (phase === 'cours' ? detailEtape(essai) : 'n’a pas démarré') : '',
  )
  ecrire('prolonge', vers.version)
  ecrire('prolonge-message', vers.message)
  ecrire('refusee', vers.version)
  $('.ancienne').classList.toggle('en-panne', enPanne)
  $('.scene-surface').classList.toggle('alerte', (enPanne && phase !== 'releve') || absent)
  if (phase !== ui.phase) {
    if (!premier) $('[data-annonce]').textContent = `${textes[0]} ${textes[1]}`
    const gestes = $('[data-gestes]')
    const avaitFocus = gestes.contains(document.activeElement)
    gestes.innerHTML = {
      pret: absent
        ? `<a class="btn" href="#/serveur/${env.serveur.id}">Voir ce que l’on sait</a>`
        : `<button type="button" class="btn" data-deployer="${env.id}">${icone('rocket')}Déployer</button>`,
      cours: `<a class="btn clair" href="${lien(env)}">Voir le projet pendant ce temps</a>`,
      refus: `<a class="btn clair" href="${lien(env)}">Voir le projet pendant ce temps</a>`,
      chute: `<a class="btn" href="${lien(env)}">Retour au projet</a><button type="button" class="btn clair" data-voir-cause>Voir la ligne en cause</button>`,
      releve: `<a class="btn" href="#/">Voir tous les projets</a><a class="btn clair" href="${lien(env)}">Voir ${env.projet.nom}</a>`,
    }[phase]
    if (avaitFocus) {
      const titre = $('[data-titre]')
      titre.tabIndex = -1
      titre.focus({ preventScroll: true })
    }
    ui.phase = phase
  }
  const rang = essai ? essai.etape : -1
  if (essai && !ui.instantsEtapes[rang]) ui.instantsEtapes[rang] = Date.now()
  const plein = (index) =>
    index < rang
      ? 1
      : index === rang
        ? essai.statut === 'reussi'
          ? 1
          : Math.max(0.08, avanceReelle(essai))
        : 0
  $$('[data-etape-rang], [data-phase-rang]').forEach((element) => {
    const index = Number(element.dataset.etapeRang ?? element.dataset.phaseRang)
    const rate = index === rang && ['refus', 'chute'].includes(phase)
    $('.jauge span', element).style.transform = `scaleX(${rate ? 1 : plein(index)})`
    element.dataset.etat =
      !essai || index > rang
        ? 'attente'
        : rate
          ? 'echec'
          : index < rang || phase === 'releve'
            ? 'fait'
            : 'cours'
    const temps = $('[data-duree]', element)
    if (temps && essai?.retour && index === 1 && rang > 1) temps.textContent = 'déjà sur le serveur'
    if (temps && ui.instantsEtapes[index] && !premier) {
      const fin =
        ui.instantsEtapes.slice(index + 1).find(Boolean) ?? (phase === 'cours' ? Date.now() : null)
      if (fin)
        temps.textContent = `${Math.max(1, Math.round((fin - ui.instantsEtapes[index]) / 1000))} s`
    }
  })
  if (essai) {
    for (const item of essai.logs.slice(ui.lignesVues)) {
      const entree = document.createElement('li')
      entree.className = `${item.ton}${premier ? '' : ' entre'}`
      entree.innerHTML = `<time>${item.heure}</time><span>${item.texte}</span>`
      $(`[data-phase-rang="${item.etape}"] .lignes-log`).append(entree)
    }
    ui.lignesVues = essai.logs.length
  }
  ecrire(
    'compteur',
    essai
      ? `${essai.statut === 'en-cours' ? Math.round((Date.now() - essai.debut) / 1000) : essai.secondes} s`
      : '',
  )
  const etats = {
    attente: ['stop', 'En attente'],
    image: essai?.etape > 1 ? ['stop', 'Image prête'] : ['cours', 'Téléchargement de l’image'],
    demarre: ['cours', 'Démarrage'],
    ok: ['ok', 'En marche'],
    echec: ['err', 'Arrêté au démarrage'],
  }
  const contenu = env.conteneurs
    .map((item) => {
      const suivi = essai?.services[item.nom]
      const [forme, texte] =
        suivi && phase !== 'chute'
          ? etats[suivi]
          : [
              item.etat,
              suivi
                ? `${actuelle.version}, en marche`
                : `${DETAILS[item.etat]}${essai ? ', ne change pas' : ''}`,
            ]
      return `<li>${marque(forme)}<div class="service-nom"><b>${item.nom}</b><span>${texte}</span></div></li>`
    })
    .join('')
  const liste = $('[data-essai-services]')
  if (liste.dataset.contenu !== contenu) {
    liste.innerHTML = contenu
    liste.dataset.contenu = contenu
  }
}

function serveurs() {
  if (!plusieursServeurs()) return serveur(V.etat.serveurs[0])
  const absents = V.etat.serveurs.filter((item) => item.etat === 'inconnu')
  app.innerHTML = `${entete('serveurs')}<main id="contenu"><section class="surface courte"><div class="cadre"><div class="tete"><h1 class="affiche">${V.etat.serveurs.length} serveurs</h1><p class="chapo">${absents.map((item) => `${item.nom} ne donne plus de nouvelles depuis ${duree(age(item, 'depuis'))}. Les autres répondent.`).join(' ') || 'Tous répondent.'}</p></div></div></section>
  <div class="cadre suite"><section class="bloc"><h2>État des serveurs</h2><ul class="liste-serveurs">${[
    ...V.etat.serveurs,
  ]
    .sort(
      (a, b) =>
        ['inconnu', 'att', 'ok'].indexOf(disquePlein(a) ? 'att' : a.etat) -
        ['inconnu', 'att', 'ok'].indexOf(disquePlein(b) ? 'att' : b.etat),
    )
    .map(
      (item) =>
        `<li>${marque(disquePlein(item) ? 'att' : item.etat)}<div class="service-nom"><a href="#/serveur/${item.id}">${item.nom}</a><span>${item.lieu}, ${V.pluriel(V.envsDe(item).length, 'projet')}</span></div>${item.etat === 'ok' ? `<span class="charge">Processeur <b data-cpu="${item.id}">${Math.round(V.dernier(item.cpuHist))} %</b></span><span class="charge">Mémoire <b>${item.mem} %</b></span><span class="charge">Disque libre <b>${item.libre} Go</b></span>` : `<span class="charge large">Sans nouvelles depuis ${duree(age(item, 'depuis'))}</span>`}</li>`,
    )
    .join('')}</ul></section></div></main>`
  ui.dessinerTete = null
}
function serveur(item) {
  const envs = V.envsDe(item)
  const absent = item.etat === 'inconnu'
  ui.envs = envs
  const sauvegardes = envs.filter((env) => env.sauvegardes.length)
  app.innerHTML = `${entete('serveurs')}<main id="contenu"><section class="surface ${absent || enAlerte(envs) ? 'alerte' : ''}" data-fil><div class="cadre">
    ${plusieursServeurs() ? `<div class="projet-titre"><a class="retour-accueil" href="#/serveurs">${icone('arrow-left')}Tous les serveurs</a></div>` : ''}<div class="tete" data-tete></div>${axe()}<div class="pistes" data-pistes>${couche}<section class="groupe sans-tete" data-etat="${item.etat}"><h2 class="sr">Projets sur ${item.nom}</h2><ul class="lignes">${envs.map(ligne).join('')}</ul>${absent ? `<div class="contact" data-contact="${item.id}"></div>` : ''}</section></div></div></section>
    <div class="cadre suite">${
      absent
        ? `<div class="deux"><section class="bloc"><h2>À vérifier, dans cet ordre</h2><ol class="verifs"><li><h3>Les sites s’ouvrent-ils ?</h3><p>S’ils répondent, seul le lien avec Vercio est coupé.</p><div class="gestes">${envs.map((env) => `<a class="btn doux" href="https://${env.projet.adresse}">${env.projet.nom}${icone('arrow-up-right')}</a>`).join('')}</div></li><li><h3>Le serveur est-il allumé ?</h3><p>Regardez son état chez votre hébergeur, à ${item.lieu}.</p></li><li><h3>Répond-il en SSH ?</h3><p>Copiez cette commande dans un terminal.</p><button type="button" class="commande mono" data-copier="ssh root@${item.ip}" data-f="copier"><span>ssh root@${item.ip}</span>${icone('copy')}</button></li></ol></section>
      <section class="bloc calme"><h2>Ce que l’on sait encore</h2><dl class="faits"><div><dt>Dernier contact</dt><dd>${majuscule(momentDe(age(item, 'depuis')))}</dd></div><div><dt>À ce moment-là</dt><dd>${V.pluriel(envs.length, 'projet')} en ligne, aucune erreur</dd></div><div><dt>Disque</dt><dd>${item.libre} Go libres sur ${item.disque}</dd></div>${sauvegardes.map((env) => `<div><dt>Sauvegarde de ${env.projet.nom}</dt><dd>${majuscule(momentDe(ageSauvegarde(V.dernier(env.sauvegardes))))}</dd></div>`).join('')}</dl><p class="aide">Au retour du serveur, l’état réel s’affichera ici. Vercio ne redémarrera rien.</p></section></div>`
        : `<section class="bloc"><h2>Fiche du serveur</h2><dl class="faits large"><div><dt>Lieu</dt><dd>${item.lieu}</dd></div><div><dt>Adresse</dt><dd class="mono">${item.ip}</dd></div><div><dt>Processeur</dt><dd><span data-cpu="${item.id}">${Math.round(V.dernier(item.cpuHist))} %</span> de ${item.coeurs} cœurs</dd></div><div><dt>Mémoire</dt><dd>${item.mem} % de ${item.memoire} Go</dd></div><div><dt>Disque</dt><dd>${item.libre} Go libres sur ${item.disque}</dd></div><div><dt>Docker</dt><dd class="mono">${item.docker}</dd></div></dl></section>`
    }</div></main>`
  ui.dessinerTete = () => {
    if (ui.t) return teteDuPasse(envs)
    if (absent)
      return `<h1 class="affiche">${item.nom} ne donne plus de nouvelles.</h1><p class="chapo">Vercio n’arrive plus à joindre ce serveur depuis ${duree(age(item, 'depuis'))}. Ses projets tournent peut-être encore : on ne peut pas le savoir d’ici.</p><div class="gestes"><button type="button" class="btn" data-reessayer="${item.id}" data-f="reessayer">Réessayer maintenant</button><span role="status" data-essai-contact></span></div>`
    if (item.absence)
      return `<h1 class="affiche">${item.nom} répond de nouveau.</h1><p class="chapo">${V.pluriel(envs.length, 'projet')} en ligne. Vercio est resté ${duree(age(item.absence, 'debut') - age(item.absence, 'fin'))} sans nouvelles et n’a rien redémarré.</p>`
    if (disquePlein(item))
      return `<h1 class="affiche">Le disque de ${item.nom} est presque plein.</h1><p class="chapo">${attention().find((alerte) => alerte.genre === 'disque' && alerte.serveur === item).cause}</p>`
    return `<h1 class="affiche">${item.nom} répond.</h1><p class="chapo">${V.pluriel(envs.length, envs.some(plusieursEnvs) ? 'environnement' : 'projet')} sur ce serveur, à ${item.lieu}.</p>`
  }
}
function ports() {
  const liste = portsDe(V.envs())
  const ouverts = liste.filter(({ port }) => port.internet).length
  app.innerHTML = `${entete('ports')}<main id="contenu"><section class="surface courte"><div class="cadre"><div class="tete"><h1 class="affiche">${ouverts > 1 ? `${ouverts} ports ouverts` : `${ouverts} port ouvert`} à Internet</h1></div></div></section><div class="cadre suite"><section class="bloc fort"><h2>Qui peut entrer ?</h2><ul class="ports en-colonnes">${liste.map((acces) => lignePort(acces, `${nomDe(acces.env)}${plusieursServeurs() ? `, ${acces.env.serveur.nom}` : ''}`)).join('')}</ul></section></div></main>`
  ui.dessinerTete = null
}
function reglages() {
  app.innerHTML = `${entete('reglages')}<main id="contenu"><section class="surface courte"><div class="cadre"><div class="tete"><h1 class="affiche">Réglages</h1></div></div></section><div class="cadre suite deux"><section class="bloc"><h2>Équipe</h2><dl class="faits"><div><dt>Camille</dt><dd>Administrateur</dd></div><div><dt>Inès</dt><dd>Déployeur</dd></div><div><dt>Malo</dt><dd>Déployeur</dd></div></dl></section><section class="bloc"><h2>Alertes</h2><dl class="faits"><div><dt>Projet en erreur</dt><dd>E-mail</dd></div><div><dt>Version qui ne démarre pas</dt><dd>E-mail</dd></div><div><dt>Serveur sans nouvelles</dt><dd>E-mail</dd></div></dl></section></div></main>`
  ui.dessinerTete = null
}

const adresseNouveau = () =>
  plusieursServeurs()
    ? `parcours-serveurs.html?${new URLSearchParams({ situation: V.etat.situation, theme: document.documentElement.classList.contains('sombre') ? 'sombre' : 'clair', ...(V.params.has('nu') ? { nu: 1 } : {}) })}#/placer`
    : '#/nouveau'
function nouveau() {
  app.innerHTML = `${entete('')}<main id="contenu"><section class="surface courte"><div class="cadre"><div class="projet-titre"><a class="retour-accueil" href="#/">${icone('arrow-left')}Tous les projets</a></div><div class="tete"><h1 class="affiche">Nouveau projet</h1><p class="chapo">Vercio lit votre fichier Compose et vous montre les services avant de lancer quoi que ce soit.</p></div></div></section>
  <div class="cadre suite"><form class="bloc formulaire" data-nouveau novalidate><label for="depot">Adresse du dépôt Git</label><p class="aide" id="depot-aide">Le fichier docker-compose.yml doit se trouver à la racine.</p><input class="champ" id="depot" name="depot" type="url" autocomplete="off" placeholder="https://github.com/vous/projet" aria-describedby="depot-aide depot-erreur"><p class="erreur" id="depot-erreur" role="alert"></p><p>Le projet tournera sur ${V.etat.serveurs[0].nom}.</p><button class="btn">Lire le fichier Compose</button><p class="note-maquette" role="status"></p></form></div></main>`
  ui.dessinerTete = null
}
document.addEventListener('submit', (event) => {
  if (!event.target.matches('[data-nouveau]')) return
  event.preventDefault()
  const champ = $('#depot')
  const valide = /^https?:\/\/[^\s/]+\/\S+/.test(champ.value.trim())
  champ.setAttribute('aria-invalid', !valide)
  $('#depot-erreur').textContent = valide
    ? ''
    : 'Entrez une adresse complète, par exemple https://github.com/vous/projet.'
  $('.note-maquette').textContent = valide
    ? 'La maquette s’arrête ici : la lecture du fichier et le choix des services ne sont pas dessinés.'
    : ''
  if (!valide) champ.focus()
})
const enPause = () => document.documentElement.classList.contains('pause')
function entete(actif) {
  const liens = [
    ['', 'Projets', '#/'],
    ['serveurs', plusieursServeurs() ? 'Serveurs' : 'Serveur', '#/serveurs'],
    ['ports', 'Ports', '#/ports'],
    ['reglages', 'Réglages', '#/reglages'],
  ]
  const nav = liens
    .map(
      ([cle, nom, adresse]) =>
        `<a href="${adresse}" data-f="nav-${cle}" ${cle === actif ? 'aria-current="page"' : ''}>${nom}</a>`,
    )
    .join('')
  return `<a class="evitement" href="#contenu" data-evitement>Aller au contenu</a><header class="entete"><div class="entete-barre"><a class="logo" href="#/" aria-label="Vercio, tous les projets">${logo()}</a><nav class="nav-large" aria-label="Navigation principale">${nav}</nav>
  <a class="btn sur-page nouveau" href="${adresseNouveau()}" data-f="nouveau">${icone('plus')}Nouveau projet</a><button type="button" class="chercher" aria-label="Chercher un projet ou un serveur" data-chercher data-f="chercher">${icone('search')}<span>Chercher</span><kbd>Ctrl K</kbd></button><div class="menu-boite compte"><button type="button" class="avatar" data-menu data-f="compte" aria-expanded="false" aria-label="Menu de Camille">C</button><div class="menu" hidden><div class="nav-menu">${nav}<a href="${adresseNouveau()}">Nouveau projet</a></div><button type="button" data-raccourcis>Raccourcis clavier</button><button type="button" data-pause>${enPause() ? 'Relancer les animations' : 'Mettre les animations en pause'}</button></div></div></div></header>`
}

const largeurVoie = () => $('[data-regle]')?.clientWidth ?? 0
function peindreFil() {
  const fil = $('[data-fil]')
  if (!fil) return
  const W = largeurVoie()
  const h = parseFloat(getComputedStyle(fil).getPropertyValue('--h')) || 52
  const cle = document.activeElement?.dataset?.f
  $$('[data-voie]').forEach((element) => {
    element.innerHTML = dessinerVoie(V.env(element.dataset.voie), W, {
      bouton: 'boutons' in element.dataset,
      mini: h * 0.86,
    })
    element.closest('.ligne').classList.toggle('a-refus', Boolean($('.refus', element)))
  })
  $$('[data-repli]').forEach((element) => {
    const cible = V.serveur(element.dataset.repli)
    const envs = V.envsDe(cible)
    const absent = cible.etat === 'inconnu'
    const marques = envs
      .flatMap((env) => env.deploiements)
      .map((item) => age(item))
      .filter((t) => t < ui.echelle)
    element.innerHTML = `<span class="piece ligne" style="left:0;width:100%"><span class="corps"><span class="mots"><b>${V.pluriel(envs.length, 'projet')}</b><span class="message">${absent ? 'sans nouvelles' : `${marques.length ? V.pluriel(marques.length, 'changement') : 'aucun changement'} dans ${ECHELLES.find(([minutes]) => minutes === ui.echelle)[2]}`}</span></span>${absent ? '' : `<span class="debit">Processeur <span data-cpu="${cible.id}">${Math.round(V.dernier(cible.cpuHist))} %</span></span>`}${disquePlein(cible) ? `<span class="disque">${marque('att')}${cible.libre} Go libres</span>` : `<span class="vie" data-etat="${absent ? 'stop' : 'ok'}"></span>`}</span></span>`
  })
  $$('[data-contact]').forEach((element) => {
    const t = age(V.serveur(element.dataset.contact), 'depuis')
    element.hidden = t > ui.echelle
    element.style.setProperty('--x', Math.min(1 - t / ui.echelle, 1 - (h * 0.86) / W))
    element.innerHTML = `<span>Dernier contact, ${heureDe(t)}</span>`
  })
  $$('[data-sante]').forEach(
    (element) => (element.innerHTML = dessinerSante(V.env(element.dataset.sante), W)),
  )
  $$('[data-echange]').forEach(
    (element) => (element.innerHTML = dessinerEchange(V.env(element.dataset.echange))),
  )
  $$('[data-echange-plein]').forEach(
    (element) =>
      (element.innerHTML = barresEchange(V.env(element.dataset.echangePlein), W < 560 ? 30 : 60)),
  )
  $$('[data-copies]').forEach(
    (element) => (element.innerHTML = dessinerCopies(V.env(element.dataset.copies))),
  )
  $$('[data-cause]').forEach(
    (element) => (element.innerHTML = dessinerCause(V.env(element.dataset.cause), W)),
  )
  const legende = $('[data-legende]')
  if (legende) legende.hidden = !$('.encoche')
  $('.graduations').innerHTML = graduations(W)
    .map(([x, texte]) => `<span style="left:${x.toFixed(1)}px" data-x="${x}">${texte}</span>`)
    .join('')
  if (cle && document.activeElement?.dataset?.f !== cle)
    $(`[data-f="${cle}"]`)?.focus({ preventScroll: true })
}
const insecables = (texte) => texte.replace(/« /g, '«\u00a0').replace(/ ([»:!?])/g, '\u00a0$1')
function poserTexte(element, brut) {
  const contenu = insecables(brut)
  if (!element || element.dataset.contenu === contenu) return
  const cle = element.contains(document.activeElement) ? document.activeElement.dataset.f : null
  element.innerHTML = contenu
  element.dataset.contenu = contenu
  if (cle) ($(`[data-f="${cle}"]`, element) ?? $('[data-curseur]'))?.focus({ preventScroll: true })
}
function placerCurseur(t = ui.t) {
  ui.t = t < ui.echelle / 400 ? 0 : Math.min(t, ui.echelle)
  if (ui.dessinerTete) poserTexte($('[data-tete]'), ui.dessinerTete())
  const fil = $('[data-fil]')
  if (!fil) return
  const W = largeurVoie()
  const pos = 1 - ui.t / ui.echelle
  fil.style.setProperty('--pos', pos)
  fil.classList.toggle('au-passe', ui.t > 0)
  const poignee = $('.poignee')
  poignee.textContent = ui.t
    ? ui.echelle > JOURNEE
      ? `${dateDe(ui.t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}, ${heureDe(ui.t)}`
      : heureDe(ui.t)
    : 'Maintenant'
  const demi = poignee.offsetWidth / 2
  const x = borner(pos * W, demi, W - demi)
  poignee.style.transform = `translateX(${x - demi}px)`
  const fleches = $('.pas')
  const butee =
    fleches?.offsetParent &&
    fleches.getBoundingClientRect().bottom > $('[data-regle]').getBoundingClientRect().top + 8
      ? fleches.getBoundingClientRect().right - $('[data-regle]').getBoundingClientRect().left + 18
      : 0
  $$('.graduations span').forEach((element) => {
    const moitie = element.offsetWidth / 2
    const centre = Number(element.dataset.x)
    const recul = ui.t ? 0 : Math.max(0, centre + moitie + 10 - (x - demi))
    const pose = centre - (recul < 48 ? recul : 0)
    element.style.left = `${pose.toFixed(1)}px`
    element.classList.toggle(
      'cachee',
      pose - moitie < butee || Math.abs(pose - x) < demi + moitie + 8,
    )
  })
  const curseur = $('[data-curseur]')
  curseur.value = pos
  curseur.setAttribute(
    'aria-valuetext',
    ui.t ? `${majuscule(momentDe(ui.t))}. ${phraseMoment(ui.envs)}` : 'Maintenant',
  )
  $$('[data-sous]').forEach((element) =>
    poserTexte(element, sousTitre(V.env(element.dataset.sous))),
  )
  $$('button.piece').forEach((element) =>
    element.classList.toggle(
      'active',
      ui.t > 0 &&
        Number(element.dataset.choisir) >= ui.t - ui.echelle / 300 &&
        Number(element.dataset.jusque) < ui.t - ui.echelle / 300,
    ),
  )
  if (!$('[data-valeur]')) return
  const [env] = ui.envs
  const valeur = (cle, texte) => poserTexte($(`[data-valeur="${cle}"]`), texte)
  const etat = etatA(env, ui.t)
  valeur('versions', versionA(env, ui.t)?.version ?? 'Inconnue')
  valeur(
    'sante',
    etat === 'err'
      ? `<span class="puce">${statut('err', 'En erreur')}</span>`
      : etat === 'inconnu'
        ? `<span class="puce">${statut('inconnu')}</span>`
        : ({ cours: 'Démarrage', stop: ui.t ? 'Inconnue' : 'Arrêté' }[etat] ?? 'Tout répond'),
  )
  valeur('echange', texteEchange(env))
  const copie = sauvegardeA(env, ui.t)
  valeur(
    'sauvegardes',
    copie
      ? ui.t
        ? `La plus proche : ${duree(ageSauvegarde(copie) - ui.t)} avant`
        : `Dernière ${V.ilYA(ageSauvegarde(copie))}`
      : 'Aucune',
  )
  $$('.copie').forEach((element) =>
    element.classList.toggle('utile', Number(element.dataset.jours) === copie?.jours),
  )
  poserTexte($('[data-versions]'), listeVersions(env))
}
function texteEchange(env) {
  if (!ui.t) return perdu(env) ? 'Inconnu' : V.debit(echangeActuel(env))
  const valeur = echangeA(env, ui.t)
  return valeur === null ? (ui.t > GARDE_MESURES ? 'Non gardé' : 'Inconnu') : V.debit(valeur)
}
function deplacer(t) {
  const tete = $('[data-tete]')
  if (tete && !ui.t && t > 0) tete.style.minHeight = `${tete.offsetHeight}px`
  placerCurseur(t)
}

const pageDuDeploiement = () => route()[0] === 'projet' && route()[3] === 'deploiement'
function dessiner(origine = '') {
  const foyer = document.activeElement?.dataset?.f
  const [page, a, b, onglet = '', argument] = route()
  const env =
    page === 'projet' ? (V.env(`${a}/${b ?? 'production'}`) ?? V.projet(a)?.envs[0]) : null
  if (origine) {
    ui.t = 0
    const cible =
      page === 'serveur'
        ? V.envsDe(V.serveur(a) ?? V.etat.serveurs[0])
        : page === 'serveurs'
          ? V.envsDe(V.etat.serveurs[0])
          : env
            ? [env]
            : V.envs()
    ui.echelle = echelleUtile(cible)
    if (onglet === 'fil' && Number(argument) >= 0) {
      ui.t = Number(argument)
      ui.echelle = (ECHELLES.find(([minutes]) => minutes >= Math.max(ui.t * 1.15, 1)) ??
        V.dernier(ECHELLES))[0]
    }
  }
  if (env && onglet === 'deploiement') deploiement(env)
  else if (env) projet(env, onglet, argument)
  else if (page === 'serveur' && V.serveur(a)) serveur(V.serveur(a))
  else if (page === 'serveurs') serveurs()
  else if (page === 'ports') ports()
  else if (page === 'reglages') reglages()
  else if (page === 'nouveau') nouveau()
  else accueil()
  peindreFil()
  placerCurseur(ui.t)
  const console = $('[data-logs]')
  if (console) console.scrollTop = console.scrollHeight
  if (origine === 'route') {
    const titre = $('h1')
    titre.tabIndex = -1
    titre.focus({ preventScroll: true })
  } else if (foyer) $(`[data-f="${foyer}"]`)?.focus({ preventScroll: true })
}

function dialogue({ titre, corps, action, faire }) {
  const boite = document.createElement('dialog')
  boite.className = 'dialogue'
  boite.setAttribute('aria-labelledby', 'dialogue-titre')
  boite.innerHTML = `<form method="dialog"><h2 id="dialogue-titre">${titre}</h2>${corps}${action ? `<div class="gestes"><button class="btn" value="oui">${action}</button><button class="btn sur-page" value="">Annuler</button></div>` : '<div class="gestes"><button class="btn" value="">Fermer</button></div>'}</form>`
  document.body.append(boite)
  boite.addEventListener('close', () => {
    const oui = boite.returnValue === 'oui'
    const choix = new FormData($('form', boite))
    boite.remove()
    if (oui) faire(choix)
  })
  boite.addEventListener('click', (event) => event.target === boite && boite.close())
  boite.showModal()
}
function lancer(env, options, donnees) {
  V.deployer(env, options)
  if (donnees && env.deploiement) env.deploiement.donnees = donnees
  aller(`projet/${env.id}/deploiement`)
}
function revenir(env, version, confirmer = false) {
  const vers = valides(env).find((item) => item.version === version)
  const options = { vers, retour: true }
  const sansBase = () => lancer(env, options, 'Ce projet n’a pas de base : aucune donnée perdue.')
  if (!env.sauvegardes.length)
    return confirmer
      ? dialogue({
          titre: `Revenir à ${version} ?`,
          corps: `<p>${version} remplacera ${V.enLigne(env).version} sur ${nomDe(env)}. Ce projet n’a pas de base : aucune donnée ne sera perdue.</p>`,
          action: `Revenir à ${version}`,
          faire: sansBase,
        })
      : sansBase()
  const rang = valides(env).indexOf(vers)
  const remplacante = rang ? valides(env)[rang - 1] : null
  const instant = ui.t && versionA(env, ui.t) === vers ? ui.t : remplacante ? age(remplacante) : 0
  const copie = sauvegardeA(env, instant)
  const perte = copie ? ageSauvegarde(copie) : 0
  dialogue({
    titre: `Revenir à ${version} ?`,
    corps: `<p>${version} remplacera ${V.enLigne(env).version} sur ${nomDe(env)}.</p><fieldset><legend>Et les données ?</legend>
      <label class="choix"><input type="radio" name="donnees" value="garder" checked><span><b>Garder les données actuelles</b><span>Rien n’est perdu. À choisir si seul le code pose problème.</span></span></label>
      ${copie ? `<label class="choix"><input type="radio" name="donnees" value="copie"><span><b>Reprendre la sauvegarde : ${momentDe(perte)}</b><span>${copie.mo} Mo, prise ${duree(perte - instant)} avant ${ui.t ? 'l’instant choisi' : `la mise en ligne de ${remplacante?.version}`}${copie.testee ? ', restauration testée' : ''}. Tout ce qui a été enregistré depuis serait perdu : ${duree(perte)} de données.</span></span></label>` : '<p class="aide">Aucune sauvegarde ne remonte aussi loin : Vercio garde les 7 dernières.</p>'}</fieldset>`,
    action: `Revenir à ${version}`,
    faire: (choix) =>
      lancer(
        env,
        options,
        choix.get('donnees') === 'copie'
          ? `Données reprises de la sauvegarde : ${momentDe(perte)}.`
          : 'Les données n’ont pas changé.',
      ),
  })
}
function commandes() {
  const demander = (env) =>
    dialogue({
      titre: `Déployer ${env.suivante.version} ?`,
      corps: `<p>${env.suivante.message}, par ${env.suivante.auteur}. ${env.suivante.version} remplacera ${V.enLigne(env).version} sur ${nomDe(env)}.</p>`,
      action: 'Déployer',
      faire: () => lancer(env, { echec: ui.echec }),
    })
  const urgents = [...V.envs()].sort((a, b) => Boolean(panneOuverte(b)) - Boolean(panneOuverte(a)))
  const joignables = urgents.filter((env) => !perdu(env))
  return [
    ...joignables.map((env) => ({
      nom: `Déployer ${env.suivante.version}`,
      detail: nomDe(env),
      mots: 'mettre en ligne',
      signe: icone('rocket'),
      faire: () => demander(env),
    })),
    ...joignables.filter(precedente).map((env) => ({
      nom: `Revenir à ${precedente(env).version}`,
      detail: nomDe(env),
      mots: 'retour arriere',
      signe: icone('undo-2'),
      faire: () => revenir(env, precedente(env).version, true),
    })),
    ...urgents.map((env) => ({
      nom: 'Voir les logs',
      detail: nomDe(env),
      mots: 'journal',
      signe: icone('scroll-text'),
      adresse: lien(env, 'logs'),
    })),
    ...urgents
      .filter((env) => env.sauvegardes.length)
      .map((env) => ({
        nom: 'Voir les sauvegardes',
        detail: nomDe(env),
        mots: 'restaurer donnees base',
        signe: icone('database-backup'),
        adresse: lien(env, 'donnees'),
      })),
    {
      nom: 'Nouveau projet',
      detail: '',
      mots: 'ajouter creer',
      signe: icone('folder-plus'),
      adresse: adresseNouveau(),
    },
  ]
}
function chercher() {
  const boite = document.createElement('dialog')
  boite.className = 'dialogue palette'
  boite.setAttribute('aria-label', 'Chercher ou agir')
  const lieux = [
    ...V.envs().map((env) => ({
      nom: nomDe(env),
      detail: `${V.enLigne(env).version}${plusieursServeurs() ? `, ${env.serveur.nom}` : ''}`,
      adresse: lien(env),
      signe: marque(V.etatEnv(env)),
    })),
    ...V.etat.serveurs.map((item) => ({
      nom: item.nom,
      detail: `Serveur, ${item.lieu}`,
      adresse: `#/serveur/${item.id}`,
      signe: marque(etatServeur(item) === 'att' ? 'att' : item.etat),
    })),
  ]
  const cibles = [...lieux, ...commandes()]
  boite.innerHTML =
    '<input type="text" class="champ" autocomplete="off" placeholder="Projet, serveur, ou action : déployer, revenir, logs, sauvegarde" aria-label="Projet, serveur ou action"><ul class="resultats"></ul>'
  const champ = $('input', boite)
  const simple = (texte) =>
    texte
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const lister = () => {
    const demande = simple(champ.value).split(/\s+/).filter(Boolean)
    const trouves = cibles
      .filter(({ nom, detail, mots = '' }) =>
        demande.every((mot) =>
          simple(`${nom} ${detail} ${mots}`)
            .split(/[\s(),]+/)
            .some((candidat) => candidat.startsWith(mot)),
        ),
      )
      .slice(0, 8)
    $('ul', boite).innerHTML =
      trouves
        .map(
          ({ nom, detail, adresse, signe, faire }) =>
            `<li>${faire ? `<button type="button" data-commande="${cibles.findIndex((item) => item.faire === faire)}">` : `<a href="${adresse}">`}${signe}<b>${nom}</b><span>${detail}</span>${faire ? '</button>' : '</a>'}</li>`,
        )
        .join('') ||
      '<li class="aide">Rien ne correspond. Essayez un nom de projet, ou « déployer ».</li>'
  }
  champ.addEventListener('input', lister)
  boite.addEventListener('keydown', (event) => {
    const liens = $$('a, button', boite)
    const rang = liens.indexOf(document.activeElement)
    if (event.key === 'Enter' && event.target === champ) {
      event.preventDefault()
      if (!event.repeat) liens[0]?.click()
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      liens[Math.min(rang + 1, liens.length - 1)]?.focus()
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      ;(liens[rang - 1] ?? champ).focus()
    }
  })
  boite.addEventListener('click', (event) => {
    const element = event.target.closest('a, button')
    if (event.target !== boite && !element) return
    boite.close()
    if (element?.dataset.commande) cibles[element.dataset.commande].faire()
  })
  boite.addEventListener('close', () => boite.remove())
  document.body.append(boite)
  lister()
  boite.showModal()
}

const fermerMenus = (sauf) =>
  $$('[data-menu][aria-expanded="true"]')
    .filter((item) => item !== sauf)
    .forEach((item) => {
      item.setAttribute('aria-expanded', 'false')
      item.nextElementSibling.hidden = true
    })
const echellePour = (t) => ECHELLES.find(([minutes]) => minutes >= t) ?? V.dernier(ECHELLES)
const ACTIONS = {
  evitement: (_, event) => {
    event.preventDefault()
    const cible = $('#contenu')
    cible.tabIndex = -1
    cible.focus()
  },
  echelle: (valeur) => {
    ui.echelle = Number(valeur)
    $$('.echelles [data-echelle]').forEach((item) =>
      item.setAttribute('aria-pressed', item.dataset.echelle === valeur),
    )
    ui.t = Math.min(ui.t, ui.echelle)
    peindreFil()
    placerCurseur()
  },
  saut: (sens) => {
    const connus = evenements(ui.envs).map((item) => item.t)
    const marge = ui.echelle / 400
    const cible =
      sens === '1'
        ? connus.find((t) => t > ui.t + marge)
        : ([...connus].reverse().find((t) => t < ui.t - marge) ?? 0)
    if (cible === undefined || cible > 30 * JOURNEE) return
    if (cible > ui.echelle) ACTIONS.echelle(String(echellePour(cible)[0]))
    deplacer(cible)
  },
  maintenant: () => {
    deplacer(0)
    $('[data-curseur]')?.focus({ preventScroll: true })
  },
  choisir: (t) => {
    const cible = Number(t)
    if (cible > ui.echelle) ACTIONS.echelle(String(echellePour(cible)[0]))
    deplacer(cible)
  },
  retour: (id, _, element) => revenir(V.env(id), element.dataset.version),
  deployer: (id) => lancer(V.env(id), { echec: ui.echec }),
  pli: (cle) => {
    if (ui.plis.has(cle)) ui.plis.delete(cle)
    else ui.plis.add(cle)
    dessiner()
  },
  menu: (_, __, element) => {
    const ouvrir = element.getAttribute('aria-expanded') !== 'true'
    element.setAttribute('aria-expanded', ouvrir)
    element.nextElementSibling.hidden = !ouvrir
    if (ouvrir)
      $$('a, button', element.nextElementSibling)
        .find((item) => item.offsetParent)
        ?.focus()
  },
  agir: (action, _, element) => {
    const conteneur = V.envs()
      .flatMap((env) => env.conteneurs)
      .find((item) => item.id === element.dataset.conteneur)
    fermerMenus()
    $(`[data-f="menu-${conteneur.nom}"]`)?.focus()
    if (action !== 'arreter') return V.agir(conteneur, action)
    dialogue({
      titre: `Arrêter ${conteneur.nom} ?`,
      corps: `<p>${nomDe(conteneur.env)} devra se passer de ce service jusqu’à ce que vous le relanciez.</p>`,
      action: `Arrêter ${conteneur.nom}`,
      faire: () => V.agir(conteneur, action),
    })
  },
  toutArreter: (id) => {
    const env = V.env(id)
    dialogue({
      titre: `Arrêter ${nomDe(env)} ?`,
      corps: `<p>${env.projet.adresse} ne répondra plus. Les données et les versions sont gardées.</p>`,
      action: 'Arrêter le projet',
      faire: () => env.conteneurs.forEach((item) => V.agir(item, 'arreter')),
    })
  },
  copie: (jours) => {
    ui.sauvegarde = Number(jours)
    dessiner()
  },
  restaurer: (id) => {
    const env = V.env(id)
    const copie =
      copiesDe(env).find((item) => item.jours === ui.sauvegarde) ?? V.dernier(env.sauvegardes)
    const t = ageSauvegarde(copie)
    dialogue({
      titre: 'Restaurer cette sauvegarde ?',
      corps: `<p>${env.projet.nom} reprendra ses données de la sauvegarde : ${momentDe(t)}. Tout ce qui a été enregistré depuis serait perdu : ${duree(t)} de données.</p>`,
      action: 'Restaurer',
      faire: () =>
        lancer(
          env,
          { vers: V.enLigne(env), retour: true },
          `Données reprises de la sauvegarde : ${momentDe(t)}.`,
        ),
    })
  },
  port: (numero, _, element) =>
    V.basculerPort(
      V.env(element.dataset.env)
        .conteneurs.flatMap((item) => item.ports)
        .find((port) => String(port.numero) === numero),
    ),
  chercher,
  raccourcis: () => {
    fermerMenus()
    dialogue({
      titre: 'Raccourcis clavier',
      corps:
        '<dl class="faits touches"><div><dt>Remonter ou avancer dans le temps</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div><div><dt>Aller au changement précédent ou suivant</dt><dd><kbd>Maj</kbd> <kbd>←</kbd> <kbd>→</kbd></dd></div><div><dt>Afficher maintenant</dt><dd><kbd>Échap</kbd></dd></div><div><dt>Chercher un projet ou un serveur</dt><dd><kbd>Ctrl</kbd> <kbd>K</kbd></dd></div></dl>',
    })
  },
  pause: () => {
    document.documentElement.classList.toggle('pause')
    fermerMenus()
    dessiner()
  },
  copier: async (texte, _, element) => {
    const cible = $('span', element)
    try {
      await navigator.clipboard.writeText(texte)
      cible.textContent = 'Copié'
    } catch {
      cible.textContent = 'Copie refusée'
    }
    setTimeout(() => (cible.textContent = texte), 1600)
  },
  voirCause: () => {
    const cible = $('.lignes-log .err')
    cible.tabIndex = -1
    cible.focus()
    cible.scrollIntoView({ block: 'center' })
  },
  reessayer: (_, __, element) => {
    if (element.getAttribute('aria-disabled') === 'true') return
    element.setAttribute('aria-disabled', 'true')
    const message = element.nextElementSibling
    message.textContent = 'Connexion en cours…'
    setTimeout(() => {
      element.removeAttribute('aria-disabled')
      message.textContent = `Pas de réponse à ${heureDe(0)}.`
    }, 1800)
  },
}
let glisse = null
document.addEventListener('click', (event) => {
  if (glisse?.bouge) {
    glisse = null
    event.preventDefault()
    return
  }
  const element = event.target.closest('a, button')
  if (!event.target.closest('.menu-boite')) fermerMenus()
  if (!element || element.closest('.maquette-barre')) return
  if (element.matches('a[href^="https://"]')) event.preventDefault()
  const nom = Object.keys(ACTIONS).find((cle) => cle in element.dataset)
  if (nom === 'menu') fermerMenus(element)
  if (nom) ACTIONS[nom](element.dataset[nom], event, element)
})
const instantSous = (x) => {
  const cadre = $('[data-regle]').getBoundingClientRect()
  return borner(1 - (x - cadre.left) / cadre.width, 0, 1) * ui.echelle
}
const horsVoies = '.etiquette, .groupe-tete, .note button'
document.addEventListener('pointerdown', (event) => {
  glisse = null
  if (
    !event.target.closest('[data-pistes]') ||
    event.button ||
    event.target.closest(`a, ${horsVoies}`)
  )
    return
  glisse = { x: event.clientX, bouge: false, bouton: event.target.closest('button') }
})
function survoler(event) {
  const pistes = event.target.closest?.('[data-pistes]')
  const trait = $('.survol')
  if (!trait) return
  const bulle = $('.bulle')
  const actif =
    pistes && event.pointerType === 'mouse' && !event.buttons && !event.target.closest(horsVoies)
  trait.hidden = bulle.hidden = !actif
  if (!actif) return
  const cadre = $('.couche').getBoundingClientRect()
  const x = borner(event.clientX - cadre.left, 0, cadre.width)
  trait.style.transform = `translateX(${x}px)`
  const info = event.target.closest('[data-info]')?.dataset.info
  bulle.innerHTML = `<b>${majuscule(momentDe(instantSous(event.clientX)))}</b>${info ? `<span>${info}</span>` : ''}`
  const boite = pistes.getBoundingClientRect()
  bulle.style.transform = `translate(${borner(event.clientX - boite.left - bulle.offsetWidth / 2, 0, boite.width - bulle.offsetWidth)}px, ${event.clientY - boite.top + (event.clientY - boite.top < bulle.offsetHeight + 40 ? 26 : -bulle.offsetHeight - 22)}px)`
}
document.addEventListener('pointermove', (event) => {
  survoler(event)
  if (!glisse || !event.buttons) return
  if (!glisse.bouge && Math.abs(event.clientX - glisse.x) < 5) return
  glisse.bouge = true
  deplacer(instantSous(event.clientX))
})
document.addEventListener('pointerup', (event) => {
  if (glisse && !glisse.bouge && !glisse.bouton) deplacer(instantSous(event.clientX))
  const fini = glisse
  setTimeout(() => {
    if (glisse === fini) glisse = null
  })
})
document.addEventListener('pointercancel', () => (glisse = null))
document.addEventListener(
  'input',
  (event) =>
    event.target.matches('[data-curseur]') && deplacer((1 - event.target.value) * ui.echelle),
)
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    if (!$('dialog')) chercher()
    return
  }
  if ($('dialog') || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === 'Escape') {
    const ouvert = $('[data-menu][aria-expanded="true"]')
    if (ouvert) {
      fermerMenus()
      ouvert.focus()
    } else if (ui.t && $('[data-fil]')) ACTIONS.maintenant()
    return
  }
  const surCurseur = event.target.matches?.('[data-curseur]')
  if (
    !$('[data-fil]') ||
    (!surCurseur && event.target.closest?.('input, select, textarea, .console'))
  )
    return
  const lateral = ['ArrowLeft', 'ArrowRight'].includes(event.key)
  if (!surCurseur && !lateral) return
  if (lateral && event.shiftKey) {
    event.preventDefault()
    return ACTIONS.saut(event.key === 'ArrowLeft' ? '1' : '-1')
  }
  const pas = ECHELLES.find(([minutes]) => minutes === ui.echelle)[3]
  const cible = {
    ArrowLeft: ui.t + pas,
    ArrowDown: ui.t + pas,
    ArrowRight: ui.t - pas,
    ArrowUp: ui.t - pas,
    PageDown: ui.t + pas * 10,
    PageUp: ui.t - pas * 10,
    Home: ui.echelle,
    End: 0,
  }[event.key]
  if (cible === undefined) return
  event.preventDefault()
  deplacer(borner(cible, 0, ui.echelle))
})

function mesurer() {
  $$('[data-debit]').forEach(
    (element) => (element.textContent = V.debit(echangeActuel(V.env(element.dataset.debit)))),
  )
  $$('[data-cpu]').forEach(
    (element) =>
      (element.textContent = `${Math.round(V.dernier(V.serveur(element.dataset.cpu).cpuHist))} %`),
  )
  const conteneurs = new Map(
    V.envs()
      .flatMap((env) => env.conteneurs)
      .map((item) => [item.id, item]),
  )
  $$('[data-mesure]').forEach(
    (element) => (element.textContent = mesureService(conteneurs.get(element.dataset.mesure))),
  )
  if (!ui.t && $('[data-valeur="echange"]'))
    poserTexte($('[data-valeur="echange"]'), texteEchange(ui.envs[0]))
  if (enPause()) return
  $$('[data-vie][data-etat="ok"]').forEach((element) => {
    const env = V.env(element.dataset.vie)
    element.style.setProperty(
      '--souffle',
      (0.66 + borner(echangeActuel(env) / plafond(env), 0, 1) * 0.34).toFixed(2),
    )
  })
  $$('[data-vif]').forEach((element) => {
    const env = V.env(element.dataset.vif)
    if (!perdu(env))
      element.style.transform = `translateY(${Math.round((1 - borner(echangeActuel(env) / plafond(env), 0, 1)) * 100)}%)`
  })
  const console = $('[data-logs]')
  if (!console) return
  const env = V.env(console.dataset.logs)
  const actifs = env.conteneurs.filter(
    (item) => item.etat === 'ok' && (!ui.service || item.nom === ui.service),
  )
  if (!actifs.length) return
  const enBas = console.scrollHeight - console.scrollTop - console.clientHeight < 40
  const item = actifs[Math.floor(Math.random() * actifs.length)]
  console.insertAdjacentHTML(
    'beforeend',
    ligneLog({
      t: 0,
      nom: item.nom,
      texte: `GET / 200 en ${Math.round(8 + Math.random() * 30)} ms`,
      ton: 'entre',
    }),
  )
  if (enBas) console.scrollTop = console.scrollHeight
}
function completerReparation(env) {
  for (const item of env.conteneurs)
    if (item.etat === 'ok' && item.detail === 'Ne répond plus')
      Object.assign(item, {
        detail: 'En marche',
        cpu: 3,
        net: 230,
        netHist: item.netHist.map(() => 210),
      })
}
function rendre(type, detail) {
  if (type === 'mesure') return mesurer()
  if (type === 'situation') {
    ui.plis.clear()
    dessiner('situation')
    return synchroniserRetour()
  }
  if (type === 'route') {
    $$('dialog').forEach((item) => item.close())
    return dessiner('route')
  }
  if (type === 'deploiement') {
    if (pageDuDeploiement()) return ui.envs[0] === detail && suivreDeploiement(detail)
    const element = $(`[data-voie="${detail.id}"]`)
    if (!element) return
    const plein = $('[data-progres]', element)
    if (!plein) return dessiner()
    plein.style.transform = `scaleX(${progres(detail.deploiement)})`
    $('[data-etape]', element).textContent = detailEtape(detail.deploiement).replace('service ', '')
    return
  }
  if (type === 'changement') {
    completerReparation(detail)
    if (pageDuDeploiement()) return ui.envs[0] === detail && suivreDeploiement(detail)
  }
  dessiner()
}

const boutonRetour = document.createElement('button')
boutonRetour.type = 'button'
boutonRetour.textContent = 'Archives répond de nouveau'
const annonce = document.createElement('p')
annonce.className = 'sr'
annonce.setAttribute('role', 'status')
document.body.append(annonce)
function synchroniserRetour() {
  const archives = V.serveur('archives')
  boutonRetour.hidden = !archives
  boutonRetour.setAttribute('aria-pressed', archives?.etat === 'ok')
}
boutonRetour.addEventListener('click', () => {
  const archives = V.serveur('archives')
  const revient = archives.etat === 'inconnu'
  if (revient)
    Object.assign(archives, {
      absence: { debut: age(archives, 'depuis'), fin: 0 },
      etat: 'ok',
      depuis: null,
      cpu: 14,
      mem: 38,
      cpuHist: archives.cpuHist.map((_, rang) => 11 + bruit(rang) * 8),
    })
  else
    Object.assign(archives, {
      depuis: age(archives.absence, 'debut'),
      absence: null,
      etat: 'inconnu',
      cpu: 0,
      mem: 0,
    })
  for (const item of V.envsDe(archives).flatMap((env) => env.conteneurs))
    Object.assign(
      item,
      revient
        ? {
            etat: 'ok',
            detail: 'En marche',
            cpu: 3,
            net: 40,
            netHist: item.netHist.map((_, rang) => 30 + bruit(rang) * 20),
          }
        : { etat: 'inconnu', detail: 'Sans nouvelles', cpu: 0, net: 0 },
    )
  annonce.textContent = revient
    ? 'Archives répond de nouveau.'
    : 'Archives ne donne plus de nouvelles.'
  synchroniserRetour()
  dessiner()
})

demarrerMaquette({
  titre: 'Le fil',
  vues: {
    '': 'Accueil',
    'projet/api-meteo/production': 'Projet, API météo',
    'projet/boutique/production': 'Projet, Boutique',
    'projet/intranet/production': 'Projet, Intranet',
    'projet/boutique/production/deploiement': 'Déploiement',
    serveurs: 'Serveurs',
    'serveur/archives': 'Serveur injoignable (4 serveurs)',
    ports: 'Ports',
  },
  rendre,
})
const interrupteur = document.createElement('button')
interrupteur.type = 'button'
interrupteur.textContent = 'Simuler un échec'
interrupteur.setAttribute('aria-pressed', ui.echec)
interrupteur.addEventListener('click', () => {
  ui.echec = !ui.echec
  interrupteur.setAttribute('aria-pressed', ui.echec)
})
$('.maquette-barre').append(interrupteur, boutonRetour)

let attenteTaille
addEventListener('resize', () => {
  clearTimeout(attenteTaille)
  attenteTaille = setTimeout(() => {
    peindreFil()
    placerCurseur()
  }, 120)
})
setInterval(() => {
  if (document.hidden) return
  $$('[data-chrono]').forEach((element) => {
    const panne = panneOuverte(V.env(element.dataset.chrono))
    if (panne) element.textContent = chrono(age(panne, 'debut'))
  })
  if (pageDuDeploiement() && ui.envs[0]?.deploiement?.statut === 'en-cours')
    suivreDeploiement(ui.envs[0])
}, 1000)
setInterval(() => {
  if (!document.hidden && !glisse) {
    peindreFil()
    placerCurseur()
  }
}, 30000)
