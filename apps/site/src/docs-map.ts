import type { PerLang } from './config.ts'

export type Guide = 'installation' | 'administration' | 'exploitation'
export type DocMeta = {
  id: string
  guide: Guide
  section: number
  slug: PerLang
  title: PerLang
  description: PerLang
}

const t = (fr: string, en: string, es: string, de: string): PerLang => ({ fr, en, es, de })

export const DOCS: DocMeta[] = [
  {
    id: 'install',
    guide: 'installation',
    section: 0,
    slug: t('installer', 'install', 'instalar', 'installieren'),
    title: t('Installer Vercio', 'Install Vercio', 'Instalar Vercio', 'Vercio installieren'),
    description: t(
      'Un script, un reverse proxy, un compte : Vercio en ligne sur votre serveur.',
      'One script, one reverse proxy, one account: Vercio running on your server.',
      'Un script, un proxy inverso, una cuenta: Vercio en marcha en tu servidor.',
      'Ein Skript, ein Reverse Proxy, ein Konto: Vercio läuft auf deinem Server.',
    ),
  },
  {
    id: 'new-app',
    guide: 'exploitation',
    section: 4,
    slug: t(
      'ajouter-une-application',
      'add-an-application',
      'anadir-una-aplicacion',
      'anwendung-hinzufuegen',
    ),
    title: t(
      'Ajouter une application',
      'Add an application',
      'Añadir una aplicación',
      'Eine Anwendung hinzufügen',
    ),
    description: t(
      'Du dépôt Git au site en ligne : Dockerfile, CI, fichier Compose, variables et sauvegardes.',
      'From the Git repository to a live site: Dockerfile, CI, Compose file, variables and backups.',
      'Del repositorio Git al sitio online: Dockerfile, CI, archivo Compose, variables y copias.',
      'Vom Git-Repository zur laufenden Seite: Dockerfile, CI, Compose-Datei, Variablen und Backups.',
    ),
  },
  {
    id: 'everyday',
    guide: 'administration',
    section: 1,
    slug: t('au-quotidien', 'everyday-use', 'uso-diario', 'alltag'),
    title: t('Déployer au quotidien', 'Everyday use', 'Uso diario', 'Im Alltag deployen'),
    description: t(
      'Connecter votre code, déployer, automatiser, suivre les mises à jour et les failles.',
      'Connect your code, deploy, automate, keep up with updates and vulnerabilities.',
      'Conectar tu código, desplegar, automatizar, seguir las actualizaciones y los fallos.',
      'Code verbinden, deployen, automatisieren, Updates und Schwachstellen im Blick behalten.',
    ),
  },
  {
    id: 'accounts',
    guide: 'administration',
    section: 2,
    slug: t('comptes-roles-sso', 'accounts-roles-sso', 'cuentas-roles-sso', 'konten-rollen-sso'),
    title: t(
      'Comptes, rôles et SSO',
      'Accounts, roles and SSO',
      'Cuentas, roles y SSO',
      'Konten, Rollen und SSO',
    ),
    description: t(
      'Trois rôles, la double authentification et la connexion avec Keycloak.',
      'Three roles, two-factor authentication and sign-in with Keycloak.',
      'Tres roles, doble autenticación e inicio de sesión con Keycloak.',
      'Drei Rollen, Zwei-Faktor-Authentifizierung und Anmeldung mit Keycloak.',
    ),
  },
  {
    id: 'backups',
    guide: 'administration',
    section: 3,
    slug: t('sauvegardes', 'backups', 'copias-de-seguridad', 'backups'),
    title: t('Sauvegardes', 'Backups', 'Copias de seguridad', 'Backups'),
    description: t(
      'Planifier, chiffrer, restaurer, et remettre Vercio en route à la main.',
      'Schedule, encrypt, restore, and bring Vercio back by hand.',
      'Programar, cifrar, restaurar y recuperar Vercio a mano.',
      'Planen, verschlüsseln, wiederherstellen und Vercio von Hand zurückholen.',
    ),
  },
  {
    id: 'updating',
    guide: 'administration',
    section: 5,
    slug: t('mettre-a-jour', 'updating', 'actualizar', 'aktualisieren'),
    title: t(
      'Mettre à jour Vercio',
      'Updating Vercio',
      'Actualizar Vercio',
      'Vercio aktualisieren',
    ),
    description: t(
      'En un clic avec sauvegarde et retour automatique, ou à la main.',
      'In one click with a backup and an automatic way back, or by hand.',
      'En un clic, con copia y vuelta automática, o a mano.',
      'Mit einem Klick samt Backup und automatischer Rückkehr, oder von Hand.',
    ),
  },
  {
    id: 'how-it-works',
    guide: 'exploitation',
    section: 0,
    slug: t('comment-ca-marche', 'how-it-works', 'como-funciona', 'so-funktioniert-es'),
    title: t('Comment ça marche', 'How it works', 'Cómo funciona', 'So funktioniert es'),
    description: t(
      'Ce que Vercio fait de votre fichier Compose, étape par étape.',
      'What Vercio does with your Compose file, step by step.',
      'Qué hace Vercio con tu archivo Compose, paso a paso.',
      'Was Vercio mit deiner Compose-Datei macht, Schritt für Schritt.',
    ),
  },
  {
    id: 'data',
    guide: 'exploitation',
    section: 1,
    slug: t('donnees', 'data', 'datos', 'daten'),
    title: t(
      'Où sont les données',
      'Where data lives',
      'Dónde están los datos',
      'Wo die Daten liegen',
    ),
    description: t(
      'Base, fichiers, secrets : où ils sont rangés et ce qu’il faut sauvegarder.',
      'Database, files, secrets: where they are kept and what to back up.',
      'Base de datos, archivos, secretos: dónde se guardan y qué copiar.',
      'Datenbank, Dateien, Secrets: wo sie liegen und was du sichern solltest.',
    ),
  },
  {
    id: 'configuration',
    guide: 'administration',
    section: 0,
    slug: t('variables', 'configuration', 'configuracion', 'konfiguration'),
    title: t('Toutes les variables', 'All the variables', 'Todas las variables', 'Alle Variablen'),
    description: t(
      'Les réglages d’installation du fichier .env, un par un.',
      'The installation settings in the .env file, one by one.',
      'Los ajustes de instalación del archivo .env, uno por uno.',
      'Die Installationseinstellungen in der .env-Datei, eine nach der anderen.',
    ),
  },
  {
    id: 'troubleshooting',
    guide: 'exploitation',
    section: 2,
    slug: t('depannage', 'troubleshooting', 'solucion-de-problemas', 'fehlersuche'),
    title: t(
      'Vercio ne répond plus',
      'Vercio is not responding',
      'Vercio no responde',
      'Vercio antwortet nicht',
    ),
    description: t(
      'Diagnostiquer, relancer, restaurer. Vos sites, eux, tournent toujours.',
      'Diagnose, restart, restore. Your sites are still running.',
      'Diagnosticar, reiniciar, restaurar. Tus sitios siguen funcionando.',
      'Diagnostizieren, neu starten, wiederherstellen. Deine Seiten laufen weiter.',
    ),
  },
  {
    id: 'emergency',
    guide: 'administration',
    section: 4,
    slug: t('acces-de-secours', 'emergency-access', 'acceso-de-emergencia', 'notfallzugang'),
    title: t('Accès de secours', 'Emergency access', 'Acceso de emergencia', 'Notfallzugang'),
    description: t(
      'Téléphone ou mot de passe perdu : retrouver son compte.',
      'Lost phone or password: get back into your account.',
      'Teléfono o contraseña perdidos: recuperar tu cuenta.',
      'Telefon oder Passwort verloren: zurück ins Konto.',
    ),
  },
  {
    id: 'containers',
    guide: 'exploitation',
    section: 3,
    slug: t(
      'conteneurs-a-la-main',
      'containers-by-hand',
      'contenedores-a-mano',
      'container-von-hand',
    ),
    title: t(
      'Gérer les conteneurs à la main',
      'Managing containers by hand',
      'Gestionar contenedores a mano',
      'Container von Hand verwalten',
    ),
    description: t(
      'Les commandes sans risque quand Vercio n’est pas là, et celles à éviter.',
      'The safe commands when Vercio is away, and the ones to avoid.',
      'Los comandos seguros cuando Vercio no está, y los que evitar.',
      'Die sicheren Befehle, wenn Vercio fehlt, und die, die du meiden solltest.',
    ),
  },
  {
    id: 'cheatsheet',
    guide: 'exploitation',
    section: 5,
    slug: t('aide-memoire', 'cheat-sheet', 'chuleta', 'spickzettel'),
    title: t('Aide-mémoire', 'Cheat sheet', 'Chuleta de comandos', 'Spickzettel'),
    description: t(
      'Les commandes utiles, sur une seule page.',
      'The useful commands, on a single page.',
      'Los comandos útiles, en una sola página.',
      'Die nützlichen Befehle auf einer Seite.',
    ),
  },
]

export const DOC_GROUPS: { title: PerLang; ids: string[] }[] = [
  {
    title: t('Démarrer', 'Get started', 'Empezar', 'Loslegen'),
    ids: ['install', 'new-app', 'everyday'],
  },
  {
    title: t('Au quotidien', 'Day to day', 'En el día a día', 'Im Betrieb'),
    ids: ['accounts', 'backups', 'updating'],
  },
  {
    title: t('Comprendre', 'Understand', 'Entender', 'Verstehen'),
    ids: ['how-it-works', 'data', 'configuration'],
  },
  {
    title: t('Dépanner', 'Troubleshoot', 'Resolver', 'Beheben'),
    ids: ['troubleshooting', 'emergency', 'containers', 'cheatsheet'],
  },
]
