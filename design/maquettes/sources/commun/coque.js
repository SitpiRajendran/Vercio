const LIBELLES = {
  ok: 'En ligne',
  err: 'En erreur',
  att: 'À surveiller',
  cours: 'En cours',
  stop: 'Arrêté',
  inconnu: 'Sans nouvelles',
}
const MARQUES = {
  ok: '<circle data-plein cx="7" cy="7" r="5.5"/>',
  err: '<circle data-plein cx="7" cy="7" r="7"/><path d="M4.6 4.6l4.8 4.8M9.4 4.6l-4.8 4.8" stroke="var(--page)" stroke-width="1.9" stroke-linecap="round"/>',
  att: '<path data-plein d="M7 .8 13.8 12.6H.2Z" stroke-linejoin="round"/><path d="M7 5v3.4M7 10.4v.1" stroke="var(--page)" stroke-width="1.7" stroke-linecap="round"/>',
  cours:
    '<rect data-trait x="0" y="3.5" width="14" height="7" rx="3.5" fill="none" stroke-width="1.5"/><circle data-plein data-point cx="7" cy="7" r="2.2"/>',
  stop: '<circle data-trait cx="7" cy="7" r="5" fill="none" stroke-width="2"/>',
  inconnu:
    '<circle data-trait cx="7" cy="7" r="5.4" fill="none" stroke-width="2" stroke-dasharray="2.4 3.25" stroke-linecap="round"/>',
}
const marque = (etat) =>
  `<svg class="marque" data-etat="${etat}" viewBox="0 0 14 14" aria-hidden="true">${MARQUES[etat]}</svg>`
const statut = (etat, texte = LIBELLES[etat]) =>
  `<span class="statut" data-etat="${etat}">${marque(etat)}<span>${texte}</span></span>`
const icone = (nom) =>
  `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true">${ICONES_LUCIDE[nom] ?? ''}</svg>`
const logo = () =>
  document.documentElement.classList.contains('sombre') ? LOGOS.sombre : LOGOS.clair

const route = () =>
  decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean)
const aller = (chemin) => {
  location.hash = `#/${chemin}`
}

const SITUATIONS = {
  calme: '1 serveur, tout va bien',
  panne: 'Un projet en erreur',
  quatre: '4 serveurs, 1 injoignable',
  minimal: '1 serveur, 1 projet',
  dix: '10 serveurs, 30 projets',
}

function demarrerMaquette({ titre, vues, rendre, situations = SITUATIONS, theme = 'clair' }) {
  const racine = document.documentElement
  const nue = V.params.has('nu')
  racine.classList.toggle('nue', nue)
  racine.classList.toggle('sombre', (V.params.get('theme') ?? theme) === 'sombre')
  racine.classList.toggle('reduit', V.params.has('reduit'))
  document.title = `${titre} · maquette Vercio`

  const barre = document.createElement('nav')
  barre.className = 'maquette-barre'
  barre.setAttribute('aria-label', 'Réglages de la maquette')
  barre.innerHTML = `<a href="index.html">← Comparer</a>
<select aria-label="Situation" data-m="situation">${Object.entries(situations)
    .map(([cle, nom]) => `<option value="${cle}">${nom}</option>`)
    .join('')}</select>
<select aria-label="Écran" data-m="vue"><option value="" hidden>Écran…</option>${Object.entries(
    vues,
  )
    .map(([chemin, nom]) => `<option value="${chemin}">${nom}</option>`)
    .join('')}</select>
<button type="button" data-m="theme">Thème sombre</button><button type="button" data-m="mobile" aria-pressed="false">Mobile</button><button type="button" data-m="reduit">Mouvement réduit</button>`
  const place = document.createElement('div')
  place.className = 'maquette-place'
  document.body.append(place, barre)

  const champ = (nom) => barre.querySelector(`[data-m="${nom}"]`)
  const synchroniser = () => {
    champ('theme').setAttribute('aria-pressed', racine.classList.contains('sombre'))
    champ('reduit').setAttribute('aria-pressed', racine.classList.contains('reduit'))
    champ('situation').value = V.etat.situation
    const chemin = route().join('/')
    champ('vue').value = chemin in vues ? chemin : ''
  }
  let cadre = null
  const encadrer = () => {
    if (!cadre) return
    const adresse = new URLSearchParams({ situation: V.etat.situation, nu: 1 })
    adresse.set('theme', racine.classList.contains('sombre') ? 'sombre' : 'clair')
    if (racine.classList.contains('reduit')) adresse.set('reduit', 1)
    cadre.firstElementChild.src = `${location.pathname}?${adresse}${location.hash}`
  }
  barre.addEventListener('click', (event) => {
    const nom = event.target.closest('button')?.dataset.m
    if (nom === 'theme') racine.classList.toggle('sombre')
    if (nom === 'reduit') racine.classList.toggle('reduit')
    if (nom === 'mobile') {
      if (cadre) cadre = void cadre.remove() ?? null
      else {
        cadre = document.createElement('div')
        cadre.className = 'maquette-cadre'
        cadre.innerHTML = '<iframe title="Aperçu mobile"></iframe>'
        document.body.append(cadre)
      }
      champ('mobile').setAttribute('aria-pressed', Boolean(cadre))
    }
    if (nom && nom !== 'mobile') rendre('theme')
    if (nom) encadrer()
    synchroniser()
  })
  champ('situation').addEventListener('change', (event) => {
    V.charger(event.target.value)
    encadrer()
  })
  champ('vue').addEventListener('change', (event) => {
    aller(event.target.value)
    setTimeout(encadrer)
  })

  V.sur((type, detail) => {
    if (type === 'situation') synchroniser()
    rendre(type, detail)
  })
  addEventListener('hashchange', () => {
    rendre('route')
    synchroniser()
    scrollTo(0, 0)
  })
  V.charger(V.params.get('situation') ?? Object.keys(situations)[0])
  setInterval(V.battre, 3000)
}
