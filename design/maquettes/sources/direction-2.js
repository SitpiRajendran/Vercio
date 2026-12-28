Object.assign(ICONES_LUCIDE, {
  check: '<path d="M20 6 9 17l-5-5"/>',
  minus: '<path d="M5 12h14"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
})
const app = document.getElementById('app')
const un = (selecteur, dans = document) => dans.querySelector(selecteur)
const tous = (selecteur, dans = document) => [...dans.querySelectorAll(selecteur)]
const simple = (texte) =>
  texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .toLowerCase()
const heureCourte = (minutes = 0) =>
  new Date(Date.now() - minutes * 60000).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  })
const depuis = (minutes) => {
  if (minutes < 1) return 'quelques secondes'
  if (minutes < 60) return `${Math.round(minutes)}&nbsp;min`
  if (minutes < 1440) return `${Math.round(minutes / 60)}&nbsp;h`
  const jours = Math.round(minutes / 1440)
  return `${jours}&nbsp;${jours > 1 ? 'jours' : 'jour'}`
}
const enumerer = (noms) =>
  noms.length < 2 ? noms.join('') : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`
const somme = (liste) => liste.reduce((total, valeur) => total + valeur, 0)

const NOM_FAUTIF = '<span class="insecable">«&nbsp;cache-redis&nbsp;»</span>'
let simulerEchec = false
let serveurRevient = true
let filtre = ''
let serviceChoisi = ''
let sauvegardeChoisie = 13
let journalBrut = false
let victoire = null
let fautSuite = 0
const ecartes = new Set()
const cassees = new Set()
const tests = new Map()
const portsPrets = new Map()
const depliages = new Map()
const pannes = new Map()
const chaines = new Map()
const journaux = new Map()

const plusieursServeurs = () => V.etat.serveurs.length > 1
const nomEnv = (env) =>
  env.nom === 'Production' ? env.projet.nom : `${env.projet.nom}, ${env.nom.toLowerCase()}`
const adresseDe = (env) =>
  env.nom === 'Production' ? env.projet.adresse : `preprod.${env.projet.adresse}`
const cheminProjet = (env, onglet = '') => `projet/${env.id}${onglet ? `/${onglet}` : ''}`
const enCours = (env) => ['en-cours', 'retour'].includes(env.deploiement?.statut)
const aVenir = (env) =>
  V.etatEnv(env) !== 'inconnu' && V.enLigne(env)?.version !== env.suivante.version
    ? env.suivante
    : null
const dureePrevue = (env) =>
  Math.max(
    10,
    Math.round(somme(env.deploiements.map((item) => item.duree)) / env.deploiements.length / 5) * 5,
  )
const versionSure = (env) =>
  env.deploiements.find(
    (item) => item.etat === 'remplacee' && item.version !== V.enLigne(env).version,
  )
const enPanne = (env) => env.conteneurs.find((item) => item.etat === 'err')
const incidentDe = (env) => env.incidents.find((item) => !item.fin)
const estBase = (item) => /postgres|mariadb/.test(item.image)
const portsModifies = (env) =>
  env.conteneurs
    .flatMap((item) => item.ports.map((port) => ({ port, item })))
    .filter(({ port }) => portsPrets.has(port))

const ROLES = [
  [/postgres|mariadb/, 'Base de données'],
  [/redis|memcached/, 'Mémoire rapide'],
  [/rabbitmq/, 'File de messages'],
  [/meilisearch/, 'Moteur de recherche'],
  [/prometheus/, 'Mesures'],
  [/\/(web|blog|newsletter|app|umami)/, 'Site'],
  [/passerelle/, 'Porte d’entrée'],
  [/api$/, 'Données pour le site'],
  [/worker|taches/, 'Tâches de fond'],
  [/courriel/, 'Envoi d’e-mails'],
  [/annuaire/, 'Comptes'],
  [/documents/, 'Fichiers'],
]
const roleDe = (item) => ROLES.find(([motif]) => motif.test(item.image))?.[1] ?? 'Service'

const echange = (conteneurs, index = 29) =>
  somme(conteneurs.map((item) => (['ok', 'cours'].includes(item.etat) ? item.netHist[index] : 0)))
const plafonner = (valeur) => Math.min(1, Math.max(0, valeur))
const enPourcent = (part) => ({ p: plafonner(part), valeur: `${Math.round(part * 100)}&nbsp;%` })
const DEBIT_MAX = 10000
const enDebit = (conteneurs) => {
  const maintenant = echange(conteneurs)
  const [nombre, unite] = V.debit(maintenant).split(' ')
  return {
    p: plafonner(Math.log10(1 + maintenant) / Math.log10(1 + DEBIT_MAX)),
    valeur: `${nombre}<small>${unite}</small>`,
    ligne: `${nombre}&nbsp;${unite}`,
  }
}
function mesurer(cle) {
  const [genre, id, mesure] = cle.split(':')
  if (genre === 'serveur') {
    const item = V.serveur(id)
    if (!item || item.etat === 'inconnu') return null
    if (mesure === 'cpu') return enPourcent(V.dernier(item.cpuHist) / 100)
    if (mesure === 'mem') return enPourcent(item.mem / 100)
    if (mesure === 'disque') return enPourcent((item.disque - item.libre) / item.disque)
    return enDebit(V.envsDe(item).flatMap((env) => env.conteneurs))
  }
  if (genre === 'conteneur') {
    const item = V.envs()
      .flatMap((env) => env.conteneurs)
      .find((candidat) => candidat.id === id)
    if (!item || item.etat === 'inconnu') return null
    return enDebit([item])
  }
  const env = V.env(id)
  if (!env || V.etatEnv(env) === 'inconnu') return null
  if (mesure === 'cpu')
    return enPourcent(
      somme(env.conteneurs.map((item) => V.dernier(item.cpuHist))) / 100 / env.serveur.coeurs,
    )
  if (mesure === 'mem') {
    const mega = somme(env.conteneurs.map((item) => item.mem))
    return {
      p: plafonner(mega / (env.serveur.memoire * 1024)),
      valeur:
        mega < 1000
          ? `${mega}<small>Mo</small>`
          : `${(mega / 1024).toFixed(1).replace('.', ',')}<small>Go</small>`,
    }
  }
  return enDebit(env.conteneurs)
}
const placer = (cle) => {
  const mesure = mesurer(cle)
  return mesure
    ? `data-mesure="${cle}" data-cote="${mesure.p > 0.46 ? 'gauche' : 'droite'}" style="--p:${mesure.p.toFixed(3)}"`
    : ''
}
const rail = ({ cle, nom, detail = '', retrait = 0, lien }) => {
  const mesure = mesurer(cle)
  const balise = lien ? 'a' : 'div'
  const attributs = `${lien ? `href="#/${lien}"` : ''} style="--retrait:${retrait}%"`
  if (!mesure)
    return `<${balise} class="rail vide" ${attributs}><span class="nom">${nom}<small>${detail || 'Pas de mesure'}</small></span></${balise}>`
  return `<${balise} class="rail" ${attributs}><span class="course" ${placer(cle)}><span class="nom">${nom}${detail ? `<small>${detail}</small>` : ''}</span><span class="bille" data-valeur="${cle}">${mesure.valeur}</span></span></${balise}>`
}
const mini = (cle) => {
  const mesure = mesurer(cle)
  if (!mesure)
    return `<span class="debit"><span class="mini eteint"></span><span>inconnu</span></span>`
  return `<span class="debit"><span class="mini"><span class="course" ${placer(cle)}><span class="bille"></span></span></span><span data-valeur="${cle}" data-ligne>${mesure.ligne ?? mesure.valeur}</span></span>`
}
function vivre() {
  for (const element of tous('[data-mesure]')) {
    const mesure = mesurer(element.dataset.mesure)
    if (!mesure) continue
    element.style.setProperty('--p', mesure.p.toFixed(3))
    if (mesure.p > 0.52) element.dataset.cote = 'gauche'
    if (mesure.p < 0.4) element.dataset.cote = 'droite'
  }
  for (const element of tous('[data-valeur]')) {
    const mesure = mesurer(element.dataset.valeur)
    if (mesure)
      element.innerHTML =
        'ligne' in element.dataset ? (mesure.ligne ?? mesure.valeur) : mesure.valeur
  }
}
const RETRAITS = [16, 0, 26, 8]
const railsServeur = (item, lien) => {
  const inconnu = item.etat === 'inconnu'
  const details = inconnu
    ? ['', '', '', '']
    : [
        `${item.coeurs} cœurs`,
        `${item.memoire} Go en tout`,
        `${item.libre} Go libres`,
        'jusqu’à 10 Mo/s',
      ]
  return ['cpu:Processeur', 'mem:Mémoire', 'disque:Disque', 'debit:Échanges']
    .map((entree, index) => {
      const [mesure, nom] = entree.split(':')
      return rail({
        cle: `serveur:${item.id}:${mesure}`,
        nom,
        detail: details[index],
        retrait: RETRAITS[index],
        lien,
      })
    })
    .join('')
}
function glissieresAccueil() {
  const serveurs = V.etat.serveurs
  if (serveurs.length === 1)
    return {
      cle: `mesures:${serveurs[0].id}:${V.etat.situation}:${serveurs[0].libre}`,
      html: `<div class="glissieres" role="group" aria-label="Mesures de ${serveurs[0].nom}">${railsServeur(serveurs[0], `serveur/${serveurs[0].id}`)}</div>`,
    }
  const beaucoup = serveurs.length > 5
  const visibles =
    beaucoup && innerWidth < 860
      ? [...serveurs]
          .sort((a, b) => (a.etat === 'inconnu' ? -1 : 0) - (b.etat === 'inconnu' ? -1 : 0))
          .slice(0, 4)
      : serveurs
  const grand = Math.max(...serveurs.map((item) => item.coeurs))
  const lignes = visibles.map((item) =>
    rail({
      cle: `serveur:${item.id}:cpu`,
      nom: item.nom,
      detail: beaucoup
        ? item.etat === 'inconnu'
          ? 'Sans nouvelles'
          : ''
        : item.etat === 'inconnu'
          ? `Sans nouvelles depuis ${depuis(item.depuis)}`
          : `${item.coeurs} cœurs`,
      retrait: Math.round((1 - Math.sqrt(item.coeurs / grand)) * (beaucoup ? 58 : 62)),
      lien: `serveur/${item.id}`,
    }),
  )
  return {
    cle: `serveurs:${serveurs.map((item) => item.id + item.etat).join()}`,
    html: `<div class="glissieres" ${beaucoup ? 'data-nombre="beaucoup"' : ''} role="group" aria-label="Charge des serveurs">${lignes.join('')}<p class="legende">Processeur occupé, par serveur</p></div>`,
  }
}

const pastille = (etat, texte) => `<span class="pastille">${statut(etat, texte)}</span>`
const VIFS = /^(deployer|revenir|demarrer):/
const btn = (texte, geste, classe = '', reste = '') =>
  `<button type="button" class="btn ${classe}${VIFS.test(geste) && !classe ? ' vif' : ''}" data-geste="${geste}" data-f="${geste}" ${reste}>${texte}</button>`
const lienBtn = (texte, chemin, classe = '') =>
  `<a class="btn ${classe}" href="#/${chemin}" data-f="${chemin}">${texte}</a>`
const siteBtn = (texte, env, classe = '') =>
  `<a class="btn ${classe}" href="https://${adresseDe(env)}" data-site data-f="site-${env.id}">${texte}${icone('arrow-up-right')}</a>`
const phrase = (texte, taille = '') =>
  `<h1 class="phrase" data-taille="${taille}" tabindex="-1">${texte}</h1>`
const tailleDe = (texte) => (texte.length < 14 ? 'xl' : texte.length < 29 ? 'l' : 'm')
const dire = ({ fil = '', texte, taille = '', cause = '', action = '', autre = '', effet = '' }) =>
  `${fil ? `<div class="fil">${fil}</div>` : ''}${phrase(texte, taille)}${cause ? `<p class="cause">${cause}</p>` : ''}${action || autre ? `<div class="agir"><div class="gestes-bloc">${action}${autre}</div></div>` : ''}${effet ? `<p class="consequence">${effet}</p>` : ''}`

const ETATS_JAUGE = { attente: 'à venir', cours: 'en cours', fini: 'fini', rate: 'arrêté ici' }
function etapeJauge(essai, index) {
  if (!essai) return { etat: 'attente', p: 0 }
  if (['retour', 'refuse'].includes(essai.statut))
    return index < 2
      ? { etat: 'fini', p: 1 }
      : index === 2
        ? { etat: 'rate', p: 0.6 }
        : { etat: 'attente', p: 0 }
  if (essai.statut === 'reussi' || index < essai.etape) return { etat: 'fini', p: 1 }
  if (index === essai.etape)
    return { etat: 'cours', p: index === 3 ? 0.6 : Math.min(0.94, essai.avance) }
  return { etat: 'attente', p: 0 }
}
function suiviEtape(essai, index, etat) {
  if (!essai || etat === 'attente') return 'à venir'
  if (index === 1 && etat === 'cours')
    return `service ${Math.min(Object.values(essai.services).filter((valeur) => valeur !== 'attente').length || 1, Object.keys(essai.services).length)} sur ${Object.keys(essai.services).length}`
  if (index === 2 && etat === 'cours')
    return `${Object.values(essai.services).filter((valeur) => valeur === 'ok').length} sur ${Object.keys(essai.services).length} répondent`
  if (index === 1 && etat === 'fini' && essai.retour) return 'déjà sur le serveur'
  return ETATS_JAUGE[etat]
}
function jauge(env, essai = env.deploiement) {
  const etapes = V.ETAPES.map((nom, index) => {
    const { etat, p } = etapeJauge(essai, index)
    return `<li data-etat="${etat}"><span class="tube"><span class="course" style="--p:${p}"><span class="plein"></span><span class="bille">${icone('check')}${marque('err')}</span></span></span><span class="etape">${nom}</span><span class="suivi">${suiviEtape(essai, index, etat)}</span></li>`
  }).join('')
  return {
    cle: `jauge:${env.id}:${essai?.debut ?? 'vide'}`,
    html: `<ol class="jauge" data-jauge="${env.id}" aria-label="Étapes du déploiement">${etapes}</ol>`,
  }
}
function avancer() {
  for (const liste of tous('[data-jauge]')) {
    const essai = V.env(liste.dataset.jauge)?.deploiement
    if (!essai) continue
    tous('li', liste).forEach((element, index) => {
      const { etat, p } = etapeJauge(essai, index)
      element.dataset.etat = etat
      un('.course', element).style.setProperty('--p', p)
      const suivi = suiviEtape(essai, index, etat)
      if (un('.suivi', element).textContent !== suivi) un('.suivi', element).textContent = suivi
    })
  }
}

const phaseDe = (essai) =>
  essai.statut === 'en-cours' ? (essai.etape < 2 ? 'arrive' : 'demarre') : essai.statut
const phraseDe = (essai) => {
  const version = essai.vers.version
  return {
    arrive: `${version} ${essai.retour ? 'revient' : 'arrive'}.`,
    demarre: `${version} démarre.`,
    retour: `${version} n’a pas démarré.`,
    refuse: `${version} n’a pas démarré. ${essai.avant.version} est toujours en ligne.`,
    reussi: `${version} est en ligne.`,
  }[phaseDe(essai)]
}
const manque = (cause) => cause?.match(/«\s*(.+?)\s*»/)?.[1]

function reponseEnCours(env) {
  const essai = env.deploiement
  const repare = pannes.has(env.id)
  return {
    cle: `cours:${env.id}:${essai.debut}`,
    ton: repare ? 'encre' : 'lagon',
    texte: `${nomEnv(env)} ${essai.retour ? 'revient' : 'passe'} en ${essai.vers.version}.`,
    cause: repare
      ? 'Vercio démarre la version, vérifie qu’elle répond, puis la met en ligne.'
      : `Si ${essai.vers.version} ne démarre pas, Vercio remet ${essai.avant.version}.`,
    autre: lienBtn('Suivre en détail', `deploiement/${env.id}`, 'second'),
    jauge: jauge(env),
  }
}
function reponseAttention(item) {
  const { env, serveur: machine } = item
  if (item.genre === 'panne') {
    const sure = versionSure(env)
    return {
      cle: `panne:${env.id}`,
      ton: 'encre',
      pastille: pastille('err', `En erreur depuis ${depuis(item.minutes)}`),
      texte: `${nomEnv(env)} ne répond plus.`,
      cause: `Son service ${item.conteneur.nom} est tombé peu après la mise en ligne de ${V.enLigne(env).version}. Il cherche ${NOM_FAUTIF}, qui n’existe pas.`,
      action: btn(`Revenir à ${sure.version}`, `revenir:${env.id}`, '', 'data-origine'),
      autre: lienBtn('Comprendre la panne', cheminProjet(env), 'second'),
      effet: `Environ ${dureePrevue(env)}&nbsp;s, d’après les derniers déploiements. Vos données ne changent pas.`,
      commande: [`Revenir à ${sure.version}`, `${nomEnv(env)}, action conseillée`],
    }
  }
  if (item.genre === 'serveur') {
    const touches = V.envsDe(machine).map(nomEnv)
    const test = tests.get(machine.id)
    return {
      cle: `serveur:${machine.id}:${test?.etat ?? ''}:${test?.heure ?? ''}`,
      ton: 'encre',
      pastille: pastille('inconnu', `Sans nouvelles depuis ${depuis(machine.depuis)}`),
      texte: `${machine.nom} ne donne plus de nouvelles.`,
      cause: `${enumerer(touches)} ${touches.length > 1 ? 'y tournent' : 'y tourne'} peut-être encore. Vercio ne peut pas le savoir tant que ce serveur ne répond pas.`,
      action: btn(
        test?.etat === 'cours'
          ? 'Test en cours…'
          : test
            ? 'Tester à nouveau'
            : 'Tester la connexion',
        `tester:${machine.id}`,
        '',
        `data-origine ${test?.etat === 'cours' ? 'aria-disabled="true"' : ''}`,
      ),
      autre: lienBtn('Voir quoi vérifier', `serveur/${machine.id}`, 'second'),
      effet:
        test?.etat === 'echec'
          ? `Toujours pas de réponse au test de ${test.heure}.`
          : 'Quelques secondes. Le test ne change rien sur le serveur.',
      commande: [`Tester la connexion à ${machine.nom}`, 'Action conseillée'],
    }
  }
  if (item.genre === 'refusee') {
    const refusee = env.deploiements[0]
    const garde = V.enLigne(env).version
    const suite = env.suivante.version === refusee.version ? null : env.suivante
    const absent = manque(refusee.cause)
    return {
      cle: `refusee:${env.id}:${refusee.version}`,
      ton: 'lagon',
      pastille: pastille(
        'att',
        suite ? `${suite.version} est prête` : `${refusee.version} est à corriger`,
      ),
      texte: `${nomEnv(env)} est resté en ${garde}.`,
      cause: `Échec du démarrage de ${refusee.version} ${V.ilYA(refusee.minutes)} : il lui manque le module «&nbsp;${absent}&nbsp;». Vercio a gardé ${garde}.`,
      court: `Échec du démarrage de ${refusee.version} ${V.ilYA(refusee.minutes)} : le module «&nbsp;${absent}&nbsp;» manque.`,
      action: suite
        ? btn(`Déployer ${suite.version}`, `deployer:${env.id}`, '', 'data-origine')
        : btn(`${icone('copy')}Copier l’erreur`, `copier:${env.id}`),
      autre: btn(
        `Ignorer ${refusee.version}`,
        `ecarter:refusee:${env.id}:${refusee.version}`,
        'second',
      ),
      effet: suite
        ? `«&nbsp;${suite.message}&nbsp;», par ${suite.auteur}. Environ ${dureePrevue(env)}&nbsp;s.`
        : `À transmettre à ${refusee.auteur}, qui a écrit cette version. Un nouveau commit relancera le déploiement.`,
      commande: suite ? [`Déployer ${suite.version}`, `${nomEnv(env)}, action conseillée`] : null,
    }
  }
  const nettoyage = tests.get(`disque:${machine.id}`)
  return {
    cle: `disque:${machine.id}:${nettoyage ?? ''}`,
    ton: 'lagon',
    pastille: pastille('att', 'À surveiller'),
    texte: `Le disque de ${machine.nom} est presque plein.`,
    cause: `Il reste ${machine.libre}&nbsp;Go sur ${machine.disque}. D’anciennes images, que plus aucun projet n’utilise, en occupent 23.`,
    court: `Il reste ${machine.libre}&nbsp;Go sur ${machine.disque}. D’anciennes images en occupent 23.`,
    action: btn(
      nettoyage ? 'Suppression en cours…' : 'Supprimer ces images…',
      `nettoyer:${machine.id}`,
      '',
      nettoyage ? 'aria-disabled="true"' : '',
    ),
    autre: lienBtn('Voir le serveur', `serveur/${machine.id}`, 'second'),
    effet: nettoyage
      ? 'Suppression en cours.'
      : 'Libère 23&nbsp;Go, sans toucher à vos projets ni à vos données.',
    commande: [`Supprimer les images inutilisées de ${machine.nom}`, 'Action conseillée'],
  }
}
const cleAttention = (item) =>
  item.genre === 'refusee'
    ? `refusee:${item.env.id}:${item.env.deploiements[0].version}`
    : item.genre
const RANG = { panne: 0, serveur: 1, refusee: 2, disque: 3 }
const aDecider = () =>
  V.attention()
    .filter((item) => !ecartes.has(cleAttention(item)))
    .sort((a, b) => RANG[a.genre] - RANG[b.genre])

function reponseCalme() {
  const envs = V.envs()
  const vivants = envs.filter((env) => V.etatEnv(env) === 'ok')
  const arretes = envs.filter((env) => V.etatEnv(env) === 'stop')
  const recent = [...vivants].sort((a, b) => V.enLigne(a).minutes - V.enLigne(b).minutes)[0]
  const pret = vivants.filter((env) => env.nom === 'Production' && aVenir(env))[0]
  const ou = plusieursServeurs()
    ? `sur ${V.etat.serveurs.length} serveurs`
    : `sur ${V.etat.serveurs[0].nom}`
  const projets = new Set(vivants.map((env) => env.projet)).size
  return {
    cle: `calme:${vivants.length}:${pret?.id}:${recent?.id}`,
    ton: 'lagon',
    texte: 'Tout tourne.',
    cause: `${projets > 1 ? `Vos ${projets} projets répondent` : `${vivants[0]?.projet.nom ?? 'Aucun projet'} répond`} ${ou}. Rien ne vous attend.${arretes.length ? ` ${enumerer(arretes.map(nomEnv))} : arrêté à votre demande.` : ''}`,
    action: pret
      ? btn(`Déployer ${pret.projet.nom} ${pret.suivante.version}`, `deployer:${pret.id}`)
      : '',
    effet: pret
      ? `«&nbsp;${pret.suivante.message}&nbsp;», par ${pret.suivante.auteur}. Prête, quand vous voulez.`
      : '',
    commande: pret
      ? [
          `Déployer ${pret.projet.nom} ${pret.suivante.version}`,
          `«\u00a0${pret.suivante.message}\u00a0»`,
        ]
      : null,
  }
}
function reponse() {
  const decisions = aDecider()
  const panne = decisions.find((item) => item.genre === 'panne')
  if (victoire && !panne) return { ...victoire, file: decisions }
  if (panne && !enCours(panne.env))
    return { ...reponseAttention(panne), file: decisions.filter((item) => item !== panne) }
  const actif = panne?.env ?? V.envs().find(enCours)
  if (actif)
    return { ...reponseEnCours(actif), file: decisions.filter((item) => item.env !== actif) }
  if (decisions.length) return { ...reponseAttention(decisions[0]), file: decisions.slice(1) }
  return { ...reponseCalme(), file: [] }
}

function ligneEnv(env, serre) {
  const etat = V.etatEnv(env)
  const version = V.enLigne(env)
  const libelle =
    etat === 'ok'
      ? `En ligne depuis ${depuis(version.minutes)}`
      : {
          cours: 'Démarrage en cours',
          err: 'Ne répond plus',
          att: 'Une version a été refusée',
          stop: 'Arrêté par vous',
          inconnu: `Sans nouvelles depuis ${env.serveur.depuis ? depuis(env.serveur.depuis) : 'peu'}`,
        }[etat]
  const complement = env.nom === 'Production' ? '' : ` <small>${env.nom}</small>`
  const gestes = ['ok', 'att'].includes(etat)
    ? `<span class="gestes-ligne" aria-hidden="true"><a class="btn petit doux" tabindex="-1" href="#/${cheminProjet(env, 'journal')}">Journal</a>${aVenir(env) && !serre ? `<button type="button" tabindex="-1" class="btn petit doux" data-geste="deployer:${env.id}">Déployer ${env.suivante.version}</button>` : ''}</span>`
    : ''
  return `<li class="ligne">${marque(etat)}<a class="nom-projet" href="#/${cheminProjet(env)}" data-f="ligne-${env.id}">${env.projet.nom}${complement}<span class="sr">, ${libelle}</span></a>${serre ? '' : `<a class="adresse" href="https://${adresseDe(env)}" data-site data-f="adresse-${env.id}">${adresseDe(env)}${icone('arrow-up-right')}</a>`}<span class="mono">${version.version}</span>${serre ? '' : `<span class="petit-texte depuis" aria-hidden="true">${libelle}</span>`}${mini(`env:${env.id}:liste`)}${gestes}</li>`
}
const depliable = (cle, classe, resume, contenu, ouvert) =>
  `<details class="${classe}" data-depli="${cle}" ${(depliages.get(cle) ?? ouvert) ? 'open' : ''}><summary data-f="depli-${cle}">${resume}</summary>${contenu}</details>`
const chevron = () => icone('chevron-right').replace('class="icone"', 'class="icone chevron"')
function listeProjets(caches = []) {
  const mots = simple(filtre).split(/\s+/).filter(Boolean)
  const retenus = V.envs().filter((env) =>
    mots.length
      ? mots.every((mot) =>
          simple(`${nomEnv(env)} ${env.nom} ${env.serveur.nom} ${adresseDe(env)}`).includes(mot),
        )
      : !caches.includes(env),
  )
  if (!retenus.length)
    return `<p class="vide-liste">${filtre ? `Aucun projet ne correspond à «&nbsp;${filtre.replace(/</g, '&lt;')}&nbsp;».` : 'Aucun autre projet.'}</p>`
  const entete =
    '<div class="liste-entete" aria-hidden="true"><span></span><span>Projet</span><span>Adresse</span><span>Version</span><span>État</span><span>Échanges, de 0 à 10&nbsp;Mo/s</span></div>'
  if (!plusieursServeurs())
    return `${entete}<ul>${retenus.map((env) => ligneEnv(env)).join('')}</ul>`
  const serre = V.etat.serveurs.length > 4
  const groupes = V.etat.serveurs
    .map((machine) => ({ machine, envs: retenus.filter((env) => env.serveur === machine) }))
    .filter(({ envs }) => envs.length)
    .sort((a, b) => (a.machine.etat === 'inconnu') - (b.machine.etat === 'inconnu'))
  return `${serre ? '' : entete}<div class="groupes ${serre ? 'serre' : ''}">${groupes
    .map(({ machine, envs }) =>
      depliable(
        `groupe-${machine.id}`,
        'groupe',
        `${chevron()}<h3>${machine.nom}</h3><span class="petit-texte">${machine.etat === 'inconnu' ? 'Sans nouvelles' : machine.lieu === machine.nom ? '' : machine.lieu}</span><span class="petit-texte">${V.pluriel(envs.length, 'projet')}</span>`,
        `<ul>${envs.map((env) => ligneEnv(env, serre)).join('')}</ul>`,
        true,
      ),
    )
    .join('')}</div>`
}
function blocDecision(item) {
  const detail = reponseAttention(item)
  const [etat, chemin] = item.serveur
    ? [item.genre === 'serveur' ? 'inconnu' : 'att', `serveur/${item.serveur.id}`]
    : [item.genre === 'panne' ? 'err' : 'att', cheminProjet(item.env)]
  return `<li class="decision serree"><div><h3>${marque(etat)}<a href="#/${chemin}">${detail.texte}</a></h3><p>${detail.court ?? detail.cause}</p></div><p class="effet">${detail.effet}</p><div class="choix">${detail.autre.replace('second', 'doux')}${detail.action.replace('class="btn ', 'class="btn doux-fort ').replace('data-origine', '')}</div></li>`
}

function pageAccueil() {
  const { file, ...actuelle } = reponse()
  const concernes = new Set(file.map((item) => item.env).filter(Boolean))
  const cible = [...V.envs()].filter((env) => ['err', 'inconnu', 'att'].includes(V.etatEnv(env)))
  const caches = cible.filter(
    (env) => !ecartes.has(`refusee:${env.id}:${env.deploiements[0].version}`) || concernes.has(env),
  )
  const total = V.etat.projets.length
  const montrerInconnus = cible.filter((env) => V.etatEnv(env) === 'inconnu')
  const calme = !cible.length && !file.length
  return {
    forme: 'accueil',
    ton: actuelle.ton,
    dire: {
      cle: actuelle.cle,
      html: dire({ ...actuelle, fil: actuelle.pastille, taille: tailleDe(actuelle.texte) }),
    },
    flanc: glissieresAccueil(),
    jauge: actuelle.jauge,
    suite: [
      [
        'file',
        file.length
          ? `<div class="tete-section"><h2>${actuelle.ton === 'encre' ? 'Ensuite' : 'À traiter'}</h2></div><ul class="file">${file.map(blocDecision).join('')}</ul>`
          : '',
      ],
      [
        'tete-liste',
        `<div class="tete-section" ><h2 tabindex="-1">${calme ? 'Vos projets' : 'Le reste va bien'}</h2>${total > 5 ? `<label class="champ">${icone('search')}<span class="sr">Filtrer les projets</span><input type="search" data-filtre data-f="filtre" placeholder="${total > 12 ? `Chercher parmi ${total} projets` : 'Chercher un projet'}" value="${filtre}" autocomplete="off"></label>` : ''}</div>`,
      ],
      ['liste', listeProjets(caches)],
      [
        'inconnus',
        montrerInconnus.length && !filtre
          ? `<div class="tete-section"><h2>Sans nouvelles</h2></div><ul>${montrerInconnus.map((env) => ligneEnv(env)).join('')}</ul>`
          : '',
      ],
    ],
  }
}

const ONGLETS = {
  '': 'Situation',
  versions: 'Versions',
  journal: 'Journal',
  donnees: 'Données',
  reglages: 'Réglages',
}
const onglets = (env, actif) =>
  `<nav class="onglets" aria-label="${env.projet.nom}">${Object.entries(ONGLETS)
    .map(
      ([cle, nom]) =>
        `<a href="#/${cheminProjet(env, cle)}" data-f="onglet-${cle}" ${cle === actif ? 'aria-current="page"' : ''}>${nom}</a>`,
    )
    .join('')}</nav>`
const filProjet = (env, onglet, fin = '') =>
  `<a class="puce" href="#/">${icone('arrow-left')}Accueil</a>${env.projet.envs.length > 1 ? env.projet.envs.map((autre) => `<a class="puce" href="#/${cheminProjet(autre, onglet)}" ${autre === env ? 'aria-current="page"' : ''}>${autre.nom}</a>`).join('') : ''}${plusieursServeurs() ? `<a class="puce" href="#/serveur/${env.serveur.id}">${icone('server')}${env.serveur.nom}</a>` : ''}${fin}`

function chaineCauses(env) {
  const version = V.enLigne(env)
  const incident = incidentDe(env)
  const service = enPanne(env)
  const maillons = [
    [icone('rocket'), `${version.version} en ligne`, V.ilYA(version.minutes)],
    [
      icone('timer'),
      `${Math.max(1, version.minutes - (incident?.debut ?? 0))} min sans erreur`,
      'les services répondent',
    ],
    [marque('err'), `${service.nom} tombe`, V.ilYA(incident?.debut ?? 1), 'casse'],
    [icone('search'), 'cherche cache-redis', 'dans ce projet, il s’appelle «&nbsp;cache&nbsp;»'],
  ]
  return {
    cle: `chaine:${env.id}`,
    html: `<ol class="glissieres chaine" aria-label="Ce qui s’est passé, dans l’ordre">${maillons.map(([signe, titre, detail, classe = ''], index) => `<li class="rail ${classe}" style="--rang:${index}"><span class="bille">${signe}</span><span class="nom">${titre}<small>${detail}</small></span></li>`).join('')}</ol>`,
  }
}
function glissieresProjet(env) {
  const lignes = [
    rail({ cle: `env:${env.id}:debit`, nom: 'Échanges', detail: 'jusqu’à 10 Mo/s', retrait: 14 }),
    rail({
      cle: `env:${env.id}:cpu`,
      nom: 'Processeur',
      detail: `sur les ${env.serveur.coeurs} cœurs du serveur`,
      retrait: 0,
    }),
    rail({
      cle: `env:${env.id}:mem`,
      nom: 'Mémoire',
      detail: `sur ${env.serveur.memoire} Go`,
      retrait: 26,
    }),
  ]
  if (V.etatEnv(env) === 'inconnu')
    lignes.splice(
      0,
      3,
      ...['Échanges', 'Processeur', 'Mémoire'].map((nom, index) =>
        rail({ cle: `env:${env.id}:debit`, nom, retrait: [14, 0, 26][index] }),
      ),
    )
  return {
    cle: `projet:${env.id}:${V.etatEnv(env) === 'inconnu'}`,
    html: `<div class="glissieres" role="group" aria-label="Mesures de ${nomEnv(env)}">${lignes.join('')}</div>`,
  }
}
function situationProjet(env) {
  const etat = V.etatEnv(env)
  const version = V.enLigne(env)
  const fil = filProjet(env, '')
  if (enCours(env)) {
    const suivi = reponseEnCours(env)
    return {
      ...suivi,
      dire: { cle: suivi.cle, html: dire({ ...suivi, fil }) },
      flanc: chaines.get(env.id) ?? glissieresProjet(env),
    }
  }
  if (etat === 'err') {
    const detail = reponseAttention(
      V.attention().find((item) => item.env === env && item.genre === 'panne'),
    )
    const sure = versionSure(env)
    return {
      ton: 'encre',
      dire: {
        cle: detail.cle,
        html: dire({
          fil: filProjet(env, '', detail.pastille),
          texte: `${nomEnv(env)} ne répond plus depuis ${depuis(incidentDe(env)?.debut ?? 1)}.`,
          cause: `Le service ${enPanne(env).nom}, qui reçoit les visiteurs, cherche ${NOM_FAUTIF}. Dans ce projet, ce service s’appelle «&nbsp;cache&nbsp;».`,
          action: detail.action,
          effet: `Conseillé : ${sure.version} a tourné sans erreur jusqu’à aujourd’hui. Environ ${dureePrevue(env)}&nbsp;s, vos données ne changent pas. ${version.version} reste dans l’historique.`,
        }),
      },
      flanc: chaineCauses(env),
    }
  }
  if (etat === 'inconnu') {
    const detail = reponseAttention(V.attention().find((item) => item.serveur === env.serveur))
    return {
      ton: 'encre',
      dire: {
        cle: `${env.id}:${detail.cle}`,
        html: dire({
          ...detail,
          fil: `${fil}${detail.pastille}`,
          texte: `${nomEnv(env)} ne donne plus de nouvelles.`,
          cause: `Son serveur, ${env.serveur.nom}, est injoignable. Ouvrez l’adresse du projet : si la page s’affiche, il tourne encore.`,
          autre: siteBtn('Ouvrir le site', env, 'second'),
        }),
      },
      flanc: glissieresProjet(env),
    }
  }
  if (etat === 'stop')
    return {
      ton: 'encre',
      dire: {
        cle: `stop:${env.id}`,
        html: dire({
          fil: `${fil}${pastille('stop')}`,
          texte: `${nomEnv(env)} est arrêté.`,
          cause: 'Vous l’avez arrêté. Son adresse ne répond pas, ses données sont intactes.',
          action: btn('Démarrer', `demarrer:${env.id}`),
          effet: 'Quelques secondes.',
        }),
      },
      flanc: glissieresProjet(env),
    }
  if (etat === 'att' && !ecartes.has(`refusee:${env.id}:${env.deploiements[0].version}`)) {
    const detail = reponseAttention(
      V.attention().find((item) => item.env === env && item.genre === 'refusee'),
    )
    return {
      ton: 'lagon',
      dire: {
        cle: `${env.id}:${detail.cle}`,
        html: dire({ ...detail, fil: `${fil}${detail.pastille}` }),
      },
      flanc: glissieresProjet(env),
    }
  }
  const pret = aVenir(env)
  return {
    ton: 'lagon',
    dire: {
      cle: `ok:${env.id}:${version.version}:${etat}`,
      html: dire({
        fil,
        texte: `${nomEnv(env)} tourne en ${version.version} depuis ${depuis(version.minutes)}.`,
        cause: `${env.conteneurs.length > 1 ? `Ses ${env.conteneurs.length} services répondent` : 'Son service répond'}. Dernier changement : «&nbsp;${version.message}&nbsp;», par ${version.auteur}.`,
        action: pret
          ? btn(`Déployer ${pret.version}`, `deployer:${env.id}`)
          : siteBtn('Ouvrir le site', env),
        autre: pret ? siteBtn('Ouvrir le site', env, 'second') : '',
        effet: pret
          ? `«&nbsp;${pret.message}&nbsp;», par ${pret.auteur}. Environ ${dureePrevue(env)}&nbsp;s.`
          : `${version.version} est la dernière version.`,
      }),
    },
    flanc: glissieresProjet(env),
  }
}
const motEtat = (item) =>
  ({
    ok: 'répond',
    err: 'ne répond plus',
    cours: 'démarre',
    stop: 'arrêté',
    inconnu: 'sans nouvelles',
  })[item.etat]
function ligneService(item) {
  const ports = item.ports
    .map(
      (port) =>
        `<span class="mono">${port.numero}</span>${port.internet ? ', ouvert à Internet' : ', sur le serveur seulement'}`,
    )
    .join(' ; ')
  const contenu = `<dl><dt>Image</dt><dd class="mono">${item.image}</dd><dt>Utilise</dt><dd>${item.utilise.length ? enumerer(item.utilise) : 'aucun autre service'}</dd><dt>Port</dt><dd>${ports || 'aucun, seuls les autres services y accèdent'}</dd>${item.etat === 'inconnu' ? '' : `<dt>Mémoire</dt><dd>${item.mem}&nbsp;Mo</dd>`}</dl>${item.etat === 'inconnu' ? '' : `<div class="gestes"><a class="btn petit fond" href="#/${cheminProjet(item.env, 'journal')}" data-geste-lien="${item.nom}" data-f="journal-${item.id}">Lire son journal</a><button type="button" class="btn petit fond" data-geste="redemarrer:${item.id}" data-f="redemarrer-${item.id}">Redémarrer</button></div>`}`
  return `<li>${depliable(`service-${item.id}`, 'service', `${marque(item.etat)}<strong>${item.nom}<span class="sr">, ${motEtat(item)}</span></strong><span class="petit-texte">${roleDe(item)}${item.etat === 'ok' ? '' : `, ${motEtat(item)}`}</span>${mini(`conteneur:${item.id}`)}${chevron()}`, contenu, false)}</li>`
}
function suiteSituation(env) {
  const service = enPanne(env)
  const blocs = []
  if (service && !enCours(env)) {
    const suite = aVenir(env)
    const redemarrage = tests.get(`redemarrage:${service.id}`)
    blocs.push([
      'options',
      `<div class="tete-section"><h2>Les autres choix</h2></div><div class="options"><section class="bloc option"><h3>Déployer ${suite.version}, le correctif</h3><p>«&nbsp;${suite.message}&nbsp;», écrit par ${suite.auteur}. Environ ${dureePrevue(env)}&nbsp;s.</p><p class="petit-texte">Vous gardez les nouveautés de ${V.enLigne(env).version}. Cette version n’a encore jamais tourné : si elle ne démarre pas, vous restez en panne.</p>${btn(`Déployer ${suite.version}`, `deployer:${env.id}`, 'doux')}</section><section class="bloc option"><h3>Redémarrer ${service.nom}</h3><p>Peu utile ici : au démarrage, il cherchera le même nom et retombera.</p><p class="petit-texte" role="status">${redemarrage === 'cours' ? 'Redémarrage en cours.' : redemarrage === 'echec' ? `${service.nom} a redémarré, puis est retombé pour la même raison.` : 'Quelques secondes. Rien d’autre ne change.'}</p>${btn('Redémarrer quand même', `redemarrer:${service.id}`, 'doux', redemarrage === 'cours' ? 'aria-disabled="true"' : '')}</section></div>`,
    ])
    blocs.push([
      'extrait',
      `<section class="bloc"><h2>Ce que dit ${service.nom}</h2><p class="petit-texte">Les trois lignes qui comptent, sur les dernières minutes.</p><div class="console" tabindex="0" aria-label="Extrait du journal de ${service.nom}"><p><time>${heureCourte(4.4)}</time><span class="source">${service.nom}</span><span>GET /previsions/nantes 200 38 ms</span></p><p><time>${heureCourte(4)}</time><span class="source">${service.nom}</span><span class="err">Error: connect ECONNREFUSED <mark>cache-redis</mark>:6379</span></p><p><time>${heureCourte(4)}</time><span class="source">${service.nom}</span><span class="err">process exited with code 1</span></p></div><div class="sous-console"><p>En clair : il appelle ${NOM_FAUTIF}, personne ne répond à ce nom, il s’arrête.</p>${lienBtn('Lire tout le journal', cheminProjet(env, 'journal'), 'doux')}</div></section>`,
    ])
  }
  const derniere = V.dernier(env.sauvegardes)
  const inconnu = V.etatEnv(env) === 'inconnu'
  const portes = env.conteneurs.flatMap((item) => item.ports.map((port) => ({ item, port })))
  blocs.push([
    'services',
    `<div class="deux"><section class="bloc"><h2>${V.pluriel(env.conteneurs.length, 'service')}</h2>${inconnu ? `<p class="petit-texte">Liste relevée à ${heureCourte(env.serveur.depuis)}, avant la perte de contact.</p>` : ''}<ul class="services">${env.conteneurs.map(ligneService).join('')}</ul></section><div class="pile"><section class="bloc calme"><h2>${env.sauvegardes.length ? 'Prochaine sauvegarde' : 'Pas de sauvegarde'}</h2>${env.sauvegardes.length ? `<p class="cle">${inconnu ? 'En pause' : '03:00'}</p><p>${inconnu ? `Elle reprendra quand ${env.serveur.nom} répondra. Dernière réussie : la nuit dernière` : 'Cette nuit. La dernière a réussi'}, ${derniere.mo}&nbsp;Mo.</p><p style="margin-top:12px"><a class="lien" href="#/${cheminProjet(env, 'donnees')}" data-f="vers-donnees">Voir les sauvegardes</a></p>` : '<p>Ce projet ne contient pas de base de données : son code et son image suffisent à le recréer.</p>'}</section><section class="bloc"><h2>Adresse</h2><p><a class="lien" href="https://${adresseDe(env)}" data-site data-f="adresse">${adresseDe(env)}</a></p><p class="petit-texte" style="margin-top:8px">${portes.map(({ item, port }) => `Arrive sur ${item.nom} par le port ${port.numero}, ${port.internet ? 'ouvert à Internet' : 'fermé à Internet'}.`).join(' ')} <a class="lien" href="#/${cheminProjet(env, 'reglages')}" data-f="vers-ports">Gérer les ports</a></p></section></div></div>`,
  ])
  return blocs
}
function suiteVersions(env) {
  const inconnu = V.etatEnv(env) === 'inconnu'
  const pret = aVenir(env)
  const refusee = env.deploiements[0].etat === 'refusee'
  const lignes = env.deploiements
    .filter((item) => item.etat !== 'remplacee' || item.version !== V.enLigne(env).version)
    .map((item) => {
      const etat = { 'en-ligne': enPanne(env) ? 'err' : 'ok', refusee: 'att', remplacee: 'stop' }[
        item.etat
      ]
      const fin =
        item.etat === 'en-ligne'
          ? `<span class="fin-ligne">${statut(etat, enPanne(env) ? 'En panne' : inconnu ? 'En ligne ?' : 'En ligne')}</span>`
          : item.etat === 'refusee'
            ? `<span class="fin-ligne">${statut('att', 'Refusée')}</span>`
            : inconnu
              ? '<span></span>'
              : `<button type="button" class="btn petit sur-page" data-geste="reculer:${env.id}:${item.version}" data-f="reculer-${item.version}">Revenir<span class="sr"> à ${item.version}</span></button>`
      return `<li ${item.etat === 'en-ligne' ? 'data-enligne' : ''}>${marque(inconnu && item.etat === 'en-ligne' ? 'inconnu' : etat)}<span class="mono">${item.version}</span><span class="message">${item.message}${item.cause ? `<br><span class="petit-texte">N’a pas démarré : il manque le module «&nbsp;${manque(item.cause)}&nbsp;»</span>` : cassees.has(`${env.id}:${item.version}`) ? '<br><span class="petit-texte">Est tombée en panne après sa mise en ligne</span>' : ''}</span><span class="petit-texte">${V.ilYA(item.minutes)}, ${item.auteur}</span>${fin}</li>`
    })
  return [
    [
      'prete',
      pret && !enCours(env)
        ? `<div class="changement"><p><strong>${pret.version} est prête.</strong> «&nbsp;${pret.message}&nbsp;», par ${pret.auteur}.${refusee && env.deploiements[0].version === pret.version ? ' Elle a déjà échoué une fois.' : ''}</p>${btn(`Déployer ${pret.version}`, `deployer:${env.id}`, 'lagon')}</div>`
        : '',
    ],
    ['versions', `<ul class="versions">${lignes.join('')}</ul>`],
  ]
}
const PHRASES_JOURNAL = {
  web: [
    'GET / 200 21 ms',
    'GET /panier 200 34 ms',
    'GET /recherche?q=lampe 200 58 ms',
    'POST /session 204 12 ms',
    'GET /images/42.webp 200 6 ms',
  ],
  api: [
    'GET /produits 200 18 ms',
    'GET /previsions/nantes 200 38 ms',
    'POST /commandes 201 74 ms',
    'GET /sante 200 2 ms',
  ],
  db: [
    'checkpoint complete: wrote 41 buffers',
    'automatic analyze of table "commandes"',
    'connection authorized: user=app',
  ],
  cache: ['DB saved on disk', 'Background saving started', '12 keys expired'],
  autre: ['tâche terminée en 212 ms', 'en attente de travail', 'contrôle de santé réussi'],
}
const ligneJournal = (item, minutes = 0) => {
  const source =
    PHRASES_JOURNAL[item.nom === 'passerelle' ? 'api' : item.nom] ?? PHRASES_JOURNAL.autre
  return {
    heure: new Date(Date.now() - minutes * 60000).toLocaleTimeString('fr-FR'),
    nom: item.nom,
    texte: source[Math.floor(Math.random() * source.length)],
    ton: '',
  }
}
function journalDe(env) {
  if (!journaux.has(env)) {
    const lignes = Array.from({ length: 60 }, (_, index) =>
      ligneJournal(env.conteneurs[(index * 7) % env.conteneurs.length], (60 - index) / 5),
    ).filter((ligne) => ligne.nom !== enPanne(env)?.nom)
    if (enPanne(env)) {
      const base = {
        heure: new Date(Date.now() - 240000).toLocaleTimeString('fr-FR'),
        nom: enPanne(env).nom,
        ton: 'err',
      }
      const rang = lignes.findIndex((ligne) => ligne.heure > base.heure)
      lignes.splice(
        rang < 0 ? lignes.length : rang,
        0,
        { ...base, texte: 'Error: connect ECONNREFUSED cache-redis:6379' },
        { ...base, texte: 'process exited with code 1' },
      )
    }
    journaux.set(env, lignes)
  }
  return journaux.get(env)
}
const htmlLigne = (ligne) =>
  `<p><time>${ligne.heure}</time><span class="source">${ligne.nom}</span><span class="${ligne.ton}">${ligne.texte}</span></p>`
const filtreJournal = (ligne) =>
  !serviceChoisi || (serviceChoisi === '!' ? ligne.ton === 'err' : ligne.nom === serviceChoisi)
function suiteJournal(env) {
  if (V.etatEnv(env) === 'inconnu')
    return [
      [
        'journal',
        `<section class="bloc"><h2>Le journal reste sur le serveur</h2><p>Vercio le lit directement sur ${env.serveur.nom}. Il redeviendra lisible dès que le serveur répondra.</p></section>`,
      ],
    ]
  const choix = [
    ['', 'Tous les services'],
    ['!', 'Erreurs seulement'],
    ...env.conteneurs.map((item) => [item.nom, item.nom]),
  ]
  if (!choix.some(([cle]) => cle === serviceChoisi)) serviceChoisi = ''
  const lignes = journalDe(env).filter(filtreJournal)
  return [
    [
      'journal',
      `<div class="tete-section"><h2>En direct</h2><label class="champ">${icone('list-filter')}<span class="sr">Afficher</span><select data-journal data-f="journal" style="flex:1;border:0;background:var(--page);outline:0;min-height:40px">${choix.map(([cle, nom]) => `<option value="${cle}" ${cle === serviceChoisi ? 'selected' : ''}>${nom}</option>`).join('')}</select></label></div><div class="console haute" id="console" tabindex="0" aria-label="Journal de ${nomEnv(env)}">${lignes.length ? lignes.map(htmlLigne).join('') : '<p>Aucune erreur sur les 12 dernières minutes.</p>'}</div>`,
    ],
  ]
}
function suiteDonnees(env) {
  if (!env.sauvegardes.length)
    return [
      [
        'donnees',
        '<section class="bloc"><h2>Rien à sauvegarder ici</h2><p>Ce projet n’a pas de base de données. Si vous en ajoutez une, Vercio la sauvegardera chaque nuit.</p></section>',
      ],
    ]
  const choisie = env.sauvegardes[sauvegardeChoisie] ?? V.dernier(env.sauvegardes)
  const grande = Math.max(...env.sauvegardes.map((item) => item.mo))
  const quand = choisie.jours
    ? choisie.jours === 1
      ? 'Hier'
      : `Il y a ${choisie.jours} jours`
    : 'Cette nuit'
  const inconnu = V.etatEnv(env) === 'inconnu'
  return [
    [
      'donnees',
      `<section class="bloc"><h2>14 nuits de sauvegardes</h2><p class="petit-texte">Une barre par nuit. Sa hauteur suit la taille de la base.</p><div class="frise">${env.sauvegardes.map((item, index) => `<button type="button" style="--t:${(item.mo / grande).toFixed(3)}" data-geste="sauvegarde:${index}" data-f="sauvegarde-${index}" aria-pressed="${item === choisie}" aria-label="Il y a ${item.jours} jours, ${item.mo} Mo${item.testee ? ', restauration testée' : ''}"></button>`).join('')}</div><div class="bas-frise"><div><strong>${quand}, ${choisie.heure}</strong><span class="petit-texte">${choisie.mo}&nbsp;Mo. ${choisie.testee ? 'Vercio l’a restaurée à blanc : elle est lisible.' : 'Copie terminée sans erreur.'}</span></div>${inconnu ? `<p class="petit-texte">Restauration impossible tant que ${env.serveur.nom} ne répond pas.</p>` : btn('Restaurer cette nuit-là', `restaurer:${env.id}`)}</div></section>`,
    ],
  ]
}
function suiteReglages(env) {
  const inconnu = V.etatEnv(env) === 'inconnu'
  const modifies = portsModifies(env)
  const ports = env.conteneurs.flatMap((item) => item.ports.map((port) => ({ item, port })))
  const lignePort = ({ item, port }) => {
    const voulu = portsPrets.get(port) ?? port.internet
    const suite = portsPrets.has(port)
      ? `${voulu ? 'Ouvert' : 'Fermé'} au prochain déploiement`
      : port.internet
        ? 'Ouvert à Internet'
        : 'Sur le serveur seulement'
    return `<li class="port"><div data-ouvert="${port.internet}"><span class="mono">:${port.numero}</span><small>${suite}</small></div><i data-ouvert="${port.internet}"></i><div><strong>${item.nom}</strong><small class="petit-texte">${roleDe(item)}</small></div>${inconnu ? '' : `<button type="button" class="bascule" role="switch" aria-checked="${voulu}" data-geste="port:${env.id}:${port.numero}" data-f="port-${port.numero}"><i></i>Internet<span class="sr">, port ${port.numero}</span></button>`}</li>`
  }
  const base = env.conteneurs.find(estBase)
  return [
    [
      'ports',
      `<section class="bloc"><h2>Ports</h2><p class="petit-texte">Un changement s’applique au prochain déploiement.</p><ul class="ports">${ports.map(lignePort).join('')}</ul>${modifies.length ? `<div class="changement" style="background:var(--pose)"><p><strong>${modifies.length > 1 ? `${modifies.length} changements prêts.` : 'Un changement prêt.'}</strong> Pour l’appliquer maintenant, Vercio redéploie ${V.enLigne(env).version} : environ ${dureePrevue(env)}&nbsp;s.</p>${btn('Appliquer', `appliquer:${env.id}`)}</div>` : ''}</section>`,
    ],
    [
      'autres',
      `<div class="deux egal"><section class="bloc"><h2>Variables</h2><dl class="donnees"><dt class="mono">SITE_URL</dt><dd class="mono">https://${adresseDe(env)}</dd><dt class="mono">SECRET_KEY</dt><dd>masquée</dd>${base ? '<dt class="mono">DATABASE_URL</dt><dd>masquée</dd>' : ''}</dl></section><section class="bloc"><h2>Sécurité</h2><p>${V.pluriel(env.conteneurs.length, 'image analysée', 'images analysées')} cette nuit. Aucune faille grave connue.</p></section></div>`,
    ],
    [
      'arret',
      inconnu
        ? ''
        : `<section class="bloc"><h2>Arrêter ou redémarrer</h2><p style="margin-bottom:20px">Arrêter ${nomEnv(env)} coupe son adresse pour tout le monde. Ses données restent sur le serveur.</p><div class="gestes-bloc">${btn('Redémarrer', `relancer:${env.id}`, 'doux')}${V.etatEnv(env) === 'stop' ? btn('Démarrer', `demarrer:${env.id}`, 'doux') : btn('Arrêter…', `arreter:${env.id}`, 'doux')}</div></section>`,
    ],
  ]
}
function pageProjet(env, onglet) {
  const navigation = ['onglets', onglets(env, onglet)]
  if (!onglet) {
    const situation = situationProjet(env)
    return {
      forme: 'projet',
      ton: situation.ton,
      dire: situation.dire,
      flanc: situation.flanc,
      jauge: situation.jauge,
      titre: nomEnv(env),
      suite: [navigation, ...suiteSituation(env)],
    }
  }
  const etat = V.etatEnv(env)
  const recente = V.enLigne(env)
  const bases = env.sauvegardes.length
  const courte = {
    versions:
      env.deploiements[0].etat === 'refusee'
        ? `${nomEnv(env)} est resté en ${recente.version}.`
        : `${nomEnv(env)} est en ${recente.version}.`,
    journal: enPanne(env)
      ? `Le service ${enPanne(env).nom} s’est arrêté il y a ${depuis(incidentDe(env)?.debut ?? 1)}.`
      : etat === 'inconnu'
        ? `Le journal de ${nomEnv(env)} est hors d’atteinte.`
        : `${nomEnv(env)} écrit normalement.`,
    donnees: bases
      ? `Les données de ${nomEnv(env)} sont à l’abri.`
      : `${nomEnv(env)} n’a pas de données.`,
    reglages: `Réglages de ${nomEnv(env)}`,
  }[onglet]
  const cause = {
    versions: aVenir(env)
      ? `${env.suivante.version} est prête à être déployée.`
      : 'C’est la dernière version.',
    journal: enPanne(env) ? `Il cherche ${NOM_FAUTIF}, qui n’existe pas dans ce projet.` : '',
    donnees: bases
      ? `Dernière sauvegarde la nuit dernière à 03:00, ${V.dernier(env.sauvegardes).mo}&nbsp;Mo.`
      : '',
    reglages: '',
  }[onglet]
  const suites = {
    versions: suiteVersions,
    journal: suiteJournal,
    donnees: suiteDonnees,
    reglages: suiteReglages,
  }
  return {
    forme: 'court',
    ton: ['err', 'inconnu', 'stop'].includes(etat) ? 'encre' : 'lagon',
    dire: {
      cle: `${env.id}:${onglet}:${etat}:${recente.version}`,
      html: dire({ fil: filProjet(env, onglet), texte: courte, cause }),
    },
    titre: `${ONGLETS[onglet]}, ${nomEnv(env)}`,
    suite: [navigation, ...suites[onglet](env)],
  }
}

const enClair = (texte) =>
  texte
    .replace(
      /^Commit \S+ reçu, image construite par la CI$/,
      'Le nouveau code est arrivé, déjà construit.',
    )
    .replace(/^Fichier Compose valide$/, 'La configuration du projet est correcte.')
    .replace(/^(.+) : téléchargement de (.+)$/, 'Vercio télécharge $1 en $2.')
    .replace(/^Démarrage de (\S+) à côté de .+$/, '$1 démarre.')
    .replace(/^(.+) : contrôle de santé réussi$/, '$1 répond.')
    .replace(
      /^(.+) s’est arrêté au démarrage.*«\s*(.+?)\s*»$/,
      '$1 s’est arrêté tout de suite : il lui manque le module « $2 ».',
    )
    .replace(/^Retour (automatique )?à (\S+)$/, 'Vercio remet $2.')
    .replace(/ Aucune coupure\.$/, '')
    .replace(/est en ligne$/, 'est en ligne.')
const MOTS_SERVICE = {
  attente: ['stop', 'attend son tour'],
  image: ['cours', 'se télécharge'],
  demarre: ['cours', 'démarre'],
  ok: ['ok', 'répond'],
  echec: ['err', 'ne démarre pas'],
}
const secondesDe = (essai) =>
  essai.statut === 'en-cours' || essai.statut === 'retour'
    ? Math.round((Date.now() - essai.debut) / 1000)
    : essai.secondes
function motService(essai, valeur, phase) {
  if (phase === 'refuse' && valeur === 'ok') return ['ok', `remis en ${essai.avant.version}`]
  if (valeur === 'image' && essai.etape > 1) return ['stop', 'téléchargé, attend son tour']
  return MOTS_SERVICE[valeur]
}
function pageDeploiement(env) {
  const essai = env.deploiement
  const pret = aVenir(env)
  const fil = `<a class="puce" href="#/${cheminProjet(env)}">${icone('arrow-left')}${nomEnv(env)}</a>${plusieursServeurs() ? `<a class="puce" href="#/serveur/${env.serveur.id}">${icone('server')}${env.serveur.nom}</a>` : ''}`
  const simulateur = [
    'simulateur',
    `<div class="simulateur"><span>Maquette</span><button type="button" class="bascule" role="switch" aria-checked="${simulerEchec}" data-geste="echec" data-f="echec"><i></i>Simuler un échec au prochain déploiement</button></div>`,
  ]
  const forme = 'deploiement'
  const titre = `Déploiement, ${nomEnv(env)}`
  if (!essai || V.etatEnv(env) === 'inconnu') {
    const inconnu = V.etatEnv(env) === 'inconnu'
    const texte = inconnu
      ? `${env.serveur.nom} ne répond pas.`
      : pret
        ? `${pret.version} est prête.`
        : `${nomEnv(env)} est à jour.`
    return {
      forme,
      titre,
      ton: inconnu ? 'encre' : 'lagon',
      dire: {
        cle: `pret:${env.id}:${pret?.version}`,
        html: dire({
          fil,
          texte,
          cause: inconnu
            ? 'Vercio ne peut rien déployer sur ce serveur tant qu’il ne répond pas.'
            : pret
              ? `«&nbsp;${pret.message}&nbsp;», par ${pret.auteur}. ${enPanne(env) ? `${V.enLigne(env).version} est en panne en ce moment.` : `Si elle ne démarre pas, Vercio remet ${V.enLigne(env).version}.`}`
              : `${V.enLigne(env).version} est la dernière version.`,
          action: pret
            ? btn(`Déployer ${pret.version}`, `deployer:${env.id}`)
            : lienBtn('Voir le projet', cheminProjet(env)),
        }),
      },
      flanc: pret
        ? {
            cle: `prevu:${env.id}`,
            html: `<div class="chrono"><strong>≈&nbsp;${dureePrevue(env)}&nbsp;s</strong><span>estimation, d’après les derniers déploiements</span></div>`,
          }
        : null,
      jauge: pret ? jauge(env, null) : null,
      suite: pret ? [simulateur] : [],
    }
  }
  const phase = phaseDe(essai)
  const rate = ['retour', 'refuse'].includes(phase)
  const reparait = pannes.has(env.id)
  const absent = manque(essai.logs.find((ligne) => ligne.ton === 'err')?.texte)
  const fautif = Object.keys(essai.services).find((nom) => essai.services[nom] === 'echec')
  const textes = {
    arrive: {
      cause: reparait
        ? `${nomEnv(env)} est encore en panne, plus pour longtemps.`
        : `Si ${essai.vers.version} ne démarre pas, Vercio remet ${essai.avant.version}.`,
    },
    demarre: {
      cause: reparait
        ? 'Vercio vérifie que chaque service répond.'
        : `Vercio vérifie que chaque service répond, puis remplace ${essai.avant.version}.`,
    },
    retour: { cause: `Vercio remet ${essai.avant.version}.` },
    refuse: {
      cause: `Il manque le module «&nbsp;${absent}&nbsp;» à ${fautif}.`,
      action: btn(`${icone('copy')}Copier l’erreur`, `copier:${env.id}`),
      autre: btn('Réessayer', `deployer:${env.id}`, 'second'),
      effet: `À transmettre à ${essai.vers.auteur}, qui a écrit cette version. Un nouveau commit relancera le déploiement. Réessayer sans rien changer donnera sans doute le même résultat.`,
    },
    reussi: {
      cause: reparait
        ? `${nomEnv(env)} répond à nouveau. La panne a duré ${depuis(pannes.get(env.id))}.`
        : `${essai.vers.version} a remplacé ${essai.avant.version}.`,
      action: siteBtn('Ouvrir le site', env),
      autre: lienBtn('Retour à l’accueil', '', 'second'),
    },
  }[phase]
  const journal = depliable(
    'recit',
    'bloc replie',
    `${chevron()}<h2>Journal</h2><span class="petit-texte" data-derniere>${enClair(V.dernier(essai.logs)?.texte ?? '')}</span>`,
    journalBrut
      ? `<div class="console" tabindex="0" aria-label="Journal brut">${essai.logs.map((ligne) => `<p><time>${ligne.heure}</time><span class="${ligne.ton}" style="grid-column:2/-1">${ligne.texte}</span></p>`).join('')}</div>${btn('Revenir au récit simple', 'brut', 'doux petit')}`
      : `<ol class="recit">${essai.logs.map((ligne) => `<li><time>${ligne.heure}</time><span>${enClair(ligne.texte)}</span></li>`).join('')}</ol>${btn('Voir le journal brut', 'brut', 'doux petit')}`,
    rate,
  )
  return {
    forme,
    titre,
    ton: rate || (reparait && phase !== 'reussi') ? 'encre' : 'lagon',
    dire: {
      cle: `suivi:${essai.debut}:${phase}`,
      html: dire({ fil, texte: phraseDe(essai), ...textes }),
    },
    flanc: {
      cle: `chrono:${essai.debut}`,
      html: `<div class="chrono"><strong><span data-chrono="${env.id}" style="display:inline;margin:0">${secondesDe(essai)}</span>&nbsp;s</strong><span>${essai.retour ? 'retour' : 'déploiement'}, environ ${dureePrevue(env)}&nbsp;s d’habitude</span></div>`,
    },
    jauge: jauge(env),
    suite: [
      [
        'avancee',
        Object.keys(essai.services).length
          ? `<section class="bloc"><h2>${V.pluriel(Object.keys(essai.services).length, 'service')} ${phase === 'reussi' ? 'en ' + essai.vers.version : 'à remplacer'}</h2><ul class="avancee">${Object.entries(
              essai.services,
            )
              .map(
                ([nom, valeur]) =>
                  `<li>${marque(motService(essai, valeur, phase)[0])}<strong>${nom}</strong><span>${motService(essai, valeur, phase)[1]}</span></li>`,
              )
              .join('')}</ul></section>`
          : '',
      ],
      ['journal-deploiement', journal],
      simulateur,
    ],
  }
}

function pageServeur(machine) {
  const envs = V.envsDe(machine)
  const inconnu = machine.etat === 'inconnu'
  const fil = `<a class="puce" href="#/${plusieursServeurs() ? 'serveurs' : ''}">${icone('arrow-left')}${plusieursServeurs() ? 'Serveurs' : 'Accueil'}</a>`
  const souci = V.attention().find(
    (item) => item.serveur === machine && !ecartes.has(cleAttention(item)),
  )
  const enErreur = envs.filter((env) => V.etatEnv(env) === 'err')
  const flanc = {
    cle: `rails:${machine.id}:${machine.etat}:${machine.libre}`,
    html: `<div class="glissieres" role="group" aria-label="Mesures de ${machine.nom}">${railsServeur(machine)}</div>`,
  }
  const revenu = victoire?.serveur === machine ? victoire : null
  if (!inconnu) {
    const detail = souci && reponseAttention(souci)
    const base = detail
      ? { ...detail, autre: '' }
      : {
          texte: revenu ? revenu.texte : `${machine.nom} va bien.`,
          cause: enErreur.length
            ? `Le serveur répond. ${enumerer(enErreur.map(nomEnv))}, en revanche, est en panne.`
            : `Ses ${envs.length} projets répondent, il reste de la place.`.replace(
                'Ses 1 projets répondent',
                'Son projet répond',
              ),
        }
    return {
      forme: 'projet',
      titre: machine.nom,
      ton: 'lagon',
      dire: {
        cle: `${machine.id}:${detail?.cle ?? (revenu ? 'retour' : 'ok')}:${enErreur.length}`,
        html: dire({ ...base, fil: `${fil}${detail?.pastille ?? ''}` }),
      },
      flanc,
      suite: [
        [
          'projets-serveur',
          `<div class="tete-section"><h2>${V.pluriel(envs.length, 'projet')}</h2></div><ul>${envs.map((env) => ligneEnv(env)).join('')}</ul>`,
        ],
        [
          'fiche',
          `<section class="bloc"><h2>La machine</h2><dl class="donnees"><dt>Où</dt><dd>${machine.lieu}</dd><dt>Adresse IP</dt><dd class="mono">${machine.ip}</dd><dt>Processeur</dt><dd>${machine.coeurs} cœurs</dd><dt>Mémoire</dt><dd>${machine.memoire}&nbsp;Go</dd><dt>Disque</dt><dd>${machine.libre}&nbsp;Go libres sur ${machine.disque}</dd><dt>Docker</dt><dd>${machine.docker}</dd></dl></section>`,
        ],
      ],
    }
  }
  const detail = reponseAttention(souci ?? V.attention().find((item) => item.serveur === machine))
  const releve = heureCourte(machine.depuis)
  const croix = (texte) => `<li>${icone('minus')}<span>${texte}</span></li>`
  const oui = (texte) => `<li>${icone('check')}<span>${texte}</span></li>`
  return {
    forme: 'projet',
    titre: machine.nom,
    ton: 'encre',
    dire: {
      cle: detail.cle,
      html: dire({
        ...detail,
        fil: `${fil}${detail.pastille}`,
        cause: `Vercio n’arrive plus à le joindre. Ce n’est pas forcément une panne : ses projets tournent peut-être encore.`,
        autre: '',
      }),
    },
    flanc,
    suite: [
      [
        'touches',
        `<div class="tete-section"><h2>${V.pluriel(envs.length, 'projet concerné', 'projets concernés')}</h2></div><ul class="file">${envs.map((env) => `<li class="decision" style="padding-block:18px"><div><h3 style="font-size:19px">${marque('inconnu')}<a href="#/${cheminProjet(env)}" style="text-decoration:none">${nomEnv(env)}</a></h3><p>${V.enLigne(env).version} en ligne au relevé de ${releve}. Si la page s’affiche, il tourne encore.</p></div>${siteBtn('Ouvrir le site', env, 'doux')}</li>`).join('')}</ul>`,
      ],
      [
        'aide',
        `<section class="bloc"><h2>À essayer, dans l’ordre</h2><ol class="etapes-aide"><li><div><strong>La machine est-elle allumée ?</strong><p>Regardez-la dans l’espace client de votre hébergeur, ou sur place si elle est chez vous.</p></div></li><li><div><strong>Répond-elle depuis votre ordinateur ?</strong><p>Lancez <span class="mono">ssh root@${machine.ip}</span>. Si la connexion s’ouvre, seul Vercio est bloqué.</p></div>${btn('Copier', `copier-ssh:${machine.id}`, 'fond petit')}</li><li><div><strong>L’hébergeur signale-t-il un incident ?</strong><p>Sa page d’état le dit. Dans ce cas, il n’y a qu’à attendre : rien n’est perdu.</p></div></li></ol></section>`,
      ],
      [
        'savoir',
        `<div class="deux egal"><section class="bloc"><h2>Ce que Vercio sait</h2><p class="petit-texte">Relevé de ${releve}, avant la perte de contact.</p><ul class="puces">${oui(`${V.pluriel(envs.length, 'projet')} en marche`)}${oui(`${machine.libre}&nbsp;Go libres sur ${machine.disque}`)}${oui('Sauvegardes de la nuit réussies, à 03:00')}</ul></section><section class="bloc"><h2>En attendant, impossible de</h2><p class="petit-texte">Tout redevient possible dès que ${machine.nom} répond.</p><ul class="puces">${croix('savoir si ses projets répondent')}${croix('déployer ou revenir en arrière')}${croix('lire les journaux et sauvegarder')}</ul></section></div>`,
      ],
      [
        'simulateur',
        `<div class="simulateur"><span>Maquette</span><button type="button" class="bascule" role="switch" aria-checked="${serveurRevient}" data-geste="revient" data-f="revient"><i></i>${machine.nom} répond au prochain test</button></div>`,
      ],
    ],
  }
}
function pageServeurs() {
  const inconnus = V.etat.serveurs.filter((item) => item.etat === 'inconnu')
  const total = V.etat.serveurs.length
  return {
    forme: 'court',
    titre: 'Serveurs',
    ton: inconnus.length ? 'encre' : 'lagon',
    dire: {
      cle: `serveurs:${inconnus.length}`,
      html: dire({
        texte: inconnus.length
          ? `${total - inconnus.length} serveurs sur ${total} répondent.`
          : total > 1
            ? `Vos ${total} serveurs répondent.`
            : `${V.etat.serveurs[0].nom} répond.`,
        cause: inconnus.length
          ? `${enumerer(inconnus.map((item) => item.nom))} ne donne plus de nouvelles depuis ${depuis(inconnus[0].depuis)}.`
          : '',
      }),
    },
    suite: [
      [
        'serveurs',
        `<div class="liste-entete" aria-hidden="true"><span></span><span>Serveur</span><span>Où</span><span>Projets</span><span>Disque libre</span><span>Processeur</span></div><ul>${V.etat.serveurs.map((item) => `<li class="ligne">${marque(V.etatServeur(item) === 'inconnu' ? 'inconnu' : 'ok')}<a class="nom-projet" href="#/serveur/${item.id}" data-f="serveur-${item.id}">${item.nom}</a><span class="petit-texte adresse">${item.lieu}</span><span>${V.envsDe(item).length}</span><span class="petit-texte depuis">${item.etat === 'inconnu' ? `${item.libre}&nbsp;Go à ${heureCourte(item.depuis)}` : `${item.libre}&nbsp;Go`}</span>${mini(`serveur:${item.id}:cpu`)}</li>`).join('')}</ul>`,
      ],
    ],
  }
}
function pageActivite() {
  const etats = {
    'en-ligne': 'ok',
    remplacee: 'stop',
    refusee: 'att',
    panne: 'err',
    inconnu: 'inconnu',
  }
  const direct = V.envs()
    .filter((env) => env.deploiement && !enCours(env))
    .map((env) => ({
      env,
      minutes: 0,
      etat: env.deploiement.statut === 'refuse' ? 'refusee' : 'en-ligne',
      texte:
        env.deploiement.statut === 'refuse'
          ? `${env.deploiement.vers.version} refusée`
          : `${env.deploiement.vers.version} mise en ligne`,
      detail: env.deploiement.vers.message,
      auteur: 'vous',
    }))
  const liste = [...direct, ...V.etat.activite].slice(0, 40)
  const premier = liste[0]
  return {
    forme: 'court',
    titre: 'Activité',
    ton: 'lagon',
    dire: {
      cle: 'activite',
      html: dire({
        texte: `Dernier changement ${V.ilYA(premier.minutes)}.`,
        cause: `${premier.env ? `${nomEnv(premier.env)} : ` : ''}${premier.texte}.`,
      }),
    },
    suite: [
      [
        'activite',
        `<ul class="evenements">${liste.map((item) => `<li>${marque(etats[item.etat])}<span class="petit-texte">${V.ilYA(item.minutes)}</span><span><strong>${item.env ? `<a href="#/${cheminProjet(item.env)}">${nomEnv(item.env)}</a>` : `<a href="#/serveur/${item.serveur.id}">${item.serveur.nom}</a>`}</strong>, ${item.serveur ? 'ne donne plus de nouvelles' : item.texte}</span><span class="petit-texte">${item.detail}${item.auteur ? `, ${item.auteur}` : ''}</span></li>`).join('')}</ul>`,
      ],
    ],
  }
}
const pageAbsente = () => ({
  forme: 'court',
  titre: 'Introuvable',
  ton: 'encre',
  dire: {
    cle: 'absent',
    html: dire({
      texte: 'Cette page n’existe plus.',
      cause: 'Le projet a peut-être été renommé ou supprimé.',
      action: lienBtn('Retour à l’accueil', ''),
    }),
  },
  suite: [],
})

function pageActuelle() {
  const [genre, id, nomDeLEnv, onglet = ''] = route()
  if (!genre) return pageAccueil()
  if (genre === 'serveurs') return pageServeurs()
  if (genre === 'activite') return pageActivite()
  if (genre === 'serveur') return V.serveur(id) ? pageServeur(V.serveur(id)) : pageAbsente()
  const env = V.env(`${id}/${nomDeLEnv}`) ?? V.projet(id)?.envs[0]
  if (!env) return pageAbsente()
  return genre === 'deploiement'
    ? pageDeploiement(env)
    : pageProjet(env, onglet in ONGLETS ? onglet : '')
}
function bonneSituation(type) {
  const [genre, id] = route()
  const manqueServeur = genre === 'serveur' && !V.serveur(id)
  const manqueProjet = ['projet', 'deploiement'].includes(genre) && !V.projet(id)
  if (!manqueServeur && !manqueProjet) return true
  if (type === 'situation' && pageAffichee) {
    aller('')
    return false
  }
  const cible = manqueServeur || V.etat.situation === 'calme' ? 'quatre' : 'calme'
  if (V.etat.situation === cible) return true
  V.charger(cible)
  return false
}

function coque() {
  app.innerHTML = `<a class="btn saut" href="#contenu" data-saut>Aller au contenu</a><header class="barre"></header><main id="contenu"><section class="aplat"><div class="aplat-grille"><div id="dire"></div><div id="flanc"></div><div id="jauge"></div></div></section><div class="suite"></div></main><p class="sr" role="status" id="annonce"></p><div class="note" role="status"></div><dialog class="palette" aria-label="Que voulez-vous faire ?"></dialog><dialog class="confirmation" aria-labelledby="titre-confirmation"></dialog>`
}
function dessinerBarre() {
  const [genre = ''] = route()
  const lienServeur = plusieursServeurs()
    ? ['serveurs', 'Serveurs']
    : [`serveur/${V.etat.serveurs[0].id}`, 'Serveur']
  const courant = (vrai) => (vrai ? 'aria-current="page"' : '')
  const pause = document.documentElement.classList.contains('pause')
  un('.barre').innerHTML =
    `<a class="logo" href="#/" aria-label="Vercio, accueil">${logo()}</a><button type="button" class="commander" data-geste="palette" data-f="commander" aria-keyshortcuts="Control+K" aria-label="Que voulez-vous faire ?">${icone('search')}<span>Que voulez-vous faire ?</span><kbd>Ctrl K</kbd></button><nav aria-label="Principale"><a href="#/" ${courant(!genre)}>Accueil</a><a href="#/activite" ${courant(genre === 'activite')}>Activité</a><a href="#/${lienServeur[0]}" ${courant(genre.startsWith('serveur'))}>${lienServeur[1]}</a></nav><div class="compte"><button type="button" data-geste="compte" data-f="compte" aria-expanded="false" aria-label="Compte de Camille">CA</button><div class="menu" hidden><p class="petit-texte">Camille, administrateur</p><a class="seul-mobile" href="#/activite">${icone('activity')}Activité</a><a class="seul-mobile" href="#/${lienServeur[0]}">${icone('server')}${lienServeur[1]}</a><button type="button" data-geste="pause" aria-pressed="${pause}">${icone(pause ? 'play' : 'pause')}${pause ? 'Reprendre les animations' : 'Mettre les animations en pause'}</button></div></div>`
}
function poser(element, contenu, anime) {
  const cle = contenu?.cle ?? ''
  if (element.dataset.cle === cle) return false
  element.dataset.cle = cle
  element.innerHTML = contenu
    ? `<div class="${anime ? (element.id === 'flanc' ? 'fondu' : 'entre') : ''}">${contenu.html}</div>`
    : ''
  if (element.id === 'dire' || !element.firstElementChild) return true
  element.firstElementChild.style.position = 'static'
  return true
}
function verser(aplat, ton) {
  const cadre = aplat.getBoundingClientRect()
  const source = (
    tous('.jauge [data-etat="cours"] .bille', aplat).pop() ??
    tous('.jauge [data-etat="fini"] .bille', aplat).pop() ??
    un('[data-origine]', aplat)
  )?.getBoundingClientRect()
  const x = source ? source.left + source.width / 2 - cadre.left : cadre.width * 0.75
  const y = source ? source.top + source.height / 2 - cadre.top : cadre.height / 2
  const rayon = Math.hypot(Math.max(x, cadre.width - x), Math.max(y, cadre.height + 200 - y)) + 8
  tous('.nappe', aplat).forEach((element) => element.remove())
  const nappe = document.createElement('div')
  nappe.className = 'nappe'
  nappe.dataset.ton = ton
  Object.assign(nappe.style, {
    width: `${rayon * 2}px`,
    height: `${rayon * 2}px`,
    left: `${x - rayon}px`,
    top: `${y - rayon}px`,
  })
  aplat.prepend(nappe)
  const finir = () => {
    if (!nappe.isConnected) return
    aplat.dataset.fond = ton
    nappe.remove()
  }
  if (getComputedStyle(nappe).animationName === 'none') finir()
  else {
    nappe.addEventListener('animationend', finir)
    setTimeout(finir, 1200)
  }
}
let pageAffichee = null
let phraseAnnoncee = ''
const texteDe = (html) => {
  const modele = document.createElement('div')
  modele.innerHTML = html
  return un('h1', modele)?.textContent ?? ''
}
const annoncer = (texte) => {
  un('#annonce').textContent = texte
}
function noter(texte, simulation) {
  const note = un('.note')
  note.innerHTML = `<p class="${simulation ? 'simulation' : ''}">${texte}</p>`
  clearTimeout(noter.fin)
  noter.fin = setTimeout(() => (note.innerHTML = ''), 4000)
}
function rafraichir(direct = false) {
  const page = pageActuelle()
  const aplat = un('.aplat')
  const suite = un('.suite')
  const actif = document.activeElement
  const dansLaPage = actif !== document.body && un('main').contains(actif)
  const cleFocus = actif.dataset?.f
  const changeTon = aplat.dataset.ton !== page.ton
  if (direct) {
    tous('.nappe', aplat).forEach((element) => element.remove())
    aplat.dataset.fond = page.ton
    for (const element of tous('#dire, #flanc, #jauge')) element.dataset.cle = ' '
  } else if (changeTon) verser(aplat, page.ton)
  aplat.dataset.forme = page.forme
  aplat.dataset.ton = page.ton
  poser(un('#dire'), page.dire, !direct)
  poser(un('#flanc'), page.flanc, !direct)
  poser(un('#jauge'), page.jauge, !direct)
  const texte = texteDe(page.dire.html)
  if (!direct && texte !== phraseAnnoncee) annoncer(texte)
  phraseAnnoncee = texte
  if (direct)
    suite.innerHTML = page.suite.map(([cle]) => `<div data-section="${cle}"></div>`).join('')
  const cles = page.suite.map(([cle]) => cle)
  tous('[data-section]', suite)
    .filter((element) => !cles.includes(element.dataset.section))
    .forEach((element) => element.remove())
  page.suite.forEach(([cle, html], index) => {
    let section = un(`[data-section="${cle}"]`, suite)
    if (!section) {
      section = document.createElement('div')
      section.dataset.section = cle
      suite.insertBefore(section, suite.children[index] ?? null)
    }
    if (section.source !== html) {
      if (cle === 'tete-liste' && un('input', section) === actif) return
      section.source = html
      section.innerHTML = html
    }
  })
  document.title = `${page.titre ?? 'Accueil'} · Vercio`
  if (dansLaPage && !actif.isConnected)
    (
      tous('[data-f]', app).find((element) => element.dataset.f === cleFocus) ?? un('h1', aplat)
    )?.focus({ preventScroll: true })
  pageAffichee = page
  minuter()
  const console = un('#console')
  if (console && direct) console.scrollTop = console.scrollHeight
}
let horloge = 0
function minuter() {
  clearInterval(horloge)
  const element = un('[data-chrono]')
  const env = element && V.env(element.dataset.chrono)
  if (!env?.deploiement) return
  const ecrire = () => {
    const valeur = String(secondesDe(env.deploiement))
    const cible = un('[data-chrono]')
    if (cible && cible.textContent !== valeur) cible.textContent = valeur
    if (!enCours(env)) clearInterval(horloge)
  }
  ecrire()
  if (enCours(env)) horloge = setInterval(ecrire, 250)
}

function feter(nouvelle, ms = 7000) {
  victoire = nouvelle
  clearTimeout(fautSuite)
  fautSuite = setTimeout(() => {
    victoire = null
    rafraichir()
  }, ms)
}
function lancer(env, options = {}) {
  if (!env || enCours(env) || V.etatEnv(env) === 'inconnu') return
  victoire = null
  journalBrut = false
  depliages.delete('recit')
  if (enPanne(env)) {
    pannes.set(env.id, incidentDe(env)?.debut ?? 1)
    chaines.set(env.id, chaineCauses(env))
    cassees.add(`${env.id}:${V.enLigne(env).version}`)
  } else {
    pannes.delete(env.id)
    chaines.delete(env.id)
  }
  const resterIci = !route().length && (options.retour || V.etatEnv(env) === 'att')
  V.deployer(env, { ...options, echec: simulerEchec && !options.retour })
  if (!resterIci) aller(`deploiement/${env.id}`)
}
function conclure(env) {
  const essai = env.deploiement
  if (!essai || essai.conclu || !['reussi', 'refuse'].includes(essai.statut)) return
  essai.conclu = true
  if (essai.statut === 'reussi') {
    portsModifies(env).forEach(({ port }) => {
      port.internet = portsPrets.get(port)
      portsPrets.delete(port)
    })
    const repare = pannes.has(env.id)
    feter({
      cle: `victoire:${essai.debut}`,
      ton: 'lagon',
      texte: repare
        ? `${nomEnv(env)} répond à nouveau.`
        : `${nomEnv(env)} tourne en ${essai.vers.version}.`,
      cause: repare
        ? `${essai.vers.version} est de retour. La panne a duré ${depuis(pannes.get(env.id))}.`
        : `${essai.vers.version} a remplacé ${essai.avant.version} en ${essai.secondes}&nbsp;s.`,
      action: siteBtn('Ouvrir le site', env),
    })
  }
}
async function tester(machine) {
  if (tests.get(machine.id)?.etat === 'cours') return
  tests.set(machine.id, { etat: 'cours' })
  rafraichir()
  annoncer(`Test de la connexion à ${machine.nom}`)
  await new Promise((resolve) => setTimeout(resolve, 2200))
  if (V.serveur(machine.id) !== machine) return
  if (!serveurRevient) {
    tests.set(machine.id, { etat: 'echec', heure: new Date().toLocaleTimeString('fr-FR') })
    rafraichir()
    annoncer(`${machine.nom} ne répond toujours pas.`)
    return
  }
  tests.delete(machine.id)
  Object.assign(machine, {
    etat: 'ok',
    depuis: null,
    cpu: 18,
    mem: 36,
    cpuHist: machine.cpuHist.map(() => 14 + Math.random() * 8),
  })
  const envs = V.envsDe(machine)
  envs.forEach((env) =>
    env.conteneurs.forEach((item) =>
      Object.assign(item, {
        etat: 'ok',
        detail: 'En marche',
        cpu: 3,
        net: 40,
        netHist: item.netHist.map(() => 28 + Math.random() * 26),
      }),
    ),
  )
  feter({
    serveur: machine,
    cle: `retour:${machine.id}`,
    ton: 'lagon',
    texte: `${machine.nom} est de retour.`,
    cause: `${enumerer(envs.map(nomEnv))} ${envs.length > 1 ? 'répondent' : 'répond'}. Vercio reprend les mesures et les sauvegardes.`,
  })
  V.emettre('changement', envs[0])
}
async function nettoyer(machine) {
  const cle = `disque:${machine.id}`
  if (tests.has(cle)) return
  tests.set(cle, 'cours')
  rafraichir()
  await new Promise((resolve) => setTimeout(resolve, 2200))
  tests.delete(cle)
  machine.libre += 23
  noter('23 Go libérés')
  rafraichir()
}
function copier(texte, message) {
  navigator.clipboard?.writeText(texte).catch(() => {})
  noter(message)
}
function confirmer({ titre, texte, bouton, alors }) {
  const boite = un('.confirmation')
  boite.innerHTML = `<form method="dialog"><h2 id="titre-confirmation">${titre}</h2><p>${texte}</p><div class="gestes-bloc"><button class="btn" value="oui">${bouton}</button><button class="btn sur-page" value="non" autofocus>Annuler</button></div></form>`
  boite.returnValue = ''
  boite.onclose = () => {
    if (boite.returnValue === 'oui') alors()
  }
  boite.showModal()
}
async function relancerTout(env, action) {
  await Promise.all(env.conteneurs.map((item) => V.agir(item, action)))
}

const GESTES = {
  palette: () => ouvrirPalette(),
  compte: () => basculerMenu(),
  pause: () => {
    document.documentElement.classList.toggle('pause')
    dessinerBarre()
    un('[data-geste="compte"]').focus()
  },
  deployer: (id) => lancer(V.env(id)),
  revenir: (id) => lancer(V.env(id), { vers: versionSure(V.env(id)), retour: true }),
  reculer: (id, version) => {
    const env = V.env(id)
    const cible = env.deploiements.find((item) => item.version === version)
    confirmer({
      titre: `Revenir à ${version} ?`,
      texte: `${nomEnv(env)} quittera ${V.enLigne(env).version}. Environ ${dureePrevue(env)}&nbsp;s. Vos données ne changent pas.`,
      bouton: `Revenir à ${version}`,
      alors: () => lancer(env, { vers: cible, retour: true }),
    })
  },
  tester: (id) => tester(V.serveur(id)),
  nettoyer: (id) => {
    const machine = V.serveur(id)
    confirmer({
      titre: `Supprimer les images inutilisées de ${machine.nom} ?`,
      texte:
        '23&nbsp;Go seront libérés. Aucun projet n’utilise ces images : vos projets et vos données ne sont pas touchés. Pour revenir à une ancienne version, Vercio devra la télécharger à nouveau.',
      bouton: 'Supprimer les images',
      alors: () => nettoyer(machine),
    })
  },
  ecarter: (...parties) => {
    ecartes.add(parties.join(':'))
    rafraichir()
  },
  copier: (id) => {
    const env = V.env(id)
    copier(
      `${nomEnv(env)} ${env.deploiements[0].version} : ${env.deploiements[0].cause}`,
      'Erreur copiée',
    )
  },
  'copier-ssh': (id) => copier(`ssh root@${V.serveur(id).ip}`, 'Commande copiée'),
  redemarrer: async (id) => {
    const item = V.envs()
      .flatMap((env) => env.conteneurs)
      .find((candidat) => candidat.id === id)
    const casse = item.etat === 'err'
    if (item.etat === 'cours') return
    if (!casse) {
      confirmer({
        titre: `Redémarrer ${item.nom} ?`,
        texte: `Il ne répondra pas pendant quelques secondes. ${nomEnv(item.env)} peut afficher une erreur dans l’intervalle.`,
        bouton: 'Redémarrer',
        alors: () => V.agir(item, 'redemarrer').then(() => noter(`${item.nom} a redémarré`)),
      })
      return
    }
    const cle = `redemarrage:${id}`
    if (tests.get(cle) === 'cours') return
    tests.set(cle, 'cours')
    rafraichir()
    await new Promise((resolve) => setTimeout(resolve, 2400))
    tests.set(cle, 'echec')
    rafraichir()
  },
  relancer: (id) =>
    confirmer({
      titre: `Redémarrer ${nomEnv(V.env(id))} ?`,
      texte: 'Son adresse ne répondra pas pendant quelques secondes. Ses données ne changent pas.',
      bouton: 'Redémarrer',
      alors: () => relancerTout(V.env(id), 'redemarrer'),
    }),
  demarrer: (id) => relancerTout(V.env(id), 'demarrer'),
  arreter: (id) =>
    confirmer({
      titre: `Arrêter ${nomEnv(V.env(id))} ?`,
      texte: `${adresseDe(V.env(id))} ne répondra plus à personne, jusqu’à ce que vous le redémarriez. Ses données restent sur le serveur.`,
      bouton: 'Arrêter',
      alors: () => relancerTout(V.env(id), 'arreter'),
    }),
  sauvegarde: (index) => {
    sauvegardeChoisie = Number(index)
    rafraichir()
  },
  restaurer: (id) => {
    const env = V.env(id)
    const choisie = env.sauvegardes[sauvegardeChoisie]
    const jour = choisie.jours
      ? choisie.jours === 1
        ? 'd’hier'
        : `d’il y a ${choisie.jours} jours`
      : 'de cette nuit'
    confirmer({
      titre: `Restaurer la base ${jour} ?`,
      texte: `Tout ce qui a été enregistré dans ${nomEnv(env)} depuis ${choisie.heure} ${choisie.jours ? 'ce jour-là' : 'cette nuit'} sera remplacé. Vercio copie d’abord la base actuelle, pour pouvoir revenir.`,
      bouton: 'Restaurer',
      alors: () => noter(`${nomEnv(env)} : base restaurée`),
    })
  },
  port: (id, numero) => {
    const port = V.env(id)
      .conteneurs.flatMap((item) => item.ports)
      .find((candidat) => candidat.numero === Number(numero))
    if (portsPrets.has(port)) portsPrets.delete(port)
    else portsPrets.set(port, !port.internet)
    rafraichir()
    annoncer(
      portsPrets.has(port)
        ? `Port ${numero} : changement appliqué au prochain déploiement`
        : `Port ${numero} : changement annulé`,
    )
  },
  appliquer: (id) => lancer(V.env(id), { vers: V.enLigne(V.env(id)) }),
  brut: () => {
    journalBrut = !journalBrut
    rafraichir()
  },
  echec: () => {
    simulerEchec = !simulerEchec
    rafraichir()
  },
  revient: () => {
    serveurRevient = !serveurRevient
    rafraichir()
  },
}

function basculerMenu(ouvrir = un('.menu').hidden) {
  un('.menu').hidden = !ouvrir
  un('[data-geste="compte"]').setAttribute('aria-expanded', ouvrir)
}

function commandes() {
  const liste = []
  const actuelle = reponse()
  const vifs = V.envs().filter((env) => V.etatEnv(env) !== 'inconnu')
  if (actuelle.commande) {
    const geste = actuelle.action.match(/data-geste="([^"]+)"/)[1]
    liste.push({
      icone: 'corner-down-left',
      texte: actuelle.commande[0],
      detail: actuelle.commande[1],
      mots: 'conseil reparer revenir deployer',
      geste,
    })
  }
  for (const env of V.envs())
    liste.push({
      icone: 'box',
      texte: nomEnv(env),
      detail: plusieursServeurs() ? `Projet, sur ${env.serveur.nom}` : 'Projet',
      mots: 'ouvrir voir projet',
      chemin: cheminProjet(env),
    })
  for (const env of vifs)
    if (aVenir(env))
      liste.push({
        icone: 'rocket',
        texte: `Déployer ${nomEnv(env)} ${env.suivante.version}`,
        detail: env.suivante.message,
        mots: 'mettre a jour publier version',
        geste: `deployer:${env.id}`,
      })
  for (const env of vifs)
    liste.push({
      icone: 'scroll-text',
      texte: `Voir les logs de ${nomEnv(env)}`,
      detail: 'Journal',
      mots: 'journal erreurs log',
      chemin: cheminProjet(env, 'journal'),
    })
  for (const env of vifs)
    for (const item of env.conteneurs)
      for (const port of item.ports)
        liste.push({
          icone: port.internet ? 'globe' : 'lock',
          texte: `${port.internet ? 'Fermer' : 'Ouvrir'} le port ${port.numero} de ${nomEnv(env)}`,
          detail: port.internet ? 'Ouvert à Internet' : 'Fermé à Internet',
          mots: 'ouvrir fermer un port ports internet',
          chemin: cheminProjet(env, 'reglages'),
        })
  for (const env of vifs)
    if (env.sauvegardes.length)
      liste.push({
        icone: 'archive-restore',
        texte: `Restaurer ${nomEnv(env)}`,
        detail: 'Choisir une nuit',
        mots: 'sauvegarde base donnees restauration',
        chemin: cheminProjet(env, 'donnees'),
      })
  for (const env of vifs)
    liste.push({
      icone: 'undo-2',
      texte: `Revenir à une version de ${nomEnv(env)}`,
      detail: 'Versions',
      mots: 'retour arriere rollback ancienne',
      chemin: cheminProjet(env, 'versions'),
    })
  for (const machine of V.etat.serveurs)
    liste.push({
      icone: 'server',
      texte: machine.nom,
      detail: 'Serveur',
      mots: 'serveur machine disque hote',
      chemin: `serveur/${machine.id}`,
    })
  liste.push({
    icone: 'activity',
    texte: 'Voir l’activité',
    detail: 'Ce qui a changé',
    mots: 'historique',
    chemin: 'activite',
  })
  return liste
}
const SUGGESTIONS = ['rocket', 'scroll-text', 'globe', 'archive-restore', 'activity']
let resultats = []
let choisi = 0
function chercher(texte) {
  const vides = ['un', 'une', 'de', 'la', 'le', 'les', 'des', 'a', 'mon', 'ma']
  const mots = simple(texte)
    .split(/\s+/)
    .filter((mot) => mot && !vides.includes(mot))
  const liste = commandes()
  if (!mots.length)
    return [
      ...(liste[0].icone === 'corner-down-left' ? [liste[0]] : []),
      ...SUGGESTIONS.map((nom) =>
        liste.find((item) => item.icone === nom && item.geste !== liste[0].geste),
      ).filter(Boolean),
    ]
  return liste
    .map((item) => {
      const principal = simple(item.texte)
      const tout = `${principal} ${simple(item.detail)} ${item.mots}`
      const score = mots.every((mot) => tout.includes(mot))
        ? somme(
            mots.map((mot) => (principal.startsWith(mot) ? 3 : principal.includes(mot) ? 2 : 1)),
          ) - (item.texte.includes('préproduction') && !simple(texte).includes('pre') ? 0.5 : 0)
        : 0
      return { item, score }
    })
    .filter(({ score }) => score)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item)
    .filter(
      (item, index, tableau) =>
        tableau.findIndex((autre) => autre.geste && autre.geste === item.geste) === index ||
        !item.geste,
    )
    .slice(0, 14)
}
function dessinerResultats() {
  const champ = un('.palette input')
  un('.palette ul').innerHTML = resultats
    .map(
      (item, index) =>
        `<li role="option" id="option-${index}" aria-selected="${index === choisi}" data-option="${index}">${icone(item.icone)}<span>${item.texte}</span><small>${item.detail}</small></li>`,
    )
    .join('')
  un('.palette .rien').hidden = resultats.length > 0
  if (resultats.length) champ.setAttribute('aria-activedescendant', `option-${choisi}`)
  else champ.removeAttribute('aria-activedescendant')
  un(`#option-${choisi}`)?.scrollIntoView({ block: 'nearest' })
}
function ouvrirPalette() {
  const boite = un('.palette')
  if (boite.open) return
  boite.innerHTML = `<div class="palette-champ">${icone('search')}<input type="text" role="combobox" aria-expanded="true" aria-controls="options" aria-autocomplete="list" aria-label="Que voulez-vous faire ?" placeholder="Que voulez-vous faire ?" autocomplete="off" spellcheck="false"><kbd>Échap</kbd></div><ul id="options" role="listbox" aria-label="Commandes"></ul><p class="rien" role="status">Rien ne correspond. Essayez un nom de projet, ou «&nbsp;déployer&nbsp;», «&nbsp;logs&nbsp;», «&nbsp;port&nbsp;», «&nbsp;restaurer&nbsp;».</p>`
  resultats = chercher('')
  choisi = 0
  boite.showModal()
  dessinerResultats()
  un('input', boite).focus()
}
function executer(item) {
  if (!item) return
  un('.palette').close()
  if (item.chemin !== undefined) return aller(item.chemin)
  const [nom, ...valeurs] = item.geste.split(':')
  GESTES[nom](...valeurs)
}

document.addEventListener('click', (event) => {
  const saut = event.target.closest('[data-saut]')
  const site = event.target.closest('[data-site]')
  if (saut) {
    event.preventDefault()
    un('h1').focus()
    return
  }
  if (site) {
    event.preventDefault()
    noter(`Maquette : ${site.host} s’ouvrirait dans un nouvel onglet`, true)
    return
  }
  const option = event.target.closest('[data-option]')
  if (option) return executer(resultats[option.dataset.option])
  if (event.target.matches('dialog')) return event.target.close()
  const lienJournal = event.target.closest('[data-geste-lien]')
  if (lienJournal) serviceChoisi = lienJournal.dataset.gesteLien
  const bouton = event.target.closest('[data-geste]')
  if (!event.target.closest('.compte')) basculerMenu(false)
  if (!bouton || bouton.getAttribute('aria-disabled') === 'true') return
  const [nom, ...valeurs] = bouton.dataset.geste.split(':')
  GESTES[nom]?.(...valeurs)
})
document.addEventListener('mousemove', (event) => {
  const option = event.target.closest?.('[data-option]')
  if (!option || Number(option.dataset.option) === choisi) return
  choisi = Number(option.dataset.option)
  tous('[data-option]').forEach((element, index) =>
    element.setAttribute('aria-selected', index === choisi),
  )
  un('.palette input').setAttribute('aria-activedescendant', `option-${choisi}`)
})
document.addEventListener('input', (event) => {
  if (event.target.matches('[data-filtre]')) {
    filtre = event.target.value
    rafraichir()
    annoncer(
      V.pluriel(tous('[data-section="liste"] .ligne').length, 'projet trouvé', 'projets trouvés'),
    )
  }
  if (event.target.matches('.palette input')) {
    resultats = chercher(event.target.value)
    choisi = 0
    dessinerResultats()
  }
  if (event.target.matches('[data-journal]')) {
    serviceChoisi = event.target.value
    rafraichir()
    un('#console').scrollTop = un('#console').scrollHeight
  }
})
document.addEventListener(
  'toggle',
  (event) => {
    if (event.target.dataset?.depli) depliages.set(event.target.dataset.depli, event.target.open)
  },
  true,
)
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (un('.confirmation').open) return
    if (un('.palette').open) un('.palette').close()
    else ouvrirPalette()
    return
  }
  if (event.target.matches?.('.palette input')) {
    if (event.key === 'Enter') {
      event.preventDefault()
      executer(resultats[choisi])
    }
    const pas = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (pas && resultats.length) {
      event.preventDefault()
      choisi = (choisi + pas + resultats.length) % resultats.length
      dessinerResultats()
    }
    return
  }
  if (event.key === 'Escape' && !un('.menu').hidden) {
    basculerMenu(false)
    un('[data-geste="compte"]').focus()
  }
  const pas = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (pas && event.target.matches?.('.nom-projet, [data-filtre]')) {
    const noms = tous('.nom-projet').filter((element) => element.offsetParent)
    const suivant = noms[noms.indexOf(event.target) + pas]
    const cible = suivant ?? (pas < 0 ? un('[data-filtre]') : null)
    if (cible) {
      event.preventDefault()
      cible.focus()
    }
  }
})

function rendre(type, detail) {
  if (type === 'mesure') {
    vivre()
    const fenetre = un('#console')
    const env = fenetre && V.env(route().slice(1, 3).join('/'))
    if (!env || document.documentElement.classList.contains('pause')) return
    const vivants = env.conteneurs.filter((item) => item.etat === 'ok')
    if (!vivants.length) return
    const ligne = ligneJournal(vivants[Math.floor(Math.random() * vivants.length)])
    journalDe(env).push(ligne)
    if (!filtreJournal(ligne)) return
    const enBas = fenetre.scrollHeight - fenetre.scrollTop - fenetre.clientHeight < 40
    fenetre.insertAdjacentHTML('beforeend', htmlLigne(ligne).replace('<p>', '<p class="entre">'))
    if (enBas) fenetre.scrollTop = fenetre.scrollHeight
    return
  }
  if (type === 'deploiement') {
    rafraichir()
    avancer()
    return
  }
  if (type === 'changement') {
    if (detail) conclure(detail)
    rafraichir()
    avancer()
    return
  }
  if (type === 'situation') {
    ;[ecartes, cassees, tests, portsPrets, depliages, pannes, chaines, journaux].forEach(
      (memoire) => memoire.clear(),
    )
    clearTimeout(fautSuite)
    victoire = null
    filtre = ''
  }
  if (!un('.aplat')) coque()
  if (type === 'route') un('.palette').close()
  if (!bonneSituation(type)) return
  dessinerBarre()
  const surPlace = type === 'situation' && pageAffichee?.forme === 'accueil' && !route().length
  if (surPlace) {
    rafraichir()
    dessinerBarre()
    return
  }
  rafraichir(true)
  if (type === 'route') un('h1').focus({ preventScroll: true })
}

demarrerMaquette({
  titre: 'La veille',
  vues: {
    '': 'Accueil',
    'projet/boutique/production': 'Projet Boutique',
    'projet/api-meteo/production': 'Projet API météo',
    'projet/intranet/production': 'Projet à 12 services',
    'projet/newsletter/production': 'Projet Newsletter',
    'deploiement/boutique/production': 'Déploiement',
    'serveur/archives': 'Serveur injoignable',
    'projet/boutique/production/versions': 'Versions',
    'projet/boutique/production/journal': 'Journal',
    'projet/boutique/production/donnees': 'Données',
    'projet/boutique/production/reglages': 'Réglages',
    activite: 'Activité',
  },
  rendre,
})
document.title = 'La veille · maquette Vercio'
