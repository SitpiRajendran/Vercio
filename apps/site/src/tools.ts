import type { PerLang } from './config.ts'

const t = (fr: string, en: string, es: string, de: string): PerLang => ({ fr, en, es, de })
export const CHECKED_ON = '2026-12-26'

export type ToolId = 'vercio' | 'coolify' | 'dokploy' | 'portainer' | 'komodo'
export type Verdict = 'yes' | 'partial' | 'no' | 'undocumented'
type Cell = Verdict | [Verdict, PerLang]

export const CRITERIA = {
  compose: t(
    'Déploie vos fichiers Compose',
    'Deploys your Compose files',
    'Despliega tus archivos Compose',
    'Deployt deine Compose-Dateien',
  ),
  rollback: t(
    'Retour automatique si un projet Compose échoue',
    'Automatic rollback when a Compose project fails',
    'Vuelta automática si falla un proyecto Compose',
    'Automatische Rückkehr, wenn ein Compose-Projekt scheitert',
  ),
  dataRollback: t(
    'Bases sauvegardées avant chaque déploiement',
    'Databases backed up before each deployment',
    'Bases copiadas antes de cada despliegue',
    'Datenbanken vor jedem Deployment gesichert',
  ),
  restoreTest: t(
    'Restauration des bases testée automatiquement',
    'Database restores tested automatically',
    'Restauración de bases probada automáticamente',
    'Wiederherstellung der Datenbanken automatisch getestet',
  ),
  databases: t(
    'Sauvegardes de bases planifiées',
    'Scheduled database backups',
    'Copias de bases de datos programadas',
    'Geplante Datenbank-Backups',
  ),
  scan: t(
    'Analyse des failles des images',
    'Image vulnerability scanning',
    'Análisis de fallos en las imágenes',
    'Schwachstellenscan der Images',
  ),
  sso: t(
    'SSO sans licence payante',
    'SSO without a paid licence',
    'SSO sin licencia de pago',
    'SSO ohne bezahlte Lizenz',
  ),
  twoFactor: t(
    'Double authentification',
    'Two-factor authentication',
    'Doble autenticación',
    'Zwei-Faktor-Authentifizierung',
  ),
  builds: t(
    'Construit vos images',
    'Builds your images',
    'Construye tus imágenes',
    'Baut deine Images',
  ),
  https: t(
    'Proxy et certificats HTTPS intégrés',
    'Built-in proxy and HTTPS certificates',
    'Proxy y certificados HTTPS integrados',
    'Proxy und HTTPS-Zertifikate inklusive',
  ),
  servers: t('Plusieurs serveurs', 'Several servers', 'Varios servidores', 'Mehrere Server'),
  templates: t(
    'Catalogue d’applications',
    'Application catalogue',
    'Catálogo de aplicaciones',
    'Anwendungskatalog',
  ),
}
export type Criterion = keyof typeof CRITERIA

export type Tool = {
  name: string
  license: PerLang
  sources: [label: string, url: string][]
  cells: Record<Criterion, Cell>
}

const same = (value: string) => t(value, value, value, value)
const CI = t('Votre CI s’en charge', 'Your CI does it', 'Lo hace tu CI', 'Macht deine CI')
const PROXY = t('Vous gardez le vôtre', 'You keep yours', 'Conservas el tuyo', 'Du behältst deinen')
const KUBERNETES = t('Kubernetes seulement', 'Kubernetes only', 'Solo Kubernetes', 'Nur Kubernetes')

export const TOOLS: Record<ToolId, Tool> = {
  vercio: {
    name: 'Vercio',
    license: same('AGPL-3.0'),
    sources: [['GitHub', 'https://github.com/SitpiRajendran/Vercio']],
    cells: {
      compose: 'yes',
      rollback: 'yes',
      dataRollback: 'yes',
      restoreTest: 'yes',
      databases: 'yes',
      scan: 'yes',
      sso: 'yes',
      twoFactor: ['yes', t('Obligatoire', 'Mandatory', 'Obligatoria', 'Pflicht')],
      builds: ['no', CI],
      https: ['no', PROXY],
      servers: ['no', t('Un serveur', 'One server', 'Un servidor', 'Ein Server')],
      templates: 'no',
    },
  },
  coolify: {
    name: 'Coolify',
    license: same('Apache-2.0'),
    sources: [
      ['Rolling updates', 'https://coolify.io/docs/applications/deployments/rolling-updates'],
      ['Rollbacks', 'https://coolify.io/docs/applications/deployments/rollbacks'],
      ['Image scanning', 'https://coolify.io/docs/core/security/image-scanning'],
      ['OAuth / SSO', 'https://coolify.io/docs/core/security/authentication/oauth/overview'],
      ['Backups', 'https://coolify.io/docs/databases/backups'],
    ],
    cells: {
      compose: 'yes',
      rollback: [
        'no',
        t('Hors Compose', 'Not for Compose', 'No para Compose', 'Nicht für Compose'),
      ],
      dataRollback: 'undocumented',
      restoreTest: 'undocumented',
      databases: 'yes',
      scan: 'yes',
      sso: 'yes',
      twoFactor: 'yes',
      builds: 'yes',
      https: 'yes',
      servers: 'yes',
      templates: ['yes', same('300+')],
    },
  },
  dokploy: {
    name: 'Dokploy',
    license: t(
      'Apache-2.0, sauf modules propriétaires',
      'Apache-2.0, except proprietary modules',
      'Apache-2.0, salvo módulos propietarios',
      'Apache-2.0, außer proprietären Modulen',
    ),
    sources: [
      ['README', 'https://github.com/Dokploy/dokploy'],
      ['Rollbacks', 'https://docs.dokploy.com/docs/core/applications/rollbacks'],
      ['Docker Compose', 'https://docs.dokploy.com/docs/core/docker-compose'],
      ['Backups', 'https://docs.dokploy.com/docs/core/databases/backups'],
      ['Enterprise', 'https://docs.dokploy.com/docs/core/enterprise'],
    ],
    cells: {
      compose: 'yes',
      rollback: [
        'partial',
        t(
          'Applications, via Swarm',
          'Applications, via Swarm',
          'Aplicaciones, con Swarm',
          'Anwendungen, über Swarm',
        ),
      ],
      dataRollback: 'undocumented',
      restoreTest: 'undocumented',
      databases: 'yes',
      scan: 'undocumented',
      sso: ['no', same('Enterprise')],
      twoFactor: 'yes',
      builds: 'yes',
      https: 'yes',
      servers: 'yes',
      templates: ['yes', same('700+')],
    },
  },
  portainer: {
    name: 'Portainer CE',
    license: same('zlib'),
    sources: [
      ['Stacks', 'https://docs.portainer.io/user/docker/stacks/add'],
      [
        'Backup',
        'https://docs.portainer.io/faqs/getting-started/what-does-portainers-backup-include',
      ],
      ['OAuth', 'https://docs.portainer.io/admin/settings/authentication/oauth'],
      ['Pricing', 'https://www.portainer.io/pricing'],
    ],
    cells: {
      compose: 'yes',
      rollback: 'undocumented',
      dataRollback: 'no',
      restoreTest: 'no',
      databases: 'no',
      scan: ['partial', KUBERNETES],
      sso: ['yes', same('OAuth')],
      twoFactor: 'undocumented',
      builds: 'yes',
      https: 'undocumented',
      servers: 'yes',
      templates: 'yes',
    },
  },
  komodo: {
    name: 'Komodo',
    license: same('GPL-3.0'),
    sources: [
      ['Docker Compose', 'https://komo.do/docs/deploy/compose'],
      ['Authentication', 'https://komo.do/docs/setup/authentication'],
      ['Backup', 'https://komo.do/docs/setup/backup'],
      ['Build', 'https://komo.do/docs/build'],
    ],
    cells: {
      compose: 'yes',
      rollback: 'undocumented',
      dataRollback: 'no',
      restoreTest: 'no',
      databases: [
        'no',
        t('Sa propre base', 'Its own database', 'Su propia base', 'Nur die eigene'),
      ],
      scan: 'undocumented',
      sso: 'yes',
      twoFactor: 'yes',
      builds: 'yes',
      https: 'undocumented',
      servers: 'yes',
      templates: 'undocumented',
    },
  },
}

export const COMPARE_TEXT = {
  need: t(
    'Ce qui compte pour moi',
    'What matters to me',
    'Lo que me importa',
    'Was mir wichtig ist',
  ),
  match: t('{n} sur {total}', '{n} of {total}', '{n} de {total}', '{n} von {total}'),
  criterion: t('Critère', 'Criterion', 'Criterio', 'Kriterium'),
  license: t('Licence', 'Licence', 'Licencia', 'Lizenz'),
  yes: t('Oui', 'Yes', 'Sí', 'Ja'),
  partial: t('En partie', 'Partly', 'En parte', 'Teilweise'),
  no: t('Non', 'No', 'No', 'Nein'),
  undocumented: t('Non documenté', 'Not documented', 'No documentado', 'Nicht dokumentiert'),
  details: t('Comparer', 'Compare', 'Comparar', 'Vergleichen'),
  sources: t('Sources', 'Sources', 'Fuentes', 'Quellen'),
  checked: t(
    'Vérifié le {d} dans la documentation officielle de chaque projet. « Non documenté » veut dire que nous ne l’avons pas trouvé dans cette documentation. Les noms et marques appartiennent à leurs propriétaires. Une erreur ?',
    'Checked on {d} in each project’s official documentation. “Not documented” means we did not find it there. Names and trademarks belong to their owners. Spotted a mistake?',
    'Comprobado el {d} en la documentación oficial de cada proyecto. «No documentado» significa que no lo encontramos allí. Los nombres y marcas pertenecen a sus propietarios. ¿Un error?',
    'Geprüft am {d} in der offiziellen Dokumentation jedes Projekts. „Nicht dokumentiert“ heißt, dass wir es dort nicht gefunden haben. Namen und Marken gehören ihren Inhabern. Fehler entdeckt?',
  ),
  report: t('Signalez-la', 'Tell us', 'Avísanos', 'Sag uns Bescheid'),
}
