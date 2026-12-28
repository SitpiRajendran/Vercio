const reglages = document.querySelector('.reglages')
const choix = { situation: 'calme', ecran: 'accueil', sombre: false, mobile: false, reduit: false }
const DEPLOIEMENT = 'projet/boutique/production/deploiement'
const CHEMINS = {
  accueil: () => '',
  projet: () => 'projet/boutique/production',
  panne: () => 'projet/api-meteo/production',
  deploiement: (fichier) =>
    fichier === 'direction-2' ? 'deploiement/boutique/production' : DEPLOIEMENT,
  injoignable: () => 'serveur/archives',
}
const SITUATIONS_REQUISES = { panne: ['panne'], injoignable: ['quatre', 'dix'] }
const FORMATS = { bureau: [1440, 900], mobile: [390, 844] }

const adresse = (fichier, nu = true) => {
  const params = new URLSearchParams({ situation: choix.situation })
  if (nu) params.set('nu', 1)
  if (choix.sombre) params.set('theme', 'sombre')
  if (choix.reduit) params.set('reduit', 1)
  return `${fichier}.html?${params}#/${CHEMINS[choix.ecran](fichier)}`
}

function mettreAEchelle() {
  for (const ecran of document.querySelectorAll('.ecran')) {
    const largeur = Number(getComputedStyle(ecran).getPropertyValue('--largeur')) || 1440
    ecran.style.setProperty('--echelle', ecran.clientWidth / largeur)
  }
}

function afficher() {
  const [largeur, hauteur] = FORMATS[choix.mobile ? 'mobile' : 'bureau']
  document.body.classList.toggle('mobile', choix.mobile)
  for (const ecran of document.querySelectorAll('.cote[data-comparaison] .ecran')) {
    ecran.style.setProperty('--largeur', largeur)
    ecran.style.setProperty('--hauteur', hauteur)
  }
  document.querySelector('[data-site]').src =
    `../captures/site/${choix.mobile ? '10-hero-mobile' : '01-hero'}.webp`
  for (const cadre of document.querySelectorAll('iframe[data-maquette]')) {
    const suivante = adresse(cadre.dataset.maquette)
    cadre.replaceWith(Object.assign(cadre.cloneNode(), { src: suivante }))
  }
  for (const lien of document.querySelectorAll('a[data-maquette]'))
    lien.href = adresse(lien.dataset.maquette, false)
  for (const cadre of document.querySelectorAll('iframe[data-parcours]')) {
    if (!cadre.src) cadre.src = `parcours-serveurs.html?nu=1#/${cadre.dataset.parcours}`
  }
  mettreAEchelle()
}

reglages.addEventListener('change', ({ target }) => {
  choix[target.name] = target.value
  const requises = SITUATIONS_REQUISES[choix.ecran]
  if (requises && !requises.includes(choix.situation)) {
    if (target.name === 'ecran') choix.situation = requises[0]
    else choix.ecran = 'accueil'
  }
  reglages.querySelector('[name=situation]').value = choix.situation
  reglages.querySelector('[name=ecran]').value = choix.ecran
  afficher()
})
reglages.addEventListener('click', ({ target }) => {
  const nom = target.closest('button')?.name
  if (!nom) return
  choix[nom] = !choix[nom]
  target.setAttribute('aria-pressed', choix[nom])
  afficher()
})
addEventListener('resize', mettreAEchelle)
afficher()
