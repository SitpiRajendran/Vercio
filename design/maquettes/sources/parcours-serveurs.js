const app = document.querySelector('#app')
const saisie = { nom: 'Francfort', adresse: '88.99.41.7', etape: 1, relie: false, copie: false }
const placement = { production: 'francfort', preproduction: 'atelier' }
const BESOIN = { memoire: 0.8, port: 8080 }

const entete = (retour) =>
  `<header class="tete">${logo()}<a class="btn sur-page" href="${retour}">Annuler</a></header>`

const etape = (numero, titre, fait, corps) => {
  const active = saisie.etape === numero
  const finie = saisie.etape > numero
  return `<li class="etape"><button type="button" data-etape="${numero}" aria-expanded="${active}" ${finie || active ? '' : 'disabled'}><span class="mono">${numero}</span>${titre}${finie ? `<span class="fait">${statut('ok', fait)}</span>` : ''}</button>${active ? `<div class="corps">${corps}</div>` : ''}</li>`
}

function pageAjouter() {
  const { nom, adresse, relie, copie } = saisie
  const commande = `curl -fsSL https://vercio.atelier-nord.fr/agent | sh -s -- 7F2K-93QD`
  return `<div class="page">${entete('#/placer')}
<main class="scene">
<section class="aplat"><h1>Ajouter un serveur</h1><p class="chapo">Il vous faut une machine avec Docker et un accès pour y lancer une commande.</p>
<ol class="etapes">
${etape(1, 'Le nommer', nom, `<p>Le nom apparaît partout dans Vercio. L’adresse sert à ouvrir vos sites.</p><div class="champs"><label>Nom<input type="text" data-champ="nom" value="${nom}"></label><label>Adresse publique<input type="text" data-champ="adresse" value="${adresse}"></label></div><button type="button" class="btn" data-suite="2">Continuer</button>`)}
${etape(2, 'Le relier', 'Relié', `<p>Lancez cette commande sur ${nom}. Elle installe un petit programme qui contacte Vercio : aucun port à ouvrir. Le code expire dans 15 minutes.</p><div class="commande"><code>${commande}</code><button type="button" class="btn petit" data-copier>${copie ? 'Copiée' : 'Copier'}</button></div><div class="actions" role="status">${statut('cours', `En attente de ${nom}`)}<button type="button" class="simuler" data-relier>Simuler la connexion</button></div>`)}
${etape(3, 'Vérifier', 'Prêt', `<ul class="controles"><li>${marque('ok')}Docker<span>29.1, à jour</span></li><li>${marque('ok')}Place disponible<span>302 Go libres sur 480</span></li><li>${marque('ok')}Mémoire<span>32 Go, 52 % utilisés</span></li><li>${marque('att')}Fuseau horaire<span>UTC : les sauvegardes de 03:00 partiront à 04:00 à Paris</span></li><li>${marque('stop')}2 projets lancés à la main<span>wiki, photos : à reprendre plus tard si vous voulez</span></li></ul><div class="actions"><a class="btn" href="#/placer">Choisir quoi y déployer</a><a class="btn sur-page" href="#/placer">Plus tard</a></div>`)}
</ol></section>
<section class="aplat nuit" aria-label="Liaison entre Vercio et le serveur"><h2>${relie ? `${nom} est relié.` : 'Un seul Vercio, plusieurs serveurs.'}</h2>
<div class="liaison"><div class="borne"><strong>Atelier</strong><span>Vercio tourne ici</span></div><div class="fil ${relie ? 'passe' : ''}"><i></i></div><div class="borne ${relie ? 'relie' : 'vide'}"><strong data-nom>${nom || 'Nouveau serveur'}</strong><span>${relie ? '8 cœurs, 32 Go' : 'pas encore relié'}</span></div></div>
<div class="sort"><p>${relie ? 'Vos projets actuels restent sur Atelier. Rien n’a bougé.' : 'Si la liaison se coupe un jour, vos sites continuent de tourner. Vercio ne peut simplement plus les voir ni les modifier.'}</p></div></section>
</main></div>`
}

const libre = (item) => item.memoire * (1 - item.mem / 100)
const presquePlein = (item) => item.etat !== 'inconnu' && item.libre / item.disque < 0.1
const NOMS = { production: 'Production', preproduction: 'Préproduction' }
const lieu = (item) => {
  const inconnu = item.etat === 'inconnu'
  const mesure = (nom, valeur) =>
    `<span class="mesure"><span>${nom}</span><b><i style="transform:scaleX(${valeur / 100})"></i></b><span>${valeur} %</span></span>`
  const mesures = inconnu
    ? `<span class="mesures">${statut('inconnu', `Sans nouvelles, ${item.depuis} min`)}</span>`
    : `<span class="mesures">${mesure('Processeur', Math.round(item.cpuHist.at(-1)))}${mesure('Mémoire', item.mem)}</span>`
  const choix = Object.entries(NOMS)
    .map(
      ([env, nom]) =>
        `<label class="option"><input type="radio" name="${env}" value="${item.id}" aria-label="${nom} sur ${item.nom}" ${placement[env] === item.id ? 'checked' : ''} ${inconnu ? 'disabled' : ''}><span>${nom}</span></label>`,
    )
    .join('')
  return `<li class="lieu ${inconnu ? 'absent' : ''}"><span><strong>${item.nom}</strong><small>${inconnu ? item.lieu : `${Math.round(libre(item))} Go de mémoire libre`}</small>${presquePlein(item) ? statut('att', `Disque presque plein`) : ''}</span>${mesures}<span class="options">${choix}</span></li>`
}

function pagePlacer() {
  const serveurs = V.etat.serveurs.length > 1 ? V.etat.serveurs : []
  const separes = placement.production !== placement.preproduction
  const plan = serveurs.filter((item) => Object.values(placement).includes(item.id))
  return `<div class="page">${entete('#/')}
<main class="scene large">
<section class="aplat"><h1>Où déployer Réservations ?</h1><p class="chapo">Chaque environnement tourne sur un seul serveur. Les deux peuvent être sur des serveurs différents.</p>
<ul class="choix">${serveurs.map(lieu).join('')}</ul>
<p class="aide">La production est le site que vos visiteurs ouvrent. La préproduction sert à essayer avant.</p>
</section>
<section class="aplat nuit" aria-label="Résultat"><h2>${separes ? 'Un essai raté ne gênera pas vos visiteurs.' : 'Les deux environnements partageront la même machine.'}</h2>
<div class="plan" aria-live="polite">${plan
    .map(
      (item) =>
        `<div class="plan-serveur"><header><strong>${item.nom}</strong><span>${item.ip}</span></header><div class="jetons">${Object.entries(
          placement,
        )
          .filter(([, id]) => id === item.id)
          .map(
            ([env]) => `<span class="jeton neuf">Réservations, ${NOMS[env].toLowerCase()}</span>`,
          )
          .join('')}${V.envsDe(item)
          .map(
            (env) =>
              `<span class="jeton">${env.projet.nom}${env.projet.envs.length > 1 ? `, ${env.nom.toLowerCase()}` : ''}</span>`,
          )
          .join('')}</div></div>`,
    )
    .join('')}</div>
<div class="sort"><p>Réservations a sa propre base : il n’a besoin d’aucun autre projet.</p></div>
<div class="actions"><button type="button" class="btn lagon" data-deployer>${icone('rocket')}Déployer</button></div></section>
</main></div>`
}

function rendre(type) {
  if (type === 'mesure') return
  if (route()[0] === 'placer' && V.etat.serveurs.length < 2) return V.charger('quatre')
  app.innerHTML = route()[0] === 'placer' ? pagePlacer() : pageAjouter()
}

app.addEventListener('input', (event) => {
  const champ = event.target.dataset.champ
  if (!champ) return
  saisie[champ] = event.target.value
  if (champ === 'nom') app.querySelector('[data-nom]').textContent = saisie.nom || 'Nouveau serveur'
})
app.addEventListener('change', (event) => {
  if (event.target.type !== 'radio') return
  const { name, value } = event.target
  placement[name] = value
  rendre()
  app.querySelector(`input[name="${name}"][value="${value}"]`).focus()
})
app.addEventListener('click', async (event) => {
  const bouton = event.target.closest('button')
  if (!bouton) return
  const { etape: numero, suite } = bouton.dataset
  if (numero ?? suite) saisie.etape = Number(numero ?? suite)
  if ('copier' in bouton.dataset)
    saisie.copie = await navigator.clipboard?.writeText(app.querySelector('code').textContent).then(
      () => true,
      () => false,
    )
  if ('relier' in bouton.dataset) Object.assign(saisie, { relie: true, etape: 3 })
  if ('deployer' in bouton.dataset) {
    bouton.disabled = true
    bouton.textContent = 'Déploiement lancé'
    return
  }
  rendre()
  app.querySelector(`[data-etape="${saisie.etape}"]`)?.focus()
})

demarrerMaquette({
  titre: 'Plusieurs serveurs',
  vues: { '': 'Ajouter un serveur', placer: 'Choisir où déployer' },
  rendre,
})
