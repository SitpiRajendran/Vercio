const V = (() => {
  const params = new URLSearchParams(location.search)
  const ecouteurs = new Set()
  const emettre = (type, detail) => ecouteurs.forEach((fn) => fn(type, detail))
  const JOUR = 1440
  let graine = 7
  const hasard = () => ((graine = (graine * 16807) % 2147483647) - 1) / 2147483646
  const entre = (a, b) => a + hasard() * (b - a)

  const SERVEURS = {
    atelier: ['Atelier', 'Paris', '51.15.20.11', 4, 16, 240, 131, 24, 41],
    francfort: ['Francfort', 'Francfort', '88.99.41.7', 8, 32, 480, 302, 37, 52],
    maison: ['Maison', 'Mini PC du bureau', '192.168.1.20', 4, 16, 500, 41, 12, 33],
    archives: ['Archives', 'Strasbourg', '141.94.8.63', 2, 4, 1000, 610, 0, 0],
    lyon: ['Lyon', 'Lyon', '185.31.40.2', 4, 8, 160, 88, 31, 58],
    recette: ['Recette', 'Paris', '51.15.20.40', 2, 8, 80, 37, 9, 44],
    video: ['Vidéo', 'Gravelines', '54.38.91.5', 16, 64, 2000, 1210, 63, 47],
    client: ['Client Morel', 'Nantes', '89.234.12.9', 4, 8, 160, 71, 18, 39],
    asso: ['Association', 'Roubaix', '51.75.6.18', 2, 4, 80, 29, 14, 61],
    labo: ['Labo', 'Mini PC du salon', '192.168.1.31', 4, 16, 250, 190, 5, 22],
  }

  const service = (nom, image, cpu, mem, net, reste = {}) => ({
    nom,
    image,
    cpu,
    mem,
    net,
    ports: [],
    utilise: [],
    ...reste,
  })
  const MODELES = {
    boutique: () => [
      service('web', 'registry.gitlab.com/atelier/boutique/web', 6, 88, 420, {
        ports: [[8080, true]],
        utilise: ['api'],
      }),
      service('api', 'registry.gitlab.com/atelier/boutique/api', 14, 212, 310, {
        utilise: ['db', 'cache'],
      }),
      service('worker', 'registry.gitlab.com/atelier/boutique/worker', 9, 140, 60, {
        utilise: ['db', 'cache'],
      }),
      service('db', 'postgres:17.6', 5, 340, 190),
      service('cache', 'redis:8', 1, 24, 90),
    ],
    blog: () => [
      service('web', 'ghcr.io/atelier/blog', 2, 96, 74, { ports: [[8082, true]], utilise: ['db'] }),
      service('db', 'mariadb:11.8', 1, 180, 22),
    ],
    'api-meteo': () => [
      service('api', 'ghcr.io/atelier/meteo-api', 7, 120, 160, { utilise: ['cache'] }),
      service('cache', 'redis:8', 1, 18, 110),
      service('passerelle', 'ghcr.io/atelier/meteo-passerelle', 3, 64, 230, {
        ports: [[8083, true]],
        utilise: ['api'],
      }),
    ],
    statistiques: () => [
      service('web', 'ghcr.io/umami-software/umami:3', 3, 150, 48, {
        ports: [[8085, true]],
        utilise: ['db'],
      }),
      service('db', 'postgres:17.6', 2, 210, 40),
    ],
    intranet: () => [
      service('web', 'registry.gitlab.com/atelier/intranet/web', 4, 90, 66, {
        ports: [[8086, true]],
        utilise: ['api', 'documents'],
      }),
      service('api', 'registry.gitlab.com/atelier/intranet/api', 8, 240, 88, {
        utilise: ['db', 'cache', 'annuaire'],
      }),
      service('documents', 'registry.gitlab.com/atelier/intranet/documents', 2, 130, 12, {
        utilise: ['db'],
      }),
      service('recherche', 'getmeili/meilisearch:1.20', 3, 310, 9),
      service('annuaire', 'registry.gitlab.com/atelier/intranet/annuaire', 1, 70, 6, {
        utilise: ['db'],
      }),
      service('courriel', 'registry.gitlab.com/atelier/intranet/courriel', 1, 48, 4, {
        utilise: ['files'],
      }),
      service('taches', 'registry.gitlab.com/atelier/intranet/taches', 2, 82, 3, {
        utilise: ['files', 'db'],
      }),
      service('files', 'rabbitmq:4', 2, 160, 8),
      service('sessions', 'memcached:1.6', 0, 16, 5),
      service('sondes', 'prom/prometheus:v3', 2, 190, 14),
      service('db', 'postgres:17.6', 3, 420, 52),
      service('cache', 'redis:8', 1, 30, 26),
    ],
    newsletter: () => [
      service('web', 'ghcr.io/atelier/newsletter', 1, 74, 8, { ports: [[8087, true]] }),
    ],
    simple: (port) => () => [
      service('web', 'ghcr.io/atelier/app', 3, 90, 40, { ports: [[port, true]], utilise: ['db'] }),
      service('db', 'postgres:17.6', 1, 150, 18),
    ],
  }

  const COMMITS = {
    boutique: [
      ['v3.8.0', 'c41e9a2', 'Paiement en trois fois', 'Inès'],
      ['v3.7.2', '8b02f71', 'Corrige le calcul des frais de port', 'Malo'],
      ['v3.7.1', '19ddc05', 'Photos produit plus légères', 'Inès'],
      ['v3.7.0', 'f3a6e18', 'Nouvelle page panier', 'Malo'],
      ['v3.6.4', '50c7b3e', 'Met à jour les dépendances', 'Inès'],
    ],
    'api-meteo': [
      ['v2.5.1', 'e70b1d4', 'Corrige le nom du cache', 'Malo'],
      ['v2.5.0', 'a92f6c8', 'Prévisions à dix jours', 'Malo'],
      ['v2.4.3', '3d18e55', 'Réponses compressées', 'Inès'],
      ['v2.4.2', '77ac0b9', 'Ajoute les alertes vent', 'Malo'],
    ],
    newsletter: [
      ['v1.3.1', '0fe28aa', 'Ajoute le module manquant', 'Inès'],
      ['v1.3.0', 'bd4410c', 'Modèle d’e-mail de janvier', 'Inès'],
      ['v1.2.9', '6612ef3', 'Lien de désinscription', 'Inès'],
    ],
  }
  const commitsDe = (id) =>
    COMMITS[id] ?? [
      ['v1.9.0', 'd20c4f7', 'Améliore la page d’accueil', 'Inès'],
      ['v1.8.2', '4be91a0', 'Met à jour les dépendances', 'Malo'],
      ['v1.8.1', '9a07d3c', 'Corrige l’affichage mobile', 'Inès'],
      ['v1.8.0', 'c5519ee', 'Nouvelle recherche', 'Malo'],
    ]

  const ICONES = {
    boutique: 'shopping-cart',
    blog: 'newspaper',
    'api-meteo': 'cloud-sun',
    statistiques: 'chart-column',
    intranet: 'users',
    newsletter: 'mail',
    photos: 'image',
    wiki: 'book-open',
    domotique: 'house',
    mediatheque: 'clapperboard',
    jeux: 'gamepad-2',
  }

  function creerEnv(projet, nom, serveur, il_y_a) {
    const commits = commitsDe(projet.id)
    const [suivante, ...anciennes] = commits
    let quand = il_y_a
    const deploiements = anciennes.map(([version, commit, message, auteur], index) => {
      const item = {
        version,
        commit,
        message,
        auteur,
        minutes: quand,
        etat: index ? 'remplacee' : 'en-ligne',
        duree: Math.round(entre(14, 48)),
      }
      quand += Math.round(entre(0.7, 5) * JOUR)
      return item
    })
    const services = (MODELES[projet.modele] ?? MODELES.simple(projet.port))()
    const base = services.some((item) => /postgres|mariadb/.test(item.image))
    const env = {
      id: `${projet.id}/${nom.normalize('NFD').replace(/[^\w]/g, '').toLowerCase()}`,
      projet,
      nom,
      serveur,
      suivante: {
        version: suivante[0],
        commit: suivante[1],
        message: suivante[2],
        auteur: suivante[3],
      },
      deploiements,
      incidents: [],
      sauvegardes: base
        ? Array.from({ length: 14 }, (_, index) => ({
            jours: 13 - index,
            heure: '03:00',
            mo: Math.round(118 + index * 4.6 + entre(-3, 3)),
            testee: index % 7 === 3,
            ok: true,
          }))
        : [],
      deploiement: null,
      conteneurs: [],
    }
    env.conteneurs = services.map((item) => ({
      ...item,
      id: `${env.id}/${item.nom}`,
      env,
      etat: 'ok',
      detail: 'En marche',
      ports: item.ports.map(([numero, internet]) => ({
        numero: nom === 'Production' ? numero : numero + 10,
        internet,
      })),
      cpuHist: Array.from({ length: 30 }, () => Math.max(0, item.cpu + entre(-2, 3))),
      netHist: Array.from({ length: 30 }, () => Math.max(0, item.net * entre(0.7, 1.3))),
    }))
    return env
  }

  const NOMS = {
    boutique: 'Boutique',
    blog: 'Blog',
    'api-meteo': 'API météo',
    statistiques: 'Statistiques',
    intranet: 'Intranet',
    newsletter: 'Newsletter',
    photos: 'Photos',
    wiki: 'Wiki',
    domotique: 'Domotique',
    mediatheque: 'Médiathèque',
  }
  const SUPPLEMENT = [
    'Réservations',
    'Devis',
    'Catalogue',
    'Portfolio',
    'Tchat',
    'Forum',
    'Agenda',
    'Recettes',
    'Annuaire',
    'Billetterie',
    'Podcasts',
    'Sondages',
    'Cartes',
    'Factures',
    'Formations',
    'Emplois',
    'Documentation',
    'Paie',
    'Météo marine',
    'Jeux',
  ]

  const PLANS = {
    calme: {
      serveurs: ['atelier'],
      projets: [
        [
          'boutique',
          [
            ['Production', 'atelier', 190],
            ['Préproduction', 'atelier', 95],
          ],
        ],
        ['blog', [['Production', 'atelier', 2900]]],
        ['api-meteo', [['Production', 'atelier', 4300]]],
        ['statistiques', [['Production', 'atelier', 9200]]],
        ['intranet', [['Production', 'atelier', 1500]]],
        ['newsletter', [['Production', 'atelier', 5200]]],
      ],
    },
    minimal: { serveurs: ['atelier'], projets: [['blog', [['Production', 'atelier', 2900]]]] },
    quatre: {
      serveurs: ['atelier', 'francfort', 'maison', 'archives'],
      projets: [
        [
          'boutique',
          [
            ['Production', 'francfort', 190],
            ['Préproduction', 'atelier', 95],
          ],
        ],
        ['api-meteo', [['Production', 'francfort', 4300]]],
        ['intranet', [['Production', 'atelier', 1500]]],
        ['blog', [['Production', 'atelier', 2900]]],
        ['newsletter', [['Production', 'francfort', 5200]]],
        ['domotique', [['Production', 'maison', 7100]]],
        ['photos', [['Production', 'maison', 12100]]],
        ['statistiques', [['Production', 'archives', 9200]]],
        ['mediatheque', [['Production', 'archives', 15800]]],
      ],
    },
  }
  PLANS.panne = PLANS.calme
  PLANS.dix = {
    serveurs: Object.keys(SERVEURS),
    projets: [
      ...PLANS.quatre.projets.map(([id, envs]) => [id, envs]),
      ...SUPPLEMENT.map((nom, index) => [
        `x${index}`,
        [['Production', Object.keys(SERVEURS)[4 + (index % 6)], 900 + index * 700]],
        nom,
      ]),
      ['wiki', [['Production', 'maison', 3300]]],
    ],
  }

  const etat = { situation: 'calme', serveurs: [], projets: [], activite: [] }

  function charger(situation) {
    graine = 7
    minuteries.splice(0).forEach(clearTimeout)
    const plan = PLANS[situation] ?? PLANS.calme
    etat.situation = PLANS[situation] ? situation : 'calme'
    etat.serveurs = plan.serveurs.map((id) => {
      const [nom, lieu, ip, coeurs, memoire, disque, libre, cpu, mem] = SERVEURS[id]
      return {
        id,
        nom,
        lieu,
        ip,
        coeurs,
        memoire,
        disque,
        libre,
        cpu,
        mem,
        docker: '29.1',
        etat: 'ok',
        depuis: null,
        cpuHist: Array.from({ length: 30 }, () => Math.max(1, cpu + entre(-6, 8))),
      }
    })
    etat.projets = plan.projets.map(([id, envs, nom], index) => {
      const projet = {
        id,
        nom: nom ?? NOMS[id],
        modele: id,
        port: 8100 + index,
        icone: ICONES[id] ?? 'globe',
        adresse: `${(nom ?? NOMS[id])
          .normalize('NFD')
          .replace(/[^\w ]/g, '')
          .replace(/ /g, '-')
          .toLowerCase()}.atelier-nord.fr`,
      }
      projet.envs = envs.map(([envNom, serveur, minutes]) =>
        creerEnv(
          projet,
          envNom,
          etat.serveurs.find((item) => item.id === serveur),
          minutes,
        ),
      )
      return projet
    })
    if (etat.situation === 'panne') mettreEnPanne()
    if (['quatre', 'dix'].includes(etat.situation)) {
      const archives = serveur('archives')
      Object.assign(archives, { etat: 'inconnu', depuis: 6 })
      envs()
        .filter((env) => env.serveur === archives)
        .forEach((env) =>
          env.conteneurs.forEach((item) =>
            Object.assign(item, { etat: 'inconnu', detail: 'Sans nouvelles', cpu: 0, net: 0 }),
          ),
        )
    }
    etat.activite = envs()
      .flatMap((env) =>
        env.deploiements.map((item) => ({
          env,
          minutes: item.minutes,
          etat: item.etat,
          texte:
            item.etat === 'refusee' ? `${item.version} refusée` : `${item.version} mise en ligne`,
          detail: item.message,
          auteur: item.auteur,
        })),
      )
      .concat(
        envs().flatMap((env) =>
          env.incidents.map((item) => ({
            env,
            minutes: item.debut,
            etat: 'panne',
            texte: `${item.service} ne répond plus`,
            detail: item.cause,
          })),
        ),
      )
      .concat(
        etat.serveurs
          .filter((item) => item.depuis)
          .map((item) => ({
            serveur: item,
            minutes: item.depuis,
            etat: 'inconnu',
            texte: `${item.nom} ne donne plus de nouvelles`,
            detail: 'Connexion refusée',
          })),
      )
      .sort((a, b) => a.minutes - b.minutes)
    emettre('situation')
  }

  function mettreEnPanne() {
    const meteo = projet('api-meteo').envs[0]
    meteo.deploiements[0].minutes = 12
    Object.assign(meteo.conteneurs[2], { etat: 'err', detail: 'Ne répond plus', cpu: 0, net: 0 })
    meteo.incidents.push({
      service: 'passerelle',
      debut: 4,
      fin: 0,
      cause: 'connect ECONNREFUSED cache-redis:6379',
    })
    const lettre = projet('newsletter').envs[0]
    lettre.deploiements = [
      {
        version: 'v1.3.0',
        commit: 'bd4410c',
        message: 'Modèle d’e-mail de janvier',
        auteur: 'Inès',
        minutes: 47,
        etat: 'refusee',
        duree: 9,
        cause: 'Cannot find module « mjml »',
      },
      {
        version: 'v1.2.9',
        commit: '6612ef3',
        message: 'Lien de désinscription',
        auteur: 'Inès',
        minutes: 5200,
        etat: 'en-ligne',
        duree: 16,
      },
      {
        version: 'v1.2.8',
        commit: '2ab9f40',
        message: 'Compte les ouvertures',
        auteur: 'Malo',
        minutes: 11800,
        etat: 'remplacee',
        duree: 18,
      },
    ]
  }

  const envs = () => etat.projets.flatMap((item) => item.envs)
  const projet = (id) => etat.projets.find((item) => item.id === id)
  const env = (id) => envs().find((item) => item.id === id)
  const serveur = (id) => etat.serveurs.find((item) => item.id === id)
  const envsDe = (item) => envs().filter((candidat) => candidat.serveur === item)
  const enLigne = (item) => item.deploiements.find((candidat) => candidat.etat === 'en-ligne')
  const GRAVITE = ['err', 'inconnu', 'cours', 'att', 'stop', 'ok']
  const pire = (etats) => GRAVITE.find((candidat) => etats.includes(candidat)) ?? 'stop'
  const etatEnv = (item) => {
    if (item.deploiement?.statut === 'en-cours') return 'cours'
    const etats = item.conteneurs.map((candidat) => candidat.etat)
    if (etats.includes('err') || etats.includes('inconnu')) return pire(etats)
    if (item.deploiements[0]?.etat === 'refusee') return 'att'
    return pire(etats)
  }
  const etatProjet = (item) => pire(item.envs.map(etatEnv))
  const etatServeur = (item) =>
    item.etat === 'inconnu' ? 'inconnu' : pire(envsDe(item).map(etatEnv).concat('ok'))

  function attention() {
    const liste = []
    for (const item of etat.serveurs.filter((candidat) => candidat.etat === 'inconnu')) {
      const touches = envsDe(item)
      liste.push({
        genre: 'serveur',
        etat: 'inconnu',
        serveur: item,
        minutes: item.depuis,
        titre: `${item.nom} ne donne plus de nouvelles`,
        cause: `Vercio n’arrive plus à joindre ce serveur. ${touches.length} projets y tournent peut-être encore : ${touches.map((candidat) => candidat.projet.nom).join(', ')}.`,
      })
    }
    for (const item of envs()) {
      for (const conteneur of item.conteneurs.filter((candidat) => candidat.etat === 'err')) {
        const incident = item.incidents.find((candidat) => !candidat.fin)
        liste.push({
          genre: 'panne',
          etat: 'err',
          env: item,
          conteneur,
          minutes: incident?.debut ?? 1,
          titre: `${item.projet.nom} ne répond plus`,
          cause: `Le service ${conteneur.nom} est tombé 8 minutes après la mise en ligne de ${enLigne(item).version}. Il cherche « cache-redis », qui n’existe pas.`,
          log: incident?.cause,
        })
      }
      const derniere = item.deploiements[0]
      if (derniere?.etat === 'refusee')
        liste.push({
          genre: 'refusee',
          etat: 'att',
          env: item,
          minutes: derniere.minutes,
          titre: `${item.projet.nom} est resté en ${enLigne(item).version}`,
          cause: `La version ${derniere.version} n’a pas démarré. Vercio a remis la précédente tout seul : le site n’a pas été coupé.`,
          log: derniere.cause,
        })
    }
    for (const item of etat.serveurs.filter(
      (candidat) => candidat.etat === 'ok' && candidat.libre / candidat.disque < 0.1,
    )) {
      liste.push({
        genre: 'disque',
        etat: 'att',
        serveur: item,
        minutes: 340,
        titre: `Le disque de ${item.nom} est presque plein`,
        cause: `${item.libre} Go libres sur ${item.disque}. 23 Go d’images inutilisées peuvent être supprimées sans risque.`,
      })
    }
    return liste
  }

  const minuteries = []
  const attendre = (ms) => new Promise((resolve) => minuteries.push(setTimeout(resolve, ms)))
  const heure = () => new Date().toLocaleTimeString('fr-FR')
  const ETAPES = ['Commit', 'Image', 'Démarrage', 'En ligne']

  async function deployer(cible, { echec = false, vers = cible.suivante, retour = false } = {}) {
    if (cible.deploiement?.statut === 'en-cours') return
    const avant = enLigne(cible)
    const suivis = cible.conteneurs.filter((item) => /atelier/.test(item.image))
    const essai = {
      avant,
      vers,
      retour,
      etape: 0,
      avance: 0,
      statut: 'en-cours',
      debut: Date.now(),
      secondes: 0,
      logs: [],
      services: Object.fromEntries(suivis.map((item) => [item.nom, 'attente'])),
    }
    cible.deploiement = essai
    const vivant = () => cible.deploiement === essai && env(cible.id) === cible
    const dire = (texte, ton = '') => {
      essai.logs.push({ heure: heure(), texte, ton, etape: Math.min(essai.etape, 3) })
      essai.secondes = Math.round((Date.now() - essai.debut) / 1000)
      if (vivant()) emettre('deploiement', cible)
    }
    const passer = async (etape, avance, ms) => {
      Object.assign(essai, { etape, avance })
      essai.secondes = Math.round((Date.now() - essai.debut) / 1000)
      emettre('deploiement', cible)
      await attendre(ms)
    }
    dire(
      retour
        ? `Retour à ${vers.version}`
        : `Commit ${vers.commit} reçu, image construite par la CI`,
    )
    await passer(0, 1, 900)
    dire('Fichier Compose valide')
    if (!retour) {
      await passer(1, 0.05, 500)
      for (const [index, item] of suivis.entries()) {
        essai.services[item.nom] = 'image'
        dire(`${item.nom} : téléchargement de ${vers.version}`)
        await passer(1, (index + 1) / suivis.length, 900)
      }
    }
    dire(`Démarrage de ${vers.version} à côté de ${avant.version}`)
    for (const [index, item] of suivis.entries()) {
      essai.services[item.nom] = 'demarre'
      item.etat = 'cours'
      await passer(2, (index + 0.4) / suivis.length, 1000)
      if (echec && index === suivis.length - 1) {
        essai.services[item.nom] = 'echec'
        essai.statut = 'retour'
        dire(`${item.nom} s’est arrêté au démarrage (code 1) : Cannot find module « mjml »`, 'err')
        await passer(2, 1, 1500)
        suivis.forEach((candidat) => Object.assign(candidat, { etat: 'ok', detail: 'En marche' }))
        dire(`Retour automatique à ${avant.version}`)
        await attendre(1300)
        cible.deploiements.unshift({
          ...vers,
          minutes: 0,
          etat: 'refusee',
          duree: essai.secondes,
          cause: 'Cannot find module « mjml »',
        })
        essai.statut = 'refuse'
        dire(`${avant.version} est en ligne.`, 'ok')
        emettre('changement', cible)
        return
      }
      essai.services[item.nom] = 'ok'
      Object.assign(item, { etat: 'ok', detail: 'En marche' }, item.net ? {} : { cpu: 3, net: 230 })
      dire(`${item.nom} : contrôle de santé réussi`, 'ok')
      await passer(2, (index + 1) / suivis.length, 500)
    }
    await passer(3, 1, 700)
    avant.etat = 'remplacee'
    cible.deploiements.unshift({ ...vers, minutes: 0, etat: 'en-ligne', duree: essai.secondes })
    cible.incidents.forEach((item) => {
      if (!item.fin) item.fin = 0.1
    })
    cible.conteneurs.forEach((item) => {
      if (item.etat === 'err')
        Object.assign(item, { etat: 'ok', detail: 'En marche', cpu: 3, net: 230 })
    })
    essai.statut = 'reussi'
    dire(`${vers.version} est en ligne`, 'ok')
    emettre('changement', cible)
  }

  async function agir(conteneur, action) {
    if (action === 'arreter')
      Object.assign(conteneur, { etat: 'stop', detail: 'Arrêté', cpu: 0, net: 0 })
    else {
      const casse = conteneur.etat === 'err'
      Object.assign(conteneur, { etat: 'cours', detail: 'Démarrage' })
      emettre('changement', conteneur.env)
      await attendre(2200)
      Object.assign(
        conteneur,
        casse
          ? { etat: 'err', detail: 'Ne répond plus' }
          : { etat: 'ok', detail: 'En marche', cpu: 3, net: 40 },
      )
    }
    emettre('changement', conteneur.env)
  }

  function basculerPort(port) {
    port.internet = !port.internet
    emettre(
      'changement',
      envs().find((item) => item.conteneurs.some((candidat) => candidat.ports.includes(port))),
    )
  }

  function battre() {
    if (document.hidden) return
    for (const item of etat.serveurs.filter((candidat) => candidat.etat === 'ok')) {
      item.cpuHist = [
        ...item.cpuHist.slice(1),
        Math.min(96, Math.max(2, item.cpu + (Math.random() - 0.45) * 14)),
      ]
    }
    for (const conteneur of envs().flatMap((item) => item.conteneurs)) {
      const vit = conteneur.etat === 'ok'
      conteneur.cpuHist = [
        ...conteneur.cpuHist.slice(1),
        vit ? Math.max(0, conteneur.cpu + (Math.random() - 0.45) * 5) : 0,
      ]
      conteneur.netHist = [
        ...conteneur.netHist.slice(1),
        vit ? conteneur.net * (0.6 + Math.random() * 0.9) : 0,
      ]
    }
    emettre('mesure')
  }

  const ilYA = (minutes) => {
    if (minutes < 1) return 'à l’instant'
    if (minutes < 60) return `il y a ${Math.round(minutes)} min`
    if (minutes < JOUR) return `il y a ${Math.round(minutes / 60)} h`
    const jours = Math.round(minutes / JOUR)
    return jours === 1 ? 'hier' : `il y a ${jours} jours`
  }
  const debit = (ko) =>
    ko >= 1000 ? `${(ko / 1000).toFixed(1).replace('.', ',')} Mo/s` : `${Math.round(ko)} Ko/s`
  const pluriel = (n, mot, plusieurs = `${mot}s`) => `${n} ${n > 1 ? plusieurs : mot}`
  const dernier = (liste) => liste[liste.length - 1]

  return {
    params,
    etat,
    ETAPES,
    charger,
    sur: (fn) => (ecouteurs.add(fn), () => ecouteurs.delete(fn)),
    emettre,
    envs,
    env,
    projet,
    serveur,
    envsDe,
    enLigne,
    etatEnv,
    etatProjet,
    etatServeur,
    attention,
    deployer,
    agir,
    basculerPort,
    battre,
    ilYA,
    debit,
    pluriel,
    dernier,
  }
})()
