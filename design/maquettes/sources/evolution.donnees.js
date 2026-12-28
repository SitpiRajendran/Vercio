const V = (() => {
  const params = new URLSearchParams(location.search)
  const abonnes = []
  const emettre = (type, detail) => abonnes.forEach((abonne) => abonne(type, detail))
  const MIN = 1
  const H = 60
  const J = 24 * H
  const SEM = 7 * J

  const commit = (sha, type, texte, auteur, quand) => ({ sha, type, texte, auteur, quand })
  const mise = (sha, quand, duree, reste = {}) => ({
    sha,
    quand,
    duree,
    issue: 'ok',
    par: 'Camille',
    ...reste,
  })
  const service = (nom, memoire, port = null) => ({ nom, memoire, port, cpu: 0, etat: 'ok' })

  const MODELES = () => [
    {
      slug: 'base-de-donnees',
      nom: 'Base de données',
      icone: 'database',
      teinte: '#2f4a57',
      image: 'postgres:18',
      depuis: 9 * SEM,
      services: [service('postgres', 51)],
      commits: [],
      deploiements: [],
    },
    {
      slug: 'comptes',
      nom: 'Comptes',
      icone: 'wallet',
      teinte: '#1f7a45',
      adresse: 'comptes.exemple.fr',
      depot: 'atelier/comptes',
      branche: 'prod',
      alias: 'comptes-db',
      enLigne: 'c03b7e1',
      services: [service('frontend', 67, 5000), service('backend', 109)],
      commits: [
        commit('c03b7e1', 'feat', 'Afficher le solde prévu en fin de mois', 'Camille', 9 * SEM),
        commit('71fd2a9', 'fix', 'Garder les filtres quand on change de mois', 'Noé', 10 * SEM),
      ],
      deploiements: [mise('c03b7e1', 9 * SEM, 24), mise('71fd2a9', 10 * SEM, 22)],
    },
    {
      slug: 'pilotage',
      nom: 'Pilotage',
      icone: 'gauge',
      teinte: '#b3364b',
      adresse: 'pilotage.exemple.fr',
      depot: 'atelier/pilotage',
      branche: 'prod',
      alias: 'pilotage-db',
      enLigne: '62d9f18',
      services: [service('frontend', 70, 6000), service('backend', 57)],
      commits: [
        commit(
          'a41c9e2',
          'fix',
          'Compter les demi-journées dans le taux d’occupation',
          'Camille',
          12 * MIN,
        ),
        commit('e7702bd', 'feat', 'Exporter le tableau des temps en CSV', 'Noé', 3 * H),
        commit(
          '62d9f18',
          'feat',
          'Bouton Actualiser pour recharger les temps et le planning',
          'Camille',
          7 * J,
        ),
        commit('6a50b73', 'fix', 'Filtrer le planning par offre exacte', 'Camille', 3 * SEM),
        commit(
          '085ca4f',
          'fix',
          'Lire la configuration dans les variables partagées',
          'Camille',
          9 * SEM,
        ),
        commit(
          'dd2e51c',
          'fix',
          'Erreur claire si la connexion unique est mal réglée',
          'Noé',
          9 * SEM,
        ),
        commit('b08f6d2', 'env', 'Connexion à la base par DATABASE_URL', 'Camille', 9 * SEM + J),
      ],
      deploiements: [
        mise('62d9f18', 7 * J, 29),
        mise('6a50b73', 3 * SEM, 27),
        mise('085ca4f', 9 * SEM, 19, { fois: 3 }),
        mise('dd2e51c', 9 * SEM, 21),
        mise('b08f6d2', 9 * SEM + J, 15),
        mise(null, 9 * SEM + J, 1, {
          issue: 'echec',
          raison: 'Image backend introuvable dans le registre. Rien n’a été remplacé.',
        }),
      ],
    },
    {
      slug: 'devis',
      nom: 'Devis',
      icone: 'calculator',
      teinte: '#2c4a8a',
      adresse: 'devis.exemple.fr',
      depot: 'atelier/devis',
      branche: 'main',
      alias: 'devis-db',
      enLigne: '4b19ac6',
      fige: true,
      services: [service('front', 69, 7000), service('back', 56)],
      commits: [
        commit('4b19ac6', 'fix', 'Arrondir la TVA ligne par ligne', 'Noé', 5 * SEM),
        commit('930fe58', 'feat', 'Dupliquer un devis existant', 'Noé', 6 * SEM),
      ],
      deploiements: [mise('4b19ac6', 5 * SEM, 31), mise('930fe58', 6 * SEM, 28)],
    },
    {
      slug: 'planning',
      nom: 'Planning',
      icone: 'calendar-days',
      teinte: '#6a4bb0',
      adresse: 'planning.exemple.fr',
      depot: 'atelier/planning',
      branche: 'prod',
      alias: 'planning-db',
      enLigne: '3f81d0c',
      services: [service('frontend', 24, 3000), service('backend', 88)],
      commits: [
        commit(
          'd4f6a70',
          'feat',
          'Prévenir quand deux absences se chevauchent',
          'Camille',
          26 * MIN,
        ),
        commit('3f81d0c', 'feat', 'Exporter le planning en PDF', 'Camille', 3 * SEM),
        commit('19be4c7', 'fix', 'Afficher les jours fériés de l’année suivante', 'Noé', 4 * SEM),
        commit('f5507d1', 'feat', 'Vue par équipe', 'Camille', 5 * SEM),
      ],
      deploiements: [
        mise('3f81d0c', 3 * SEM, 26),
        mise('19be4c7', 4 * SEM, 25),
        mise('f5507d1', 5 * SEM, 27),
      ],
    },
    {
      slug: 'competences',
      nom: 'Compétences',
      icone: 'graduation-cap',
      teinte: '#1c3557',
      adresse: 'competences.exemple.fr',
      depot: 'atelier/competences',
      branche: 'prod',
      alias: 'competences-db',
      enLigne: '8ac2f39',
      services: [service('frontend', 61, 4000), service('backend', 93)],
      commits: [
        commit('8ac2f39', 'feat', 'Chercher une personne par compétence', 'Noé', 6 * SEM),
        commit('0d7be24', 'fix', 'Corriger le tri par niveau', 'Noé', 7 * SEM),
      ],
      deploiements: [mise('8ac2f39', 6 * SEM, 23), mise('0d7be24', 7 * SEM, 24)],
    },
  ]

  const etat = { situation: '', projets: [], deploiements: {} }
  const projet = (slug) => etat.projets.find((item) => item.slug === slug)
  const commitDe = (p, sha) => p.commits.find((item) => item.sha === sha) ?? null
  const enAttente = (p) =>
    p.fige
      ? []
      : p.commits
          .slice(
            0,
            p.commits.findIndex((item) => item.sha === p.enLigne),
          )
          .filter((item) => item.sha !== p.refuse?.sha)
  const base = () => projet('base-de-donnees')
  const dependants = () => etat.projets.filter((item) => item.alias)

  const etatDe = (p) => {
    if (etat.deploiements[p.slug] && !etat.deploiements[p.slug].fini) return 'cours'
    if (p.services.some((item) => item.etat === 'err')) return 'err'
    if (p.alias && base().services[0].etat === 'err') return 'att'
    if (p.refuse) return 'att'
    return 'ok'
  }

  const ROUTES = {
    comptes: ['/api/soldes', '/api/operations?mois=12', '/api/categories'],
    pilotage: ['/api/temps?semaine=52', '/api/planning', '/api/projets'],
    devis: ['/api/devis', '/api/devis/214', '/api/clients'],
    planning: ['/api/planning?semaine=52', '/api/absences', '/api/equipes'],
    competences: ['/api/personnes', '/api/competences', '/api/niveaux'],
  }
  const auHasard = (liste) => liste[Math.floor(Math.random() * liste.length)]
  let numero = 4200
  const requete = (quand, serviceNom, url, statut = 200, ms = 2 + Math.random() * 40) => ({
    quand,
    service: serviceNom,
    genre: url === '/api/health' ? 'sante' : 'requete',
    niveau: statut >= 500 ? 'erreur' : 'info',
    methode: 'GET',
    url,
    statut,
    ms,
    id: `req-${(numero++).toString(36)}`,
  })
  const texte = (quand, serviceNom, message, niveau = 'info') => ({
    quand,
    service: serviceNom,
    genre: 'texte',
    niveau,
    texte: message,
    id: `l-${(numero++).toString(36)}`,
  })
  const arriere = (p) => p.services.find((item) => item.nom.startsWith('back'))

  const journalInitial = (p) => {
    const maintenant = Date.now()
    if (!p.alias) {
      const lignes = Array.from({ length: 14 }, (_, i) =>
        texte(
          maintenant - (14 - i) * 300_000,
          'postgres',
          i % 2
            ? `checkpoint complete: wrote ${20 + i * 3} buffers (0.1%)`
            : 'checkpoint starting: time',
        ),
      )
      if (p.services[0].etat === 'err')
        lignes.push(
          texte(
            maintenant - 180_000,
            'postgres',
            'server process (PID 71) was terminated by signal 9: Killed',
            'erreur',
          ),
        )
      return lignes
    }
    const nom = arriere(p).nom
    const arret = arriere(p).etat === 'err' ? maintenant - 240_000 : Infinity
    const lignes = []
    for (let t = maintenant - 900_000; t < maintenant; t += 5000) {
      if (t > arret) break
      lignes.push(requete(t, nom, '/api/health', 200, 0.5 + Math.random()))
      if (Math.random() < 0.16) lignes.push(requete(t + 1400, nom, auHasard(ROUTES[p.slug])))
      if (Math.random() < 0.05)
        lignes.push(texte(t + 2100, p.services[0].nom, 'Page rendue en 31 ms'))
    }
    lignes.splice(
      Math.floor(lignes.length * 0.45),
      0,
      requete(maintenant - 495_000, nom, ROUTES[p.slug][1], 500, 214),
    )
    lignes.splice(
      Math.floor(lignes.length * 0.45) + 1,
      0,
      texte(maintenant - 494_800, nom, 'TimeoutError: la requête a dépassé 200 ms', 'erreur'),
    )
    if (arret < Infinity) {
      lignes.push(texte(arret, nom, "Error: Cannot find module './absences/overlap.js'", 'erreur'))
      lignes.push(
        texte(
          arret + 40,
          nom,
          '    at Module._resolveFilename (node:internal/modules/cjs/loader:1225:15)',
          'erreur',
        ),
      )
      lignes.push(
        texte(
          arret + 900,
          nom,
          'Le service s’est arrêté (code 1). Troisième essai sans succès.',
          'erreur',
        ),
      )
    }
    if (p.miseRecente)
      lignes.push({
        quand: maintenant - 360_000,
        genre: 'mise',
        sha: p.enLigne,
        id: 'mise-recente',
      })
    return lignes.sort((a, b) => a.quand - b.quand)
  }

  const SITUATIONS = {
    commits() {},
    calme() {
      for (const p of etat.projets)
        if (p.commits.length)
          p.commits = p.commits.slice(p.commits.findIndex((item) => item.sha === p.enLigne))
    },
    panne() {
      const p = projet('planning')
      p.enLigne = 'd4f6a70'
      p.miseRecente = true
      p.deploiements.unshift(mise('d4f6a70', 6, 25))
      arriere(p).etat = 'err'
      arriere(p).memoire = 0
      p.panne = {
        service: 'backend',
        quand: 4,
        ligne: "Error: Cannot find module './absences/overlap.js'",
        cause: 'Il manque un fichier dans le nouveau commit.',
      }
    },
    refuse() {
      const p = projet('planning')
      p.refuse = {
        sha: 'd4f6a70',
        quand: 8,
        ligne: "Error: Cannot find module './absences/overlap.js'",
      }
      p.deploiements.unshift(
        mise('d4f6a70', 8, 41, {
          issue: 'echec',
          raison: 'backend n’a pas démarré. L’ancien commit a été remis.',
        }),
      )
    },
    base() {
      const p = base()
      p.services[0].etat = 'err'
      p.services[0].memoire = 0
      p.panne = { service: 'postgres', quand: 3 }
    },
  }

  const charger = (nom) => {
    Object.values(etat.deploiements).forEach((item) => clearTimeout(item.minuteur))
    etat.situation = nom in SITUATIONS ? nom : 'commits'
    etat.projets = MODELES()
    etat.deploiements = {}
    SITUATIONS[etat.situation]()
    for (const p of etat.projets) p.journal = journalInitial(p)
    emettre('situation')
  }

  const ETAPES = [
    'Télécharger les images',
    'Remplacer les conteneurs',
    'Attendre la réponse du site',
    'En ligne',
  ]
  const DUREES = [2600, 1800, 3000]
  const journalEtape = (p, sha, etape) => {
    const noms = p.services.map((item) => item.nom)
    return [
      noms.map((nom) => `Image ${nom}:${sha} téléchargée`),
      noms.map((nom) => `Conteneur ${nom} remplacé`),
      ['GET /api/health → 200 (1 ms)', 'Le site répond'],
    ][etape]
  }

  const conclure = (p, suivi) => {
    suivi.fini = true
    const duree = Math.round((Date.now() - suivi.debut) / 1000) + 18
    if (suivi.echec) {
      p.refuse = {
        sha: suivi.sha,
        quand: 0,
        ligne: "Error: Cannot find module './absences/overlap.js'",
      }
      p.deploiements.unshift(
        mise(suivi.sha, 0, duree, {
          issue: 'echec',
          raison: 'backend n’a pas démarré. L’ancien commit a été remis.',
        }),
      )
    } else {
      suivi.montee =
        p.commits.findIndex((item) => item.sha === p.enLigne) -
        p.commits.findIndex((item) => item.sha === suivi.sha)
      p.enLigne = suivi.sha
      p.panne = null
      p.refuse = null
      for (const item of p.services)
        Object.assign(item, { etat: 'ok', memoire: item.memoire || 86 })
      p.deploiements.unshift(mise(suivi.sha, 0, duree))
      p.journal.push({ quand: Date.now(), genre: 'mise', sha: suivi.sha, id: `mise-${Date.now()}` })
    }
    emettre('changement', p.slug)
  }

  const deployer = (slug, sha) => {
    const p = projet(slug)
    const echec = etat.situation === 'refuse' && sha === 'd4f6a70'
    const suivi = {
      sha,
      etape: 0,
      debut: Date.now(),
      fini: false,
      echec,
      retour:
        p.commits.findIndex((item) => item.sha === sha) >
        p.commits.findIndex((item) => item.sha === p.enLigne),
      lignes: [`Commit ${sha}, branche ${p.branche}`],
    }
    etat.deploiements[slug] = suivi
    const avancer = () => {
      if (echec && suivi.etape === 2) {
        suivi.lignes.push(
          "backend : Error: Cannot find module './absences/overlap.js'",
          'Le site ne répond pas',
          `Retour au commit ${p.enLigne}`,
        )
        conclure(p, suivi)
        return
      }
      suivi.lignes.push(...journalEtape(p, sha, suivi.etape))
      suivi.etape++
      if (suivi.etape === 3) conclure(p, suivi)
      else {
        emettre('deploiement', slug)
        suivi.minuteur = setTimeout(avancer, DUREES[suivi.etape])
      }
    }
    suivi.minuteur = setTimeout(avancer, DUREES[0])
    emettre('changement', slug)
  }

  const redemarrerBase = () => {
    const p = base()
    Object.assign(p.services[0], { etat: 'ok', memoire: 51 })
    p.panne = null
    p.journal.push(texte(Date.now(), 'postgres', 'database system is ready to accept connections'))
    emettre('changement', p.slug)
  }

  const battre = () => {
    const nouvelles = {}
    for (const p of etat.projets) {
      for (const item of p.services) {
        if (item.etat !== 'ok') continue
        item.cpu = Math.random() < 0.7 ? 0 : 1 + Math.round(Math.random() * 2)
        item.memoire = Math.max(18, item.memoire + (Math.random() < 0.3 ? auHasard([-1, 1]) : 0))
      }
      if (!p.alias || arriere(p).etat !== 'ok' || base().services[0].etat !== 'ok') continue
      const lignes = [requete(Date.now(), arriere(p).nom, '/api/health', 200, 0.5 + Math.random())]
      if (Math.random() < 0.45)
        lignes.push(requete(Date.now(), arriere(p).nom, auHasard(ROUTES[p.slug])))
      p.journal.push(...lignes)
      nouvelles[p.slug] = lignes
    }
    emettre('battement', nouvelles)
  }

  return {
    params,
    etat,
    charger,
    battre,
    deployer,
    redemarrerBase,
    projet,
    commitDe,
    enAttente,
    etatDe,
    dependants,
    ETAPES,
    sur: (abonne) => abonnes.push(abonne),
  }
})()
