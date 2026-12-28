const un = (selecteur, racine = document) => racine.querySelector(selecteur)
const tous = (selecteur, racine = document) => [...racine.querySelectorAll(selecteur)]
const pluriel = (n, mot, plusieurs = `${mot}s`) => `${n} ${n > 1 ? plusieurs : mot}`
const TYPES = { feat: 'Nouveauté', fix: 'Correctif', env: 'Réglage' }
const HORS_MAQUETTE = {
  hote: ['Hôte', 'server', 'Processeurs, mémoire, disques, conteneurs hors Vercio et nettoyage.'],
  parametres: [
    'Paramètres',
    'settings',
    'Comptes, connexions Git, registres, notifications et sauvegardes de Vercio.',
  ],
  nouveau: ['Nouveau projet', 'plus', 'Choix du dépôt, du fichier Compose et des images.'],
  variables: ['Variables', 'key-round', 'Ce que reçoit chaque service, avec les secrets masqués.'],
  sauvegardes: ['Sauvegardes', 'database-backup', 'Dates, tailles et restauration.'],
  reglages: [
    'Paramètres',
    'settings',
    'Adresse, environnements, dépôt, fichier Compose, webhooks et suppression.',
  ],
}
const ONGLETS = [
  ['', 'Vue d’ensemble'],
  ['logs', 'Logs'],
  ['deploiements', 'Déploiements'],
  ['variables', 'Variables'],
  ['sauvegardes', 'Sauvegardes'],
  ['reglages', 'Paramètres'],
]

const ouverts = new Set()
const filtres = {
  service: '',
  recherche: '',
  erreurs: false,
  sante: false,
  brut: false,
  pause: false,
}
const filtresNeufs = { ...filtres }
let feuille = null

const ilYA = (minutes) => {
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return `il y a ${minutes} min`
  if (minutes < 1440) return `il y a ${Math.round(minutes / 60)} h`
  if (minutes < 14 * 1440)
    return minutes < 2880 ? 'hier' : `il y a ${Math.round(minutes / 1440)} jours`
  if (minutes < 60 * 1440) return `il y a ${Math.round(minutes / 10080)} semaines`
  return `il y a ${Math.round(minutes / 43200)} mois`
}
const heure = (quand) => new Date(quand).toLocaleTimeString('fr-FR')
const avatar = (p, taille = '') =>
  `<span class="avatar ${taille}" style="--teinte:${p.teinte}">${icone(p.icone)}</span>`
const empreinte = (sha) =>
  `<button type="button" class="sha" data-copier="${sha}" aria-label="Copier le commit ${sha}">${sha}</button>`
const meta = (commit, date = commit.quand) =>
  `<span class="meta">${empreinte(commit.sha)}<span>${TYPES[commit.type]}</span><span>${commit.auteur}</span><span>${ilYA(date)}</span></span>`
const adresse = (p) =>
  p.adresse
    ? `<a class="btn sur-page petit" href="#/" data-factice="Ouvre https://${p.adresse}">${icone('external-link')}Ouvrir</a>`
    : ''
const dernierDeploiement = (p) =>
  p.deploiements.find((item) => item.issue === 'ok' && item.sha === p.enLigne)
const enLigne = (p) => V.commitDe(p, p.enLigne)
const precedent = (p) => p.commits[p.commits.findIndex((item) => item.sha === p.enLigne) + 1]
const servicesTombes = (p) => p.services.filter((item) => item.etat === 'err')
const etiquetteLigne = (p) =>
  p.panne
    ? '<span class="en-ligne en-panne">En panne</span>'
    : '<span class="en-ligne">En ligne</span>'
const libelleEtat = (p) => {
  const etat = V.etatDe(p)
  if (etat === 'err') return `${servicesTombes(p)[0].nom} ne répond plus`
  if (etat === 'cours') return 'Déploiement en cours'
  if (etat === 'att') return p.refuse ? 'Dernier commit refusé' : 'Base de données injoignable'
  return 'En ligne'
}

const barreLaterale = (chemin) => {
  const liens = [
    ['', 'layout-grid', 'Projets'],
    ['activite', 'history', 'Activité'],
    ['carte', 'network', 'Carte et ports'],
    ['hote', 'server', 'Hôte'],
  ]
  const courant = (cible) => (chemin.join('/') === cible ? ' aria-current="page"' : '')
  return `<a class="marque-vercio" href="#/" aria-label="Vercio, accueil">${logo()}</a>
<button type="button" class="chercher" data-palette>${icone('search')}<span>Rechercher</span><kbd>Ctrl K</kbd></button>
<nav aria-label="Principale"><ul class="liens">${liens.map(([cible, dessin, nom]) => `<li><a href="#/${cible}"${courant(cible)}>${icone(dessin)}${nom}</a></li>`).join('')}</ul></nav>
<nav class="nav-projets" aria-label="Projets"><h2>Projets<a href="#/nouveau" aria-label="Nouveau projet">${icone('plus')}</a></h2><ul class="liens">${V.etat.projets
    .map((p) => {
      const attente = V.enAttente(p).length
      const etat = V.etatDe(p)
      return `<li><a href="#/projet/${p.slug}"${chemin[0] === 'projet' && chemin[1] === p.slug ? ' aria-current="page"' : ''}>${avatar(p, 'mini')}<span class="nom">${p.nom}</span>${attente && etat !== 'cours' ? `<span class="compte" title="${pluriel(attente, 'commit prêt', 'commits prêts')}">${attente}<span class="sr"> ${attente > 1 ? 'commits prêts' : 'commit prêt'} à déployer</span></span>` : ''}${marque(etat)}<span class="sr">${libelleEtat(p)}</span></a></li>`
    })
    .join('')}</ul></nav>
<div class="pied"><ul class="liens"><li><a href="#/parametres"${courant('parametres')}>${icone('settings')}Paramètres</a></li></ul><p class="compte-utilisateur"><span class="avatar mini rond">C</span>Camille<span class="petit-texte">Administration</span></p></div>`
}

const fil = (p, { avant = 1, apres = 0 } = {}) => {
  const suivi = V.etat.deploiements[p.slug]
  const position = p.commits.findIndex((item) => item.sha === p.enLigne)
  const depart = Math.max(0, position - avant)
  const visibles = p.commits.slice(depart, position + 1 + apres)
  return `<ol class="fil" data-fil="${p.slug}">${visibles
    .map((commit, i) => {
      const rang = depart + i - position
      const refuse = p.refuse?.sha === commit.sha
      const arrive = !suivi?.fini && suivi?.sha === commit.sha
      const role = arrive
        ? 'arrive'
        : refuse
          ? 'refuse'
          : rang < 0
            ? 'attente'
            : rang === 0
              ? 'ligne'
              : 'passe'
      return `<li data-role="${role}"${rang === 0 && p.panne ? ' data-panne' : ''} data-sha="${commit.sha}"><span class="cran" aria-hidden="true"></span><div><p class="message">${commit.texte}</p>${meta(commit)}</div>${rang === 0 ? etiquetteLigne(p) : refuse ? '<span class="etiquette-refus">Refusé</span>' : ''}</li>`
    })
    .join('')}</ol>`
}

const jaugeEtapes = (suivi) =>
  `<ol class="etapes">${V.ETAPES.map((nom, i) => {
    const etat =
      suivi.fini && !suivi.echec
        ? 'fait'
        : i < suivi.etape
          ? 'fait'
          : i === suivi.etape
            ? suivi.fini
              ? 'rate'
              : 'cours'
            : 'attend'
    return `<li data-etat="${etat}"${etat === 'cours' ? ' aria-current="step"' : ''}><span class="piste" aria-hidden="true"></span>${nom}</li>`
  }).join('')}</ol>`

const phrase = () => {
  const tombes = V.etat.projets.filter((p) => V.etatDe(p) === 'err')
  const refuses = V.etat.projets.filter((p) => p.refuse)
  const prets = V.etat.projets.filter((p) => V.enAttente(p).length)
  const conteneurs = V.etat.projets
    .flatMap((p) => p.services)
    .filter((item) => item.etat === 'ok').length
  if (tombes.length) {
    const [p] = tombes
    if (!p.alias)
      return [
        'La base de données ne répond plus.',
        `${V.dependants().length} projets en dépendent.`,
      ]
    return [`${p.nom} ne répond plus.`, `Les ${V.etat.projets.length - 1} autres projets tournent.`]
  }
  if (refuses.length)
    return [
      `Tout tourne, un commit a été refusé.`,
      `${refuses[0].nom} est resté sur le commit d’avant.`,
    ]
  return [
    'Tout tourne.',
    `${V.etat.projets.length} projets, ${conteneurs} conteneurs en marche. ${prets.length ? `${pluriel(prets.length, 'projet a', 'projets ont')} du nouveau à mettre en ligne.` : 'Rien à déployer.'}`,
  ]
}

const alerte = (p) => {
  if (p.panne && !p.alias) {
    return `<section class="alerte" data-etat="err"><div><h2>${marque('err')}postgres s’est arrêté il y a ${p.panne.quand} min</h2>
<p>Le serveur a manqué de mémoire et l’a coupé (code 137). Les données sont sur le disque : redémarrer ne les efface pas.</p>
<ul class="touches">${V.dependants()
      .map(
        (item) => `<li><a href="#/projet/${item.slug}">${avatar(item, 'mini')}${item.nom}</a></li>`,
      )
      .join('')}</ul></div>
<div class="gestes"><button type="button" class="btn" data-base>${icone('rotate-cw')}Redémarrer postgres</button><a class="btn doux" href="#/projet/${p.slug}/logs">Lire les logs</a></div></section>`
  }
  if (p.panne) {
    const cible = precedent(p)
    return `<section class="alerte" data-etat="err"><div><h2>${marque('err')}${p.panne.service} s’est arrêté 2 min après la mise en ligne</h2>
<p>${p.panne.cause} Commit en ligne : « ${enLigne(p).texte} ».</p><pre class="citation" tabindex="0" aria-label="Dernière erreur">${p.panne.ligne}</pre>
<p class="remede">Le commit d’avant, « ${cible.texte} », a tourné 3 semaines.</p></div>
<div class="gestes"><button type="button" class="btn lagon" data-deployer="${p.slug}" data-sha="${cible.sha}">${icone('undo-2')}Revenir à ce commit</button><a class="btn doux" href="#/projet/${p.slug}/logs">Lire les logs</a></div></section>`
  }
  if (p.refuse) {
    const commit = V.commitDe(p, p.refuse.sha)
    return `<section class="alerte" data-etat="att"><div><h2>${marque('att')}« ${commit.texte} » n’a pas démarré</h2>
<p>Vercio a remis « ${enLigne(p).texte} » ${ilYA(p.refuse.quand)}, et le site répond.</p><pre class="citation" tabindex="0" aria-label="Dernière erreur">${p.refuse.ligne}</pre></div>
<div class="gestes"><button type="button" class="btn doux" data-deployer="${p.slug}" data-sha="${commit.sha}">${icone('rotate-cw')}Réessayer</button><a class="btn doux" href="#/projet/${p.slug}/deploiements">Voir l’historique</a></div></section>`
  }
  return ''
}

const carteDeploiement = (p) => {
  const suivi = V.etat.deploiements[p.slug]
  const entete = `<header><a class="qui" href="#/projet/${p.slug}">${avatar(p)}<span>${p.nom}</span></a>`
  if (suivi && !suivi.fini) {
    return `<article class="pret" data-carte="${p.slug}">${entete}${statut('cours', 'Déploiement')}</header>${fil(p, { avant: 3 })}<footer>${jaugeEtapes(suivi)}<button type="button" class="btn doux petit" data-suivre="${p.slug}">Suivre</button></footer></article>`
  }
  const attente = V.enAttente(p)
  if (!attente.length)
    return `<article class="pret fini" data-carte="${p.slug}">${entete}${statut('ok', 'En ligne à l’instant')}</header>${fil(p, { avant: 3, apres: Math.max(1, suivi.montee) })}<footer>${adresse(p)}<a class="btn doux petit" href="#/projet/${p.slug}/logs">${icone('scroll-text')}Logs</a></footer></article>`
  return `<article class="pret" data-carte="${p.slug}">${entete}<span class="petit-texte">${p.branche}</span></header>${fil(p, { avant: 3 })}<footer><button type="button" class="btn lagon" data-deployer="${p.slug}" data-sha="${attente[0].sha}">${icone('rocket')}${attente.length > 1 ? `Déployer les ${attente.length} commits` : 'Déployer'}</button></footer></article>`
}

const ligneService = (p, item) =>
  `<li class="service"><span class="etat-service">${marque(item.etat)}<span class="sr">${LIBELLES[item.etat]}</span></span><span class="nom-service">${item.nom}</span><span class="port">${item.port ? `<span class="pilule-port mono">:${item.port}</span>` : ''}</span><span class="mesures" data-mesure="${p.slug}/${item.nom}">${mesure(item)}</span><span class="actions"><a class="btn doux petit" href="#/projet/${p.slug}/logs" data-service="${item.nom}">${icone('scroll-text')}Logs</a><button type="button" class="btn doux petit rond" aria-label="Terminal de ${item.nom}" data-factice="Ouvre un terminal dans ${item.nom}">${icone('square-terminal')}</button></span></li>`
const mesure = (item) => (item.etat === 'ok' ? `${item.cpu} % · ${item.memoire} Mo` : 'arrêté')

const ligneProjet = (p) => {
  const commit = enLigne(p)
  const ouvert = ouverts.has(p.slug)
  const etat = V.etatDe(p)
  return `<li class="projet" data-projet="${p.slug}"><div class="rang"><a class="qui" href="#/projet/${p.slug}">${avatar(p)}<span><b>${p.nom}</b>${statut(etat, libelleEtat(p))}</span></a>
<div class="version">${commit ? `<p class="message">${commit.texte}</p><span class="meta">${empreinte(commit.sha)}<span>${ilYA(dernierDeploiement(p)?.quand ?? commit.quand)}</span>${p.fige ? `<span class="fige">${icone('lock')}Figé</span>` : ''}</span>` : `<p class="message mono">${p.image}</p><span class="meta"><span>Utilisée par ${V.dependants().length} projets</span></span>`}</div>
<div class="actions">${adresse(p)}<a class="btn sur-page petit" href="#/projet/${p.slug}/logs">${icone('scroll-text')}Logs</a><button type="button" class="btn sur-page petit deplier" aria-expanded="${ouvert}" aria-controls="services-${p.slug}" data-deplier="${p.slug}">${pluriel(p.services.length, 'service')}${icone('chevron-down')}</button></div></div>
<ul class="services" id="services-${p.slug}"${ouvert ? '' : ' hidden'}>${p.services.map((item) => ligneService(p, item)).join('')}</ul></li>`
}

const accueil = () => {
  const [titre, suite] = phrase()
  const alertes = V.etat.projets.map(alerte).join('')
  const baseTombee = V.projet('base-de-donnees').panne
  const cartes = V.etat.projets.filter(
    (p) =>
      !baseTombee &&
      !p.panne &&
      (V.enAttente(p).length ||
        (V.etat.deploiements[p.slug] && !V.etat.deploiements[p.slug].echec)),
  )
  return `<header class="tete-page"><div><h1 tabindex="-1">${titre}</h1><p class="sous-titre">${suite}</p></div><a class="btn sur-page" href="#/nouveau">${icone('plus')}Nouveau projet</a></header>
${alertes}
${cartes.length ? `<section aria-labelledby="t-prets"><h2 id="t-prets">Prêt à mettre en ligne</h2><div class="prets">${cartes.map(carteDeploiement).join('')}</div></section>` : ''}
<section aria-labelledby="t-projets"><h2 id="t-projets">Projets</h2><ul class="projets">${V.etat.projets.map(ligneProjet).join('')}</ul></section>
<p class="serveur">${icone('server')}<span>2 processeurs, 3,8 Go de mémoire</span><span>11,2 Go libres sur 23,1 Go</span><a class="lien" href="#/hote">Détails de l’hôte</a></p>`
}

const enteteProjet = (p, onglet) => {
  const etat = V.etatDe(p)
  return `<header class="tete-projet">${avatar(p, 'grand')}<div><h1 tabindex="-1">${p.nom}</h1><p>${statut(etat, libelleEtat(p))}${p.adresse ? `<a class="lien" href="#/projet/${p.slug}" data-factice="Ouvre https://${p.adresse}">${p.adresse}</a>` : `<span class="petit-texte mono">${p.image}</span>`}</p></div>
<div class="actions">${p.commits.length ? `<button type="button" class="btn sur-page" data-deployer="${p.slug}">${icone('rocket')}Choisir un commit</button>` : ''}<details class="menu"><summary class="btn sur-page rond" aria-label="Autres actions">${icone('ellipsis')}</summary><ul>${[
    ['refresh-ccw', 'Redéployer le même commit'],
    ['rotate-cw', 'Redémarrer'],
    ['square', 'Arrêter…'],
  ]
    .map(
      ([dessin, nom]) =>
        `<li><button type="button" data-factice="${nom} : non joué dans la maquette">${icone(dessin)}${nom}</button></li>`,
    )
    .join('')}</ul></details></div></header>
<nav class="onglets" aria-label="${p.nom}">${ONGLETS.map(([cle, nom]) => `<a href="#/projet/${p.slug}${cle ? `/${cle}` : ''}"${cle === onglet ? ' aria-current="page"' : ''}>${nom}</a>`).join('')}</nav>`
}

const chemin = (p) => {
  if (!p.alias)
    return `<ul class="abonnes">${V.dependants()
      .map(
        (item) =>
          `<li><a href="#/projet/${item.slug}">${avatar(item, 'mini')}${item.nom}</a><span class="mono">${item.alias}</span></li>`,
      )
      .join('')}</ul>`
  const [devant, derriere] = p.services
  const baseTombee = V.projet('base-de-donnees').services[0].etat === 'err'
  const pas = (etat, titre, detail) =>
    `<li>${marque(etat)}<span><b>${titre}</b><span class="petit-texte">${detail}</span></span></li>`
  return `<ol class="chemin">${pas('ok', p.adresse, `par votre proxy, port ${devant.port}`)}${pas(devant.etat, devant.nom, `port ${devant.port}, ouvert à Internet`)}${pas(derriere.etat, derriere.nom, 'joignable seulement par le projet')}${pas(baseTombee ? 'err' : 'ok', 'postgres', `de Base de données, sous le nom <span class="mono">${p.alias}</span>`)}</ol>`
}

const lignesVisibles = (p, options) =>
  p.journal.filter((ligne) => {
    if (ligne.genre === 'mise') return true
    if (!options.sante && ligne.genre === 'sante') return false
    if (options.erreurs && ligne.niveau !== 'erreur') return false
    if (options.service && ligne.service !== options.service) return false
    return (
      !options.recherche ||
      `${ligne.service} ${ligne.url ?? ''} ${ligne.statut ?? ''} ${ligne.texte ?? ''} ${ligne.id}`
        .toLowerCase()
        .includes(options.recherche.toLowerCase())
    )
  })
const jsonBrut = (ligne) =>
  ligne.genre === 'texte'
    ? ligne.texte
    : JSON.stringify({
        level: ligne.niveau === 'erreur' ? 50 : 30,
        time: ligne.quand,
        reqId: ligne.id,
        req: { method: ligne.methode, url: ligne.url },
        res: { statusCode: ligne.statut },
        responseTime: Number(ligne.ms.toFixed(2)),
        msg: 'request completed',
      })
const htmlLigne = (p, ligne, options = filtresNeufs) => {
  if (ligne.genre === 'mise')
    return `<li class="mise"><span>${heure(ligne.quand)}</span><b>${V.commitDe(p, ligne.sha).texte}</b><span>mis en ligne</span></li>`
  const contenu =
    options.brut || ligne.genre === 'texte'
      ? `<span class="texte">${jsonBrut(ligne)}</span>`
      : `<span class="texte"><span class="methode">${ligne.methode}</span> ${ligne.url}</span><span class="code">${ligne.statut}</span><span class="duree">${Math.max(1, Math.round(ligne.ms))} ms</span>`
  return `<li data-niveau="${ligne.niveau}" data-ligne="${ligne.id}"><time>${heure(ligne.quand)}</time><span class="de">${ligne.service}</span>${contenu}</li>`
}

const vueEnsemble = (p) => {
  const commit = enLigne(p)
  const suivi = V.etat.deploiements[p.slug]
  const attente = V.enAttente(p)
  const recent = dernierDeploiement(p)
  const versions = commit
    ? `<section class="bloc version-en-ligne"><h2>${suivi && !suivi.fini ? 'Déploiement en cours' : attente.length ? pluriel(attente.length, 'commit prêt', 'commits prêts') : p.panne ? 'Derniers commits' : 'En ligne'}</h2>${fil(p, { avant: 3, apres: attente.length ? 1 : 3 })}
${suivi && !suivi.fini ? `<div class="pied-bloc">${jaugeEtapes(suivi)}<button type="button" class="btn doux petit" data-suivre="${p.slug}">Suivre</button></div>` : `<div class="pied-bloc">${attente.length && !p.panne ? `<button type="button" class="btn lagon" data-deployer="${p.slug}" data-sha="${attente[0].sha}">${icone('rocket')}${attente.length > 1 ? `Déployer les ${attente.length} commits` : 'Déployer'}</button>` : ''}<span class="petit-texte">Dernière mise en ligne ${ilYA(recent.quand)}, par ${recent.par}, en ${recent.duree} s.${p.fige ? ' Projet figé : les nouveaux commits ne sont pas proposés.' : ''}</span></div>`}</section>`
    : `<section class="bloc"><h2>Image en marche</h2><p class="message mono">${p.image}</p><p class="petit-texte">Démarrée ${ilYA(p.depuis)}. Cette image vient de Docker Hub : elle n’a pas de commit.</p></section>`
  const derniers = lignesVisibles(p, filtresNeufs).slice(-7)
  return `${alerte(p)}<div class="deux"><div class="colonne">${versions}
<section class="bloc"><h2>Services</h2><ul class="services">${p.services.map((item) => ligneService(p, item)).join('')}</ul></section></div>
<div class="colonne"><section class="bloc"><h2>${p.alias ? 'Du visiteur à la base' : 'Projets reliés'}</h2>${chemin(p)}</section></div></div>
<section class="apercu-logs"><header><h2>Derniers logs</h2><a class="btn sur-page petit" href="#/projet/${p.slug}/logs">Tous les logs</a></header><ol class="console" data-apercu="${p.slug}">${derniers.map((ligne) => htmlLigne(p, ligne)).join('')}</ol></section>`
}

const compteSante = (p) => {
  const verifs = p.journal.filter((ligne) => ligne.genre === 'sante')
  return verifs.length
    ? `${verifs.length} vérifications de santé réussies, ${filtres.sante ? 'affichées' : 'masquées'}`
    : ''
}
const vueLogs = (p) => {
  const erreurs = p.journal.filter((ligne) => ligne.niveau === 'erreur').length
  const bascule = (cle, nom) =>
    `<button type="button" class="bascule" role="switch" aria-checked="${filtres[cle]}" data-filtre="${cle}"><span class="glissiere" aria-hidden="true"></span>${nom}</button>`
  return `<div class="outils"><div class="choix" role="group" aria-label="Service">${['', ...p.services.map((item) => item.nom)].map((nom) => `<button type="button" aria-pressed="${filtres.service === nom}" data-filtre-service="${nom}">${nom || 'Tous'}</button>`).join('')}</div>
<label class="champ">${icone('search')}<span class="sr">Chercher dans les logs</span><input type="search" placeholder="Adresse, code, message…" data-recherche></label>
<button type="button" class="btn sur-page" data-filtre="pause" aria-pressed="${filtres.pause}">${icone(filtres.pause ? 'play' : 'pause')}${filtres.pause ? 'Reprendre' : 'Pause'}</button><button type="button" class="btn sur-page rond" aria-label="Télécharger les logs" data-factice="Télécharge les logs">${icone('download')}</button></div>
<div class="outils second">${bascule('erreurs', `Erreurs seulement (${erreurs})`)}${bascule('sante', 'Vérifications de santé')}${bascule('brut', 'Texte brut')}<span class="petit-texte" data-sante>${compteSante(p)}</span></div>
<div class="cadre-console"><ol class="console grande" tabindex="0" aria-label="Logs de ${p.nom}" data-console="${p.slug}">${contenuConsole(p)}</ol></div>`
}
const contenuConsole = (p) => {
  const lignes = lignesVisibles(p, filtres)
  const utiles = lignes.filter((ligne) => ligne.genre !== 'mise')
  return utiles.length
    ? lignes.map((ligne) => htmlLigne(p, ligne, filtres)).join('')
    : '<li class="vide">Aucune ligne ne correspond. Retirez un filtre pour en voir plus.</li>'
}

const vueDeploiements = (p) => {
  if (!p.commits.length)
    return `<section class="bloc"><h2>Aucun commit</h2><p>Ce projet utilise l’image <span class="mono">${p.image}</span>, écrite dans le fichier Compose.</p></section>`
  const attente = V.enAttente(p)
  const dejaVu = p.deploiements.findIndex((item) => item.sha === p.enLigne && item.issue === 'ok')
  return `${attente.length ? `<section class="bloc calme"><h2>${pluriel(attente.length, 'commit prêt', 'commits prêts')}</h2>${fil(p, { avant: 3 })}<div class="pied-bloc"><button type="button" class="btn lagon" data-deployer="${p.slug}" data-sha="${attente[0].sha}">${icone('rocket')}Déployer</button></div></section>` : ''}
<section aria-labelledby="t-histoire"><h2 id="t-histoire">Mises en ligne</h2><ol class="histoire">${p.deploiements
    .map((item, i) => {
      const commit = item.sha && V.commitDe(p, item.sha)
      const actuel = i === dejaVu
      return `<li data-issue="${item.issue}">${marque(item.issue === 'echec' ? 'err' : actuel ? V.etatDe(p) : 'stop')}<div><p class="message">${commit ? commit.texte : 'Images fixes, sans commit'}</p>${item.raison ? `<p class="raison">${item.raison}</p>` : ''}<span class="meta">${commit ? empreinte(commit.sha) + `<span>${TYPES[commit.type]}</span>` : ''}<span>${item.par}, ${ilYA(item.quand)}</span><span>${item.duree} s</span>${item.fois ? `<span>déployé ${item.fois} fois</span>` : ''}</span></div>${actuel ? etiquetteLigne(p) : item.issue === 'ok' && commit && commit.sha !== p.enLigne ? `<button type="button" class="btn sur-page petit" data-deployer="${p.slug}" data-sha="${commit.sha}">${icone('undo-2')}Revenir à ce commit</button>` : `<button type="button" class="btn sur-page petit" data-factice="Ouvre le journal de ce déploiement">${icone('scroll-text')}Journal</button>`}</li>`
    })
    .join('')}</ol></section>`
}

const carte = () => {
  const [base, ...clients] = V.etat.projets
  const tombee = base.services[0].etat === 'err'
  return `<header class="tete-page"><div><h1 tabindex="-1">Carte et ports</h1><p class="sous-titre">5 ports sont ouverts à Internet. Tous les projets passent par la même base.</p></div></header>
<div class="plan"><div class="titres" aria-hidden="true"><span>Internet</span><span>Projet</span><span>Base partagée</span></div><ul class="routes">${clients
    .map(
      (p) =>
        `<li><span class="pilule-port mono">:${p.services[0].port}</span><span class="trait" aria-hidden="true"></span><a class="route" href="#/projet/${p.slug}">${avatar(p)}<b>${p.nom}</b><span class="pastilles">${p.services.map((item) => `<span>${marque(item.etat)}${item.nom}</span>`).join('<span class="vers" aria-hidden="true"></span>')}</span></a><span class="trait" aria-hidden="true"></span><span class="alias mono">${p.alias}</span></li>`,
    )
    .join(
      '',
    )}</ul><a class="base-partagee" href="#/projet/${base.slug}" data-etat="${tombee ? 'err' : 'ok'}">${avatar(base, 'grand')}<b>postgres</b><span>${base.nom}</span>${statut(tombee ? 'err' : 'ok', tombee ? 'Ne répond plus' : 'En ligne')}<span class="petit-texte">Fermée à Internet. Si elle s’arrête, les 5 projets ne répondent plus.</span></a></div>
<p class="note">${icone('triangle-alert')}<span>Docker ouvre ces ports même si le pare-feu du serveur les bloque. Derrière un proxy, publiez-les plutôt sur <span class="mono">127.0.0.1</span>.</span></p>`
}

const activite = () => {
  const tout = V.etat.projets
    .flatMap((p) => p.deploiements.map((item) => ({ p, item })))
    .sort((a, b) => a.item.quand - b.item.quand)
  const groupes = [
    ['Cette semaine', 0, 7 * 1440],
    ['Ce mois-ci', 7 * 1440, 31 * 1440],
    ['Plus ancien', 31 * 1440, Infinity],
  ]
  return `<header class="tete-page"><div><h1 tabindex="-1">Activité</h1><p class="sous-titre">Ce qui a changé, tous projets confondus.</p></div></header>${groupes
    .map(([titre, de, a]) => [titre, tout.filter(({ item }) => item.quand >= de && item.quand < a)])
    .filter(([, lignes]) => lignes.length)
    .map(
      ([titre, lignes]) =>
        `<section><h2>${titre}</h2><ol class="histoire">${lignes.map(({ p, item }) => `<li data-issue="${item.issue}">${avatar(p)}<div><p class="message">${item.sha ? V.commitDe(p, item.sha).texte : 'Images fixes, sans commit'}</p>${item.raison ? `<p class="raison">${item.raison}</p>` : ''}<span class="meta"><span>${p.nom}</span>${item.sha ? empreinte(item.sha) : ''}<span>${item.par}, ${ilYA(item.quand)}</span></span></div>${item.issue === 'echec' ? statut('err', 'Échec') : ''}</li>`).join('')}</ol></section>`,
    )
    .join('')}`
}

const horsMaquette = (cle, titre = true) => {
  const [nom, dessin, texte] = HORS_MAQUETTE[cle]
  return `${titre ? `<header class="tete-page"><div><h1 tabindex="-1">${nom}</h1></div></header>` : ''}<section class="bloc hors">${icone(dessin)}<div><h2>Écran non dessiné</h2><p>${texte} Le contenu actuel est gardé, avec ce style.</p></div></section>`
}

const page = () => {
  const [lieu, slug, onglet = ''] = route()
  if (!lieu) return accueil()
  if (lieu === 'carte') return carte()
  if (lieu === 'activite') return activite()
  if (lieu === 'projet' && V.projet(slug)) {
    const p = V.projet(slug)
    const contenu = { '': vueEnsemble, logs: vueLogs, deploiements: vueDeploiements }[onglet]
    return enteteProjet(p, onglet) + (contenu ? contenu(p) : horsMaquette(onglet, false))
  }
  return HORS_MAQUETTE[lieu] ? horsMaquette(lieu) : accueil()
}

const reduit = () =>
  document.documentElement.classList.contains('reduit') ||
  matchMedia('(prefers-reduced-motion: reduce)').matches
const reperes = () =>
  new Map(
    tous('.fil').map((liste) => [
      liste.dataset.fil,
      new Map(tous('li', liste).map((li) => [li.dataset.sha, li.offsetTop])).set(
        'pastille',
        un('.en-ligne', liste)?.parentElement.offsetTop,
      ),
    ]),
  )
const glisserPastille = (avant, slug) => {
  if (reduit()) return
  for (const liste of tous('.fil')) {
    const ancien = avant.get(liste.dataset.fil)
    const pastille = un('.en-ligne', liste)
    if (liste.dataset.fil !== slug || !ancien || !pastille) continue
    const ecart = ancien.get('pastille') - pastille.parentElement.offsetTop
    if (ecart)
      pastille.animate([{ transform: `translateY(${ecart}px)` }, { transform: 'none' }], {
        duration: 700,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      })
  }
}

const ouvrirFeuille = (slug, sha) => {
  const p = V.projet(slug)
  feuille = {
    slug,
    sha: sha ?? V.enAttente(p)[0]?.sha ?? p.enLigne,
    etape: V.etat.deploiements[slug] && !V.etat.deploiements[slug].fini ? 'suivi' : 'choix',
  }
  dessinerFeuille()
  if (!un('.feuille').open) un('.feuille').showModal()
}

const feuilleChoix = (p) => {
  const position = p.commits.findIndex((item) => item.sha === p.enLigne)
  const choisi = p.commits.findIndex((item) => item.sha === feuille.sha)
  const ecart = position - choisi
  const resume =
    ecart > 0
      ? `${pluriel(ecart, 'commit sera mis', 'commits seront mis')} en ligne.`
      : ecart < 0
        ? `${pluriel(-ecart, 'commit plus récent sera retiré', 'commits plus récents seront retirés')}. La base de données ne revient pas en arrière.`
        : 'Ce commit est déjà en ligne. Utile après un changement de variables.'
  const bouton =
    ecart > 0
      ? ['rocket', 'Déployer ce commit']
      : ecart < 0
        ? ['undo-2', 'Revenir à ce commit']
        : ['refresh-ccw', 'Redéployer']
  return `<header><h2 tabindex="-1">Quel commit mettre en ligne ?</h2><p class="petit-texte">${p.nom}, branche ${p.branche}</p></header>
<fieldset class="choix-commit"><legend class="sr">Commits de la branche ${p.branche}</legend>${p.commits
    .slice(0, 5)
    .map(
      (commit, i) =>
        `<label data-inclus="${i >= choisi && i < position}"><input type="radio" name="commit" value="${commit.sha}"${commit.sha === feuille.sha ? ' checked' : ''}><span class="cran" aria-hidden="true"></span><span><span class="message">${commit.texte}</span><span class="meta"><span class="mono">${commit.sha}</span><span>${TYPES[commit.type]}</span><span>${commit.auteur}, ${ilYA(commit.quand)}</span></span></span>${commit.sha === p.enLigne ? etiquetteLigne(p) : commit.sha === p.refuse?.sha ? '<span class="etiquette-refus">Refusé</span>' : ''}</label>`,
    )
    .join('')}</fieldset>
<footer><p><b>${resume}</b> Environ ${dernierDeploiement(p)?.duree ?? 25} s, avec une courte coupure.${p.panne ? '' : ' Si le site ne répond pas ensuite, Vercio remet le commit actuel.'}</p><div class="gestes"><button type="button" class="btn lagon" data-lancer>${icone(bouton[0])}${bouton[1]}</button><button type="button" class="btn doux" data-fermer>Annuler</button></div></footer>`
}

const feuilleSuivi = (p) => {
  const suivi = V.etat.deploiements[p.slug]
  const commit = V.commitDe(p, suivi.sha)
  const titre = !suivi.fini
    ? commit.texte
    : suivi.echec
      ? 'Ce commit n’a pas démarré'
      : 'C’est en ligne'
  const texte = !suivi.fini
    ? `Vous pouvez fermer ce panneau, le déploiement continue.`
    : suivi.echec
      ? `« ${commit.texte} » n’a pas répondu. Vercio a remis « ${enLigne(p).texte} », et le site répond.`
      : `${commit.texte}.`
  return `<header><p class="petit-texte">${p.nom}</p><h2 tabindex="-1">${titre}</h2><p>${texte}</p></header>${jaugeEtapes(suivi)}
<ol class="console suivi" tabindex="0" aria-label="Journal du déploiement">${suivi.lignes.map((ligne) => `<li${/Error|ne répond pas/.test(ligne) ? ' data-niveau="erreur"' : ''}><span class="texte">${ligne}</span></li>`).join('')}</ol>
<footer><div class="gestes">${suivi.fini ? `${suivi.echec ? '' : adresse(p).replace('sur-page petit', '')}<a class="btn doux" href="#/projet/${p.slug}/logs" data-fermer>${icone('scroll-text')}Lire les logs</a>` : ''}<button type="button" class="btn doux" data-fermer>Fermer</button></div></footer>`
}

const dessinerFeuille = () => {
  if (!feuille) return
  const p = V.projet(feuille.slug)
  un('.feuille').innerHTML = feuille.etape === 'choix' ? feuilleChoix(p) : feuilleSuivi(p)
  const journal = un('.feuille .console')
  if (journal) journal.scrollTop = journal.scrollHeight
}

const resultatsPalette = (texte) => {
  const actions = V.etat.projets.flatMap((p) => [
    ...(V.enAttente(p).length
      ? [
          {
            p,
            dessin: 'rocket',
            nom: `Déployer ${p.nom}`,
            detail: V.enAttente(p)[0].texte,
            deployer: p.slug,
          },
        ]
      : []),
    {
      p,
      dessin: 'scroll-text',
      nom: `Logs de ${p.nom}`,
      detail: '',
      vers: `projet/${p.slug}/logs`,
    },
    { p, dessin: p.icone, nom: p.nom, detail: p.adresse ?? p.image, vers: `projet/${p.slug}` },
  ])
  const normaliser = (chaine) => chaine.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const poids = { rocket: 0, 'scroll-text': 1 }
  return actions
    .filter((item) => normaliser(`${item.nom} ${item.detail}`).includes(normaliser(texte)))
    .sort((a, b) => (poids[a.dessin] ?? 2) - (poids[b.dessin] ?? 2))
    .slice(0, 8)
}
const dessinerPalette = () => {
  const lignes = resultatsPalette(un('.palette input').value)
  un('.palette ul').innerHTML = lignes.length
    ? lignes
        .map(
          (item) =>
            `<li><button type="button" ${item.deployer ? `data-deployer="${item.deployer}"` : `data-aller="${item.vers}"`}>${icone(item.dessin)}<b>${item.nom}</b><span class="petit-texte">${item.detail}</span></button></li>`,
        )
        .join('')
    : '<li class="petit-texte vide">Aucun résultat.</li>'
}
const ouvrirPalette = () => {
  un('.palette input').value = ''
  dessinerPalette()
  un('.palette').showModal()
}

let minuteurAnnonce
const annoncer = (texte) => {
  const bulle = un('.annonce')
  bulle.textContent = texte
  bulle.dataset.visible = ''
  clearTimeout(minuteurAnnonce)
  minuteurAnnonce = setTimeout(() => delete bulle.dataset.visible, 3200)
}

const enBas = (liste) => liste.scrollHeight - liste.scrollTop - liste.clientHeight < 40
const descendre = () => {
  const liste = un('.console.grande')
  if (liste) liste.scrollTop = liste.scrollHeight
}
const cleFocus = (element) => {
  const attribut = [...(element?.attributes ?? [])].find(
    ({ name }) => name.startsWith('data-') || name === 'href',
  )
  return attribut && `${element.localName}[${attribut.name}="${CSS.escape(attribut.value)}"]`
}
const dessiner = () => {
  const focus = cleFocus(document.activeElement)
  un('.laterale').innerHTML = barreLaterale(route())
  un('main').innerHTML = page()
  descendre()
  const recherche = un('[data-recherche]')
  if (recherche) recherche.value = filtres.recherche
  if (focus && !un('dialog[open]')) un(focus)?.focus({ preventScroll: true })
}

const rendre = (type, detail) => {
  if (!un('.laterale')) {
    un('#app').innerHTML =
      `<a class="saut btn" href="#contenu" data-saut>Aller au contenu</a><header class="barre-mobile"><a href="#/" aria-label="Vercio, accueil">${logo()}</a><button type="button" class="btn sur-page rond" aria-label="Menu" aria-expanded="false" data-menu>${icone('menu')}</button></header><aside class="laterale"></aside><main id="contenu"></main>
<dialog class="feuille" aria-label="Déploiement"></dialog><dialog class="palette" aria-label="Recherche"><label class="champ">${icone('search')}<span class="sr">Rechercher</span><input type="search" placeholder="Projet, logs, déploiement…"></label><ul></ul></dialog><p class="annonce" role="status"></p>`
    un('.palette input').addEventListener('input', dessinerPalette)
    un('.feuille').addEventListener('close', () => (feuille = null))
  }
  if (type === 'battement') {
    for (const p of V.etat.projets)
      for (const item of p.services)
        tous(`[data-mesure="${p.slug}/${item.nom}"]`).forEach(
          (cellule) => (cellule.textContent = mesure(item)),
        )
    const liste = un('[data-console], [data-apercu]')
    const slug = liste?.dataset.console ?? liste?.dataset.apercu
    if (!liste || !detail[slug] || (liste.dataset.console && filtres.pause)) return
    const p = V.projet(slug)
    const options = liste.dataset.console ? filtres : filtresNeufs
    const suivre = enBas(liste)
    const lignes = lignesVisibles({ journal: detail[slug] }, options)
    if (lignes.length) un('.vide', liste)?.remove()
    for (const ligne of lignes)
      liste.insertAdjacentHTML(
        'beforeend',
        htmlLigne(p, ligne, options).replace('<li ', '<li class="entre" '),
      )
    if (liste.dataset.apercu) while (liste.children.length > 7) liste.firstElementChild.remove()
    else if (suivre) liste.scrollTop = liste.scrollHeight
    const sante = un('[data-sante]')
    if (sante) sante.textContent = compteSante(p)
    return
  }
  if (type === 'situation') {
    ouverts.clear()
    if (un('.feuille').open) un('.feuille').close()
  }
  if (type === 'route') {
    Object.assign(filtres, filtresNeufs, { service: filtres.prochain ?? '', prochain: undefined })
    un('.palette').close()
    document.body.classList.remove('menu-ouvert')
  }
  const avant = reperes()
  dessiner()
  if (type === 'changement') {
    glisserPastille(avant, detail)
    const suivi = V.etat.deploiements[detail]
    if (suivi?.fini)
      annoncer(
        suivi.echec
          ? `${V.projet(detail).nom} : commit refusé, l’ancien a été remis`
          : `${V.projet(detail).nom} : en ligne`,
      )
  }
  if ((type === 'changement' || type === 'deploiement') && feuille?.slug === detail)
    dessinerFeuille()
  if (type === 'route') un('h1')?.focus({ preventScroll: true })
}

document.addEventListener('click', (event) => {
  const cible = event.target.closest(
    '[data-copier], [data-factice], [data-deployer], [data-suivre], [data-deplier], [data-palette], [data-aller], [data-lancer], [data-fermer], [data-base], [data-filtre], [data-filtre-service], [data-service], [data-menu], [data-saut], [data-ligne]',
  )
  if (event.target.matches('dialog')) return event.target.close()
  if (!cible) return
  const { dataset } = cible
  if ('factice' in dataset) {
    event.preventDefault()
    cible.closest('.menu')?.removeAttribute('open')
    annoncer(dataset.factice)
  }
  if ('copier' in dataset) {
    navigator.clipboard?.writeText(dataset.copier).catch(() => {})
    annoncer(`${dataset.copier} copié`)
  }
  if ('deployer' in dataset) {
    un('.palette').close()
    ouvrirFeuille(dataset.deployer, dataset.sha)
  }
  if ('suivre' in dataset) ouvrirFeuille(dataset.suivre)
  if ('deplier' in dataset) {
    const slug = dataset.deplier
    ouverts.has(slug) ? ouverts.delete(slug) : ouverts.add(slug)
    cible.setAttribute('aria-expanded', ouverts.has(slug))
    un(`#services-${slug}`).hidden = !ouverts.has(slug)
  }
  if ('palette' in dataset) ouvrirPalette()
  if ('aller' in dataset) {
    un('.palette').close()
    aller(dataset.aller)
  }
  if ('lancer' in dataset) {
    feuille.etape = 'suivi'
    V.deployer(feuille.slug, feuille.sha)
    un('.feuille h2').focus()
  }
  if ('fermer' in dataset) un('.feuille').close()
  if ('base' in dataset) V.redemarrerBase()
  if ('service' in dataset) filtres.prochain = dataset.service
  if ('filtre' in dataset) {
    filtres[dataset.filtre] = !filtres[dataset.filtre]
    dessiner()
  }
  if ('filtreService' in dataset) {
    filtres.service = dataset.filtreService
    dessiner()
  }
  if ('menu' in dataset)
    cible.setAttribute('aria-expanded', document.body.classList.toggle('menu-ouvert'))
  if ('saut' in dataset) {
    event.preventDefault()
    un('h1').focus()
  }
  if ('ligne' in dataset && !filtres.brut && !getSelection().toString()) {
    const suite = cible.nextElementSibling
    if (suite?.classList.contains('detail')) suite.remove()
    else {
      const p = V.projet(route()[1])
      const ligne = p.journal.find((item) => item.id === dataset.ligne)
      if (ligne.genre !== 'texte')
        cible.insertAdjacentHTML('afterend', `<li class="detail">${jsonBrut(ligne)}</li>`)
    }
  }
})
document.addEventListener('input', ({ target }) => {
  if (!target.matches('[data-recherche]')) return
  filtres.recherche = target.value
  un('.console.grande').innerHTML = contenuConsole(V.projet(route()[1]))
  descendre()
})
document.addEventListener('change', ({ target }) => {
  if (target.name !== 'commit') return
  feuille.sha = target.value
  dessinerFeuille()
  un('.feuille input:checked').focus()
})
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
    event.preventDefault()
    if (!un('dialog[open]')) ouvrirPalette()
  }
  if (event.key === 'Escape') tous('.menu[open]').forEach((menu) => menu.removeAttribute('open'))
  const boutons = tous('.palette[open] li button')
  if (!boutons.length) return
  if (event.key === 'Enter' && event.target.matches('.palette input')) boutons[0].click()
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const suivant = boutons.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1)
    ;(boutons[suivant] ?? un('.palette input')).focus()
  }
})

demarrerMaquette({
  titre: 'La veille, version concrète',
  theme: 'sombre',
  situations: {
    commits: 'Des commits à déployer',
    calme: 'Tout va bien',
    panne: 'Un service en erreur',
    refuse: 'Un commit refusé',
    base: 'Base partagée en panne',
  },
  vues: {
    '': 'Accueil',
    'projet/pilotage': 'Projet',
    'projet/pilotage/logs': 'Logs',
    'projet/pilotage/deploiements': 'Déploiements',
    'projet/base-de-donnees': 'Projet sans commit',
    carte: 'Carte et ports',
    activite: 'Activité',
  },
  rendre,
})
