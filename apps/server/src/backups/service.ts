import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rm, stat, statfs } from 'node:fs/promises'
import { timingSafeEqual, type Hmac } from 'node:crypto'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { finished, pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'
import { and, desc, eq, gt, inArray, isNull, lte, ne, notInArray, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import {
  composeProjectName,
  isBackupItemIncluded,
  MIN_DEPLOY_BACKUPS_KEPT,
  s3CredentialsSchema,
  type BackupCandidate,
  type BackupItem,
  type BackupSchedule,
  type BackupStatus,
  type BackupTrigger,
  type BackupVerificationResult,
  type ContainerView,
  type DatabaseEngine,
  type LocalDestinationConfig,
  type S3DestinationConfig,
  type VercioRestoreState,
} from '@vercio/shared'
import type { CommandRunner } from '../deploy/command.js'
import type { Database } from '../db/client.js'
import {
  appSettings,
  backupDestinations,
  deployments,
  users,
  backupPlans,
  backupRestores,
  backups,
  backupVerifications,
  environments,
  orphanBackups,
  projects,
} from '../db/schema.js'
import type { HostDriver } from '../docker/host-driver.js'
import { audit } from '../lib/audit.js'
import type { SecretBox } from '../lib/crypto.js'
import { buildMessage } from '../notifications/message.js'
import type { NotificationService } from '../notifications/service.js'
import { decryptStream, encryptStream } from './crypto.js'
import {
  countScript,
  databaseEngine,
  disposableEnv,
  DUMP_EXTENSION,
  dumpScript,
  importErrors,
  parseCount,
  readyScript,
  restoreScript,
} from './databases.js'
import { LocalStore, S3Store, type BackupStore } from './store.js'

/** Image des copies de volumes (tar) : récupérée une fois, puis réutilisée. */
export const BACKUP_HELPER_IMAGE = 'alpine:3.20'
const MANIFEST = 'manifest.json'
/** Sauvegardes en échec gardées dans l'historique (les réussies suivent la rétention). */
const FAILED_KEPT = 10
const VERIFICATIONS_KEPT = 30
const VERIFICATION_LABEL = 'vercio.verification'
const DAY_MS = 24 * 3_600_000
const VERIFICATION_SLACK_MS = 3_600_000
const EXPANSION_RESERVE = 2
const MONGO_COMPRESSION_ESTIMATE = 10
const FREE_SPACE_KEPT = 0.1

type DestinationRow = typeof backupDestinations.$inferSelect
type User = { id: string; username: string } | null
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

export interface BackupServiceOptions {
  db: Database
  box: SecretBox
  host: HostDriver
  runner: CommandRunner
  dataDir: string
  dockerSocket: string
  notifications: NotificationService
  log: FastifyBaseLogger
  /** Base de Vercio : exportée par `pg_dump` dans un conteneur auxiliaire. */
  databaseUrl: string
  /** Après la restauration de Vercio : arrêt propre, Docker relance le conteneur. */
  restart: () => void
  now?: () => Date
}

/** Réglage de la sauvegarde de Vercio (`app_settings`). */
export const VERCIO_BACKUP_KEY = 'vercio_backup'
export const VERCIO_LOCATION = '_vercio'
const VERCIO_ITEM = 'database:vercio'

export interface VercioBackupPlan {
  enabled: boolean
  destinationId: string
  schedule: BackupSchedule
  keep: number
  nextRunAt: string | null
}

/** Sauvegardes d'un environnement, ou de Vercio (null). */
const sameScope = (environmentId: string | null) =>
  environmentId ? eq(backups.environmentId, environmentId) : isNull(backups.environmentId)

/** Prochaine exécution : heure fixe chaque jour (heure du serveur) ou toutes les N heures. */
export function nextRun(schedule: BackupSchedule, from: Date): Date {
  if (schedule.kind === 'interval') return new Date(from.getTime() + schedule.hours * 3_600_000)
  const [hours, minutes] = schedule.time.split(':').map(Number) as [number, number]
  const next = new Date(from)
  next.setHours(hours, minutes, 0, 0)
  if (next <= from) next.setDate(next.getDate() + 1)
  return next
}

export function createStore(row: DestinationRow, box: SecretBox): BackupStore {
  if (row.type === 'local') return new LocalStore(row.config as LocalDestinationConfig)
  const credentials = s3CredentialsSchema.parse(JSON.parse(box.decrypt(row.credentialsEnc!)))
  return new S3Store(row.config as S3DestinationConfig, credentials)
}

/** Erreur lisible renvoyée par une étape, sans pile. */
class StepError extends Error {}

/** Des données ont été remplacées sans pouvoir être remises : l'application reste arrêtée. */
export class DataReplacedError extends StepError {
  constructor(
    message: string,
    readonly safetyBackupId: string | null,
  ) {
    super(message)
  }
}

interface RestoreOutcome {
  error: string | null
  dataChanged: boolean
  stopped: ContainerView[]
}

/**
 * Sauvegardes des environnements : volumes nommés (archive tar) et bases de données (export
 * logique), envoyés vers un dossier du serveur ou un stockage S3, chiffrés si une phrase est
 * définie. Une seule opération (sauvegarde ou restauration) à la fois.
 */
export class BackupService {
  #queue: Promise<void> = Promise.resolve()
  #timer: NodeJS.Timeout | null = null
  #ticking = false
  #vercioRestore: VercioRestoreState | null = null
  readonly #staging: string
  readonly #now: () => Date

  constructor(private readonly options: BackupServiceOptions) {
    this.#staging = join(resolve(options.dataDir), 'backups-tmp')
    this.#now = options.now ?? (() => new Date())
  }

  store(row: DestinationRow): BackupStore {
    return createStore(row, this.options.box)
  }

  passphrase(row: Pick<DestinationRow, 'passphraseEnc'>): string | null {
    return row.passphraseEnc ? this.options.box.decrypt(row.passphraseEnc) : null
  }

  /** Démarrage : les opérations interrompues par un arrêt de Vercio sont closes en échec. */
  async recover(): Promise<void> {
    const { db } = this.options
    const error = 'Interrompue par un redémarrage de Vercio'
    await db
      .update(backups)
      .set({ status: 'failed', error, finishedAt: this.#now() })
      .where(eq(backups.status, 'running'))
    await db
      .update(backupRestores)
      .set({ status: 'failed', error, finishedAt: this.#now() })
      .where(eq(backupRestores.status, 'running'))
    await db
      .update(backupVerifications)
      .set({ status: 'failed', error, finishedAt: this.#now() })
      .where(eq(backupVerifications.status, 'running'))
    await rm(this.#staging, { recursive: true, force: true })
  }

  start(): void {
    void this.#enqueue(() => this.#removeOrphanVerifications())
    this.#timer = setInterval(() => void this.tick(), 60_000)
    this.#timer.unref()
  }

  stop(): void {
    if (this.#timer) clearInterval(this.#timer)
    this.#timer = null
  }

  /** Attend la fin des opérations en cours (tests, arrêt). */
  idle(): Promise<void> {
    return this.#queue
  }

  /** Lance les sauvegardes planifiées arrivées à échéance. */
  async tick(): Promise<void> {
    if (this.#ticking) return
    this.#ticking = true
    try {
      const due = await this.options.db
        .select()
        .from(backupPlans)
        .where(and(eq(backupPlans.enabled, true), lte(backupPlans.nextRunAt, this.#now())))
      const vercio = await this.vercioPlan()
      if (vercio?.enabled && vercio.nextRunAt && new Date(vercio.nextRunAt) <= this.#now()) {
        await this.saveVercioPlan({
          ...vercio,
          nextRunAt: nextRun(vercio.schedule, this.#now()).toISOString(),
        })
        await this.requestVercio('schedule', null).catch((error: unknown) =>
          this.options.log.error({ err: error }, 'Sauvegarde planifiée de Vercio impossible'),
        )
      }
      for (const plan of due) {
        // Échéance suivante fixée tout de suite : pas de doublon si la sauvegarde dure.
        await this.options.db
          .update(backupPlans)
          .set({ nextRunAt: nextRun(plan.schedule as BackupSchedule, this.#now()) })
          .where(eq(backupPlans.environmentId, plan.environmentId))
        await this.request(plan.environmentId, 'schedule', null).catch((error: unknown) =>
          this.options.log.error({ err: error }, 'Sauvegarde planifiée impossible'),
        )
      }
    } finally {
      this.#ticking = false
    }
  }

  // --- Ce qui peut être sauvegardé ------------------------------------------------------

  /** Volumes nommés montés par les conteneurs de l'environnement, et bases reconnues. */
  async candidates(projectSlug: string, environmentSlug: string): Promise<BackupCandidate[]> {
    const { host } = this.options
    const containers = await host.listContainers(composeProjectName(projectSlug, environmentSlug))
    const volumes = new Map<string, { services: Set<string>; databases: Set<string> }>()
    const databases = new Map<string, DatabaseEngine>()
    for (const container of containers) {
      if (container.relayFor) continue
      const engine = databaseEngine(container.image)
      if (engine && container.service) databases.set(container.service, engine)
      const details = await host.containerDetails(container.id)
      for (const mount of details?.mounts ?? []) {
        if (mount.type !== 'volume' || !mount.source) continue
        const entry = volumes.get(mount.source) ?? { services: new Set(), databases: new Set() }
        entry.services.add(container.service)
        if (engine) entry.databases.add(container.service)
        volumes.set(mount.source, entry)
      }
    }
    const items: BackupCandidate[] = [...databases].sort().map(([service, engine]) => ({
      key: `database:${service}`,
      kind: 'database',
      name: service,
      engine,
      services: [service],
      coveredBy: null,
      includedByDefault: true,
    }))
    for (const [name, entry] of [...volumes].sort(([a], [b]) => a.localeCompare(b))) {
      const coveredBy = [...entry.databases].sort()[0] ?? null
      items.push({
        key: `volume:${name}`,
        kind: 'volume',
        name,
        engine: null,
        services: [...entry.services].sort(),
        coveredBy,
        includedByDefault: coveredBy === null,
      })
    }
    return items
  }

  // --- Sauvegarde --------------------------------------------------------------------------

  /** Met une sauvegarde en file ; renvoie son identifiant. */
  async request(environmentId: string, trigger: BackupTrigger, user: User): Promise<string> {
    const { db } = this.options
    const [row] = await db
      .select({
        plan: backupPlans,
        destination: backupDestinations,
        env: environments,
        project: projects,
      })
      .from(backupPlans)
      .innerJoin(backupDestinations, eq(backupDestinations.id, backupPlans.destinationId))
      .innerJoin(environments, eq(environments.id, backupPlans.environmentId))
      .innerJoin(projects, eq(projects.id, environments.projectId))
      .where(eq(backupPlans.environmentId, environmentId))
    if (!row) throw new StepError('Configurez d’abord la sauvegarde de cet environnement')
    const [running] = await db
      .select({ id: backups.id })
      .from(backups)
      .where(and(eq(backups.environmentId, environmentId), eq(backups.status, 'running')))
      .limit(1)
    if (running) return running.id
    const id = await this.#createBackup(
      environmentId,
      `${row.project.slug}/${row.env.slug}`,
      row.destination,
      trigger,
      user,
    )
    void this.#enqueue(() => this.#backup(id))
    return id
  }

  async #createBackup(
    environmentId: string | null,
    folder: string,
    destination: DestinationRow,
    trigger: BackupTrigger,
    user: User,
  ): Promise<string> {
    const { db } = this.options
    const started = this.#now()
    const stamp = started
      .toISOString()
      .replace(/\.\d+Z$/, 'Z')
      .replaceAll(':', '-')
    const [created] = await db
      .insert(backups)
      .values({
        environmentId,
        destinationId: destination.id,
        status: 'running',
        trigger,
        location: '',
        encrypted: !!destination.passphraseEnc,
        userId: user?.id ?? null,
        username: user?.username ?? null,
        startedAt: started,
      })
      .returning({ id: backups.id })
    const id = created!.id
    await db
      .update(backups)
      .set({ location: `${folder}/${stamp}-${id.slice(0, 8)}` })
      .where(eq(backups.id, id))
    return id
  }

  // --- Données et déploiements --------------------------------------------------------------

  async backupBeforeDeploy(
    environmentId: string,
    user: User,
    log: (line: string) => Promise<void>,
  ): Promise<string | null> {
    const [plan] = await this.options.db
      .select()
      .from(backupPlans)
      .where(eq(backupPlans.environmentId, environmentId))
    if (!plan?.beforeDeploy) return null
    return this.#snapshotDatabases(environmentId, plan.destinationId, user, log, { prune: true })
  }

  /**
   * Remet les bases dans l'état de la sauvegarde et laisse l'application arrêtée : relancée ici,
   * la version à quitter rejouerait ses migrations. Les données actuelles sont sauvegardées avant.
   */
  async restoreForRollback(
    backupId: string,
    user: User,
    log: (line: string) => Promise<void>,
  ): Promise<string | null> {
    const { db } = this.options
    const [backup] = await db.select().from(backups).where(eq(backups.id, backupId))
    if (!backup?.environmentId || !backup.destinationId) {
      throw new StepError('Sauvegarde ou destination supprimée')
    }
    const current = await this.#snapshotDatabases(
      backup.environmentId,
      backup.destinationId,
      user,
      log,
      { prune: false },
    )
    await log(`Restauration des données du ${backup.startedAt.toLocaleString('fr-FR')}`)
    return this.#exclusive(async () => {
      const outcome = await this.#restoreDatabases(backup, user)
      if (!outcome.error) {
        await log('Données restaurées')
        return current
      }
      const failure = `Restauration des données impossible : ${outcome.error}`
      if (!outcome.dataChanged) throw new StepError(failure)
      await log(`${failure}. Remise en place des données d’avant…`)
      await this.#putBack(current, user, failure)
      await this.#startAll(outcome.stopped, log)
      throw new StepError(`${failure}. Les données d’avant ont été remises`)
    })
  }

  /** Après un retour arrière raté : données d'avant ce retour, application laissée arrêtée. */
  async putBackData(
    backupId: string,
    user: User,
    log: (line: string) => Promise<void>,
  ): Promise<void> {
    await log('Remise en place des données d’avant le retour arrière')
    await this.#exclusive(() => this.#putBack(backupId, user, 'Retour arrière interrompu'))
    await log('Données remises en place')
  }

  async databasesIn(backupId: string): Promise<string[]> {
    const [backup] = await this.options.db.select().from(backups).where(eq(backups.id, backupId))
    return backup ? savedDatabases(backup).map((item) => item.name) : []
  }

  async #putBack(backupId: string | null, user: User, failure: string): Promise<void> {
    const [backup] = backupId
      ? await this.options.db.select().from(backups).where(eq(backups.id, backupId))
      : []
    if (!backup) {
      throw new DataReplacedError(
        `${failure}. Aucune sauvegarde des données d’avant : elles n’ont pas pu être remises`,
        null,
      )
    }
    const { error } = await this.#restoreDatabases(backup, user)
    if (error) {
      throw new DataReplacedError(
        `${failure}. Les données d’avant n’ont pas pu être remises (${error}) : restaurez la sauvegarde du ${backup.startedAt.toLocaleString('fr-FR')} depuis l’onglet Sauvegardes`,
        backup.id,
      )
    }
  }

  async #restoreDatabases(
    backup: typeof backups.$inferSelect,
    user: User,
  ): Promise<RestoreOutcome> {
    const keys = savedDatabases(backup).map((item) => item.key)
    const restoreId = await this.#createRestore(backup.id, keys, user)
    return this.#restore(restoreId, { restart: false })
  }

  async #startAll(
    containers: ContainerView[],
    log: (line: string) => Promise<void>,
  ): Promise<void> {
    if (!containers.length) return
    await log(`Redémarrage de ${containers.map((item) => item.service).join(', ')}`)
    for (const container of containers) {
      await this.options.host
        .containerAction(container.id, 'start')
        .catch((cause: unknown) => log(`✗ ${container.service} : ${(cause as Error).message}`))
    }
  }

  async #snapshotDatabases(
    environmentId: string,
    destinationId: string,
    user: User,
    log: (line: string) => Promise<void>,
    { prune }: { prune: boolean },
  ): Promise<string | null> {
    const { db } = this.options
    const [row] = await db
      .select({ env: environments, project: projects, destination: backupDestinations })
      .from(environments)
      .innerJoin(projects, eq(projects.id, environments.projectId))
      .innerJoin(backupDestinations, eq(backupDestinations.id, destinationId))
      .where(eq(environments.id, environmentId))
    if (!row) throw new StepError('Destination de sauvegarde introuvable')
    const databases = await this.#runningDatabases(row.project.slug, row.env.slug, environmentId)
    if (!databases.length) {
      await log('Aucune base de données en marche : rien à sauvegarder avant le déploiement')
      return null
    }
    await log(`Sauvegarde avant déploiement : ${databases.map((item) => item.name).join(', ')}`)
    const id = await this.#createBackup(
      environmentId,
      `${row.project.slug}/${row.env.slug}`,
      row.destination,
      'deploy',
      user,
    )
    await this.#enqueue(() => this.#backup(id, { prune }))
    const [done] = await db.select().from(backups).where(eq(backups.id, id))
    if (done?.status !== 'succeeded') {
      const failed = (done?.items as BackupItem[] | undefined)?.find((item) => item.error)
      throw new StepError(
        `Sauvegarde avant déploiement impossible : ${failed?.error ?? done?.error ?? 'échec'}`,
      )
    }
    await log(`Bases sauvegardées (${formatSize(done.sizeBytes)})`)
    return id
  }

  async #runningDatabases(projectSlug: string, environmentSlug: string, environmentId: string) {
    const [plan] = await this.options.db
      .select({ selection: backupPlans.selection })
      .from(backupPlans)
      .where(eq(backupPlans.environmentId, environmentId))
    const containers = await this.options.host.listContainers(
      composeProjectName(projectSlug, environmentSlug),
    )
    const running = new Set(
      containers
        .filter((item) => item.state === 'running' && !item.relayFor)
        .map((item) => item.service),
    )
    return (await this.candidates(projectSlug, environmentSlug)).filter(
      (item) =>
        item.kind === 'database' &&
        running.has(item.name) &&
        isBackupItemIncluded(item, plan?.selection ?? {}),
    )
  }

  #enqueue(task: () => Promise<unknown>): Promise<void> {
    this.#queue = this.#queue.then(task).then(
      () => undefined,
      (error: unknown) => {
        this.options.log.error({ err: error }, 'Opération de sauvegarde en échec')
      },
    )
    return this.#queue
  }

  #exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(task)
    this.#queue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  #docker(
    args: string[],
    io: { stdout?: NodeJS.WritableStream; stdin?: Readable; env?: Record<string, string> } = {},
  ) {
    const errors: string[] = []
    return this.options.runner
      .run('docker', args, {
        cwd: this.options.dataDir,
        env: {
          PATH: process.env.PATH ?? '',
          DOCKER_HOST: `unix://${this.options.dockerSocket}`,
          ...io.env,
        },
        timeoutMs: 6 * 3_600_000,
        onLine: (line, stream) => {
          if (stream === 'stderr' || !io.stdout) errors.push(line.trim())
        },
        ...(io.stdout ? { stdout: io.stdout as never } : {}),
        ...(io.stdin ? { stdin: io.stdin } : {}),
      })
      .then(({ code }) => ({ code, errors: errors.filter(Boolean) }))
  }

  async #backup(id: string, { prune = true } = {}): Promise<void> {
    const { db } = this.options
    const [row] = await db
      .select({
        backup: backups,
        plan: backupPlans,
        destination: backupDestinations,
        env: environments,
        project: projects,
      })
      .from(backups)
      .leftJoin(environments, eq(environments.id, backups.environmentId))
      .leftJoin(projects, eq(projects.id, environments.projectId))
      .leftJoin(backupPlans, eq(backupPlans.environmentId, backups.environmentId))
      .leftJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(eq(backups.id, id))
    if (!row) return
    if (!row.env || !row.project) return this.#backupVercio(row.backup, row.destination)
    const scope = { env: row.env, project: row.project }
    const logs: string[] = []
    const log = async (line: string) => {
      logs.push(`${this.#now().toISOString()} ${line}`)
      await db.update(backups).set({ logs }).where(eq(backups.id, id))
    }
    const items: BackupItem[] = []
    const dir = join(this.#staging, id)
    let error: string | null = null
    try {
      if (!row.destination) throw new StepError('Destination supprimée')
      const store = this.store(row.destination)
      const passphrase = this.passphrase(row.destination)
      const selection = row.plan?.selection ?? {}
      const candidates =
        row.backup.trigger === 'deploy'
          ? await this.#runningDatabases(scope.project.slug, scope.env.slug, scope.env.id)
          : (await this.candidates(scope.project.slug, scope.env.slug)).filter((item) =>
              isBackupItemIncluded(item, selection),
            )
      if (!candidates.length) {
        throw new StepError(
          'Rien à sauvegarder : aucun volume ni base de données (environnement arrêté ou sans données ?)',
        )
      }
      await mkdir(dir, { recursive: true })
      await log(
        `Sauvegarde vers « ${row.destination.name} » (${store.location}), dossier ${row.backup.location}${passphrase ? ', chiffrée' : ''}`,
      )
      const containers = await this.options.host.listContainers(
        composeProjectName(scope.project.slug, scope.env.slug),
      )
      for (const candidate of candidates) {
        const item: BackupItem = {
          key: candidate.key,
          kind: candidate.kind,
          name: candidate.name,
          engine: candidate.engine,
          file: null,
          sizeBytes: 0,
          status: 'failed',
          error: null,
        }
        items.push(item)
        const label =
          candidate.kind === 'volume' ? `volume ${candidate.name}` : `base ${candidate.name}`
        const startedAt = Date.now()
        try {
          const file =
            candidate.kind === 'volume'
              ? `volumes/${candidate.name}.tar.gz`
              : `databases/${candidate.name}.${DUMP_EXTENSION[candidate.engine!]}`
          const staged = join(dir, file.replace('/', '__'))
          await log(`→ ${label}…`)
          if (candidate.kind === 'volume') await this.#dumpVolume(candidate.name, staged)
          else {
            Object.assign(
              item,
              await this.#dumpDatabase(containers, candidate.name, candidate.engine!, staged),
            )
          }
          const target = `${row.backup.location}/${file}${passphrase ? '.enc' : ''}`
          Object.assign(item, await this.#upload(store, target, staged, passphrase))
          await rm(staged, { force: true })
          item.file = file + (passphrase ? '.enc' : '')
          item.status = 'ok'
          await log(
            `✓ ${label} : ${formatSize(item.sizeBytes)} en ${Math.round((Date.now() - startedAt) / 1000)} s`,
          )
        } catch (cause) {
          item.error = (cause as Error).message
          await log(`✗ ${label} : ${item.error}`)
        }
        await db.update(backups).set({ items }).where(eq(backups.id, id))
      }
      const manifest = {
        format: 1,
        vercio: 'sauvegarde',
        project: scope.project.slug,
        environment: scope.env.slug,
        createdAt: row.backup.startedAt.toISOString(),
        encrypted: !!passphrase,
        items,
      }
      await store.put(
        `${row.backup.location}/${MANIFEST}`,
        Readable.from([JSON.stringify(manifest, null, 2)]),
      )
    } catch (cause) {
      error = (cause as Error).message
      await log(`Échec : ${error}`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }

    const ok = items.filter((item) => item.status === 'ok')
    const status: BackupStatus =
      error || !ok.length ? 'failed' : ok.length < items.length ? 'partial' : 'succeeded'
    if (!error && status === 'failed') error = 'Aucun élément sauvegardé'
    if (status === 'partial') error = `${items.length - ok.length} élément(s) en échec`
    const sizeBytes = ok.reduce((sum, item) => sum + item.sizeBytes, 0)
    await log(
      status === 'succeeded'
        ? `Sauvegarde terminée : ${formatSize(sizeBytes)}`
        : `Sauvegarde ${status === 'partial' ? 'incomplète' : 'échouée'}`,
    )
    await db
      .update(backups)
      .set({ status, items, sizeBytes, error, logs, finishedAt: this.#now() })
      .where(eq(backups.id, id))
    await audit(db, {
      userId: row.backup.userId,
      username: row.backup.username ?? 'planification',
      action: 'backup.run',
      target: `${scope.project.slug}/${scope.env.slug}`,
      success: status === 'succeeded',
      details: { backupId: id, status, sizeBytes, trigger: row.backup.trigger },
    })
    if (status !== 'succeeded') {
      await this.options.notifications.notify(
        buildMessage({
          event: 'backup.failed',
          severity: status === 'failed' ? 'critical' : 'warning',
          title: `Sauvegarde ${status === 'failed' ? 'échouée' : 'incomplète'} · ${scope.project.name} / ${scope.env.name}`,
          summary: error ?? '',
          facts: [
            { label: 'Destination', value: row.destination?.name ?? '' },
            { label: 'Éléments', value: `${ok.length}/${items.length}` },
          ],
          details:
            items
              .filter((item) => item.status === 'failed')
              .map((item) => `${item.name} : ${item.error}`)
              .join('\n') || error,
          url: this.options.notifications.link(
            `/projets/${scope.project.slug}?env=${scope.env.slug}&onglet=sauvegardes`,
          ),
          linkLabel: 'Voir les sauvegardes',
          project: { id: scope.project.id, slug: scope.project.slug, name: scope.project.name },
          environment: { id: scope.env.id, slug: scope.env.slug, name: scope.env.name },
          incident: null,
          data: { backupId: id, status },
        }),
      )
    }
    if (prune && status !== 'failed' && row.plan && row.destination) {
      await this.#prune(
        row.backup.environmentId,
        row.backup.trigger === 'deploy'
          ? Math.max(row.plan.keep, MIN_DEPLOY_BACKUPS_KEPT)
          : row.plan.keep,
        row.destination,
        row.backup.trigger === 'deploy',
      )
    }
    await this.#pruneFailed(row.backup.environmentId)
    if (row.backup.trigger === 'schedule' && status !== 'failed' && row.plan?.verifyEveryDays) {
      await this.#verifyIfDue(id, scope.env.id, row.plan.verifyEveryDays)
    }
  }

  // --- Test de restauration ------------------------------------------------------------------

  async #verifyIfDue(backupId: string, environmentId: string, everyDays: number): Promise<void> {
    const since = new Date(this.#now().getTime() - everyDays * DAY_MS + VERIFICATION_SLACK_MS)
    const [recent] = await this.options.db
      .select({ id: backupVerifications.id })
      .from(backupVerifications)
      .where(
        and(
          eq(backupVerifications.environmentId, environmentId),
          gt(backupVerifications.startedAt, since),
        ),
      )
      .limit(1)
    if (!recent) await this.requestVerification(backupId, null)
  }

  async requestVerification(backupId: string, user: User): Promise<string> {
    const { db } = this.options
    const [backup] = await db.select().from(backups).where(eq(backups.id, backupId))
    if (!backup?.environmentId) throw new StepError('Sauvegarde introuvable')
    if (!(backup.items as BackupItem[]).some((item) => item.status === 'ok')) {
      throw new StepError('Cette sauvegarde ne contient aucun élément à tester')
    }
    const [running] = await db
      .select({ id: backupVerifications.id })
      .from(backupVerifications)
      .where(
        and(
          eq(backupVerifications.environmentId, backup.environmentId),
          eq(backupVerifications.status, 'running'),
        ),
      )
      .limit(1)
    if (running) return running.id
    const [created] = await db
      .insert(backupVerifications)
      .values({
        environmentId: backup.environmentId,
        backupId,
        backupStartedAt: backup.startedAt,
        status: 'running',
        username: user?.username ?? null,
        startedAt: this.#now(),
      })
      .returning({ id: backupVerifications.id })
    void this.#enqueue(() => this.#verify(created!.id))
    return created!.id
  }

  async #verify(id: string): Promise<void> {
    const { db } = this.options
    const [row] = await db
      .select({
        verification: backupVerifications,
        backup: backups,
        destination: backupDestinations,
        env: environments,
        project: projects,
      })
      .from(backupVerifications)
      .innerJoin(environments, eq(environments.id, backupVerifications.environmentId))
      .innerJoin(projects, eq(projects.id, environments.projectId))
      .leftJoin(backups, eq(backups.id, backupVerifications.backupId))
      .leftJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(eq(backupVerifications.id, id))
    if (!row) return
    const logs: string[] = []
    const results: BackupVerificationResult[] = []
    const save = (values: Partial<typeof backupVerifications.$inferInsert> = {}) =>
      db
        .update(backupVerifications)
        .set({ logs, results, ...values })
        .where(eq(backupVerifications.id, id))
    const log = async (line: string) => {
      logs.push(`${this.#now().toISOString()} ${line}`)
      await save()
    }
    const dir = join(this.#staging, `verification-${id}`)
    let error: string | null = null
    try {
      if (!row.backup || !row.destination)
        throw new StepError('Sauvegarde ou destination supprimée')
      const store = this.store(row.destination)
      const passphrase = row.backup.encrypted ? this.passphrase(row.destination) : null
      if (row.backup.encrypted && !passphrase) {
        throw new StepError(
          'Sauvegarde chiffrée, mais la destination n’a plus de phrase de chiffrement',
        )
      }
      await mkdir(dir, { recursive: true })
      const containers = await this.options.host.listContainers(
        composeProjectName(row.project.slug, row.env.slug),
      )
      for (const item of (row.backup.items as BackupItem[]).filter(
        (entry) => entry.status === 'ok',
      )) {
        const startedAt = Date.now()
        const result: BackupVerificationResult = {
          key: item.key,
          kind: item.kind,
          name: item.name,
          status: 'failed',
          durationMs: 0,
          tables: null,
          rows: null,
          files: null,
          error: null,
        }
        const file = join(dir, item.key.replace(/[^\w.-]/g, '_'))
        await log(`→ ${item.kind === 'volume' ? 'volume' : 'base'} ${item.name}`)
        try {
          await this.#download(store, `${row.backup.location}/${item.file}`, item, passphrase, file)
          if (item.kind === 'volume') result.files = await this.#readArchive(file)
          else {
            const service = containers.find(
              (entry) => entry.service === item.name && !entry.relayFor,
            )
            Object.assign(result, await this.#restoreElsewhere(id, item, file, service ?? null))
          }
          result.status = 'ok'
        } catch (cause) {
          result.error = (cause as Error).message
        } finally {
          await rm(file, { force: true })
        }
        result.durationMs = Date.now() - startedAt
        results.push(result)
        await log(verificationLine(result))
      }
    } catch (cause) {
      error = (cause as Error).message
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
    const failed = results.filter((item) => item.status === 'failed')
    error ??= failed.length
      ? failed.map((item) => `${item.name} : ${item.error}`).join(' · ')
      : null
    await log(error ? `Test échoué : ${error}` : 'Cette sauvegarde se restaure')
    await save({ status: error ? 'failed' : 'succeeded', error, finishedAt: this.#now() })
    await this.#pruneVerifications(row.env.id)
    await audit(db, {
      username: row.verification.username ?? 'planification',
      action: 'backup.verify',
      target: `${row.project.slug}/${row.env.slug}`,
      success: !error,
      details: { verificationId: id, backupId: row.verification.backupId },
    })
    if (!error) return
    await this.options.notifications.notify(
      buildMessage({
        event: 'backup.failed',
        severity: 'critical',
        title: `Sauvegarde non restaurable · ${row.project.name} / ${row.env.name}`,
        summary: 'Le test de restauration a échoué : cette sauvegarde ne vous protège pas.',
        facts: [
          {
            label: 'Sauvegarde du',
            value: row.verification.backupStartedAt.toLocaleString('fr-FR'),
          },
        ],
        details: error,
        url: this.options.notifications.link(
          `/projets/${row.project.slug}?env=${row.env.slug}&onglet=sauvegardes`,
        ),
        linkLabel: 'Voir les sauvegardes',
        project: { id: row.project.id, slug: row.project.slug, name: row.project.name },
        environment: { id: row.env.id, slug: row.env.slug, name: row.env.name },
        incident: null,
        data: { verificationId: id, backupId: row.verification.backupId },
      }),
    )
  }

  async #readArchive(file: string): Promise<number> {
    const { code, errors: lines } = await this.#docker(
      [
        'run',
        '--rm',
        '-i',
        '--network',
        'none',
        BACKUP_HELPER_IMAGE,
        'sh',
        '-c',
        'set -o pipefail; tar tzf - | wc -l',
      ],
      { stdin: createReadStream(file) },
    )
    const count = Number(lines.at(-1))
    if (code !== 0 || !Number.isInteger(count)) {
      throw new StepError(`archive illisible : ${lines.at(-1) ?? `code ${code}`}`)
    }
    return count
  }

  async #restoreElsewhere(
    verificationId: string,
    item: BackupItem,
    file: string,
    service: ContainerView | null,
  ): Promise<{ tables: number; rows: number }> {
    const engine = item.engine!
    const image = item.image ?? service?.image
    if (!image) throw new StepError('image de la base inconnue (service absent)')
    await this.#requireSpace(engine, file)
    const env = disposableEnv(engine, service ? await this.#containerEnv(service.id) : [])
    const name = `vercio-verification-${verificationId.slice(0, 8)}`
    const failure = (step: string, lines: string[], code: number) =>
      new StepError(`${step} : ${lines.at(-1) ?? `code ${code}`}`)
    try {
      const created = await this.#docker(
        [
          'run',
          '--detach',
          '--name',
          name,
          '--label',
          'vercio.managed=true',
          '--label',
          `${VERIFICATION_LABEL}=${verificationId}`,
          '--network',
          'none',
          '--cpus',
          '1',
          ...Object.keys(env).flatMap((key) => ['-e', key]),
          image,
        ],
        { env },
      )
      if (created.code !== 0) throw failure('base jetable', created.errors, created.code)
      const ready = await this.#docker(['exec', name, 'sh', '-c', readyScript(engine)])
      if (ready.code !== 0)
        throw failure('la base jetable ne démarre pas', ready.errors, ready.code)
      const dump = createReadStream(file)
      const imported = await this.#docker(['exec', '-i', name, 'sh', '-c', restoreScript(engine)], {
        stdin: engine === 'mongo' ? dump : dump.pipe(createGunzip()),
      })
      if (imported.code !== 0) throw failure('import refusé', imported.errors, imported.code)
      const [firstError] = engine === 'postgres' ? importErrors(imported.errors) : []
      if (firstError) throw new StepError(`import incomplet : ${firstError}`)
      const counted = await this.#docker([
        'exec',
        name,
        'sh',
        '-c',
        countScript(engine, { rows: true }),
      ])
      const count = parseCount(counted.errors)
      if (!count) throw failure('relecture impossible', counted.errors, counted.code)
      if (item.tables !== undefined && count.tables < item.tables) {
        throw new StepError(`${count.tables} table(s) retrouvée(s) sur ${item.tables}`)
      }
      return count
    } finally {
      await this.#docker(['rm', '--force', '--volumes', name])
    }
  }

  async #requireSpace(engine: DatabaseEngine, file: string): Promise<void> {
    let expanded = 0
    if (engine === 'mongo') expanded = (await stat(file)).size * MONGO_COMPRESSION_ESTIMATE
    else {
      for await (const chunk of createReadStream(file).pipe(createGunzip())) {
        expanded += (chunk as Buffer).length
      }
    }
    const disk = await statfs(this.#staging)
    const free = disk.bavail * disk.bsize
    const kept = disk.blocks * disk.bsize * FREE_SPACE_KEPT
    if (free - expanded * EXPANSION_RESERVE < kept) {
      throw new StepError(
        `espace disque insuffisant pour tester sans risque (${formatSize(free)} libres, environ ${formatSize(expanded * EXPANSION_RESERVE)} nécessaires)`,
      )
    }
  }

  async #containerEnv(containerId: string): Promise<string[]> {
    const { code, errors: lines } = await this.#docker([
      'inspect',
      '--format',
      '{{json .Config.Env}}',
      containerId,
    ])
    if (code !== 0) return []
    return (JSON.parse(lines.at(-1) ?? 'null') as string[] | null) ?? []
  }

  async #pruneVerifications(environmentId: string): Promise<void> {
    const { db } = this.options
    const kept = db
      .select({ id: backupVerifications.id })
      .from(backupVerifications)
      .where(eq(backupVerifications.environmentId, environmentId))
      .orderBy(desc(backupVerifications.startedAt))
      .limit(VERIFICATIONS_KEPT)
    await db
      .delete(backupVerifications)
      .where(
        and(
          eq(backupVerifications.environmentId, environmentId),
          notInArray(backupVerifications.id, kept),
        ),
      )
  }

  async #removeOrphanVerifications(): Promise<void> {
    await mkdir(this.options.dataDir, { recursive: true })
    const { errors: ids } = await this.#docker([
      'ps',
      '--all',
      '--quiet',
      '--filter',
      `label=${VERIFICATION_LABEL}`,
    ])
    const valid = ids.filter((id) => /^[0-9a-f]{12,64}$/.test(id))
    if (valid.length) await this.#docker(['rm', '--force', '--volumes', ...valid])
  }

  // --- Sauvegarde de Vercio ---------------------------------------------------------------

  async vercioPlan(): Promise<VercioBackupPlan | null> {
    const [row] = await this.options.db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, VERCIO_BACKUP_KEY))
    return (row?.value as VercioBackupPlan | undefined) ?? null
  }

  async saveVercioPlan(plan: VercioBackupPlan | null): Promise<void> {
    const { db } = this.options
    if (!plan) {
      await db.delete(appSettings).where(eq(appSettings.key, VERCIO_BACKUP_KEY))
      return
    }
    await db
      .insert(appSettings)
      .values({ key: VERCIO_BACKUP_KEY, value: plan })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: plan } })
  }

  /** Met en file une sauvegarde de la base de Vercio. */
  async requestVercio(trigger: BackupTrigger, user: User): Promise<string> {
    const { db } = this.options
    const plan = await this.vercioPlan()
    if (!plan) throw new StepError('Configurez d’abord la sauvegarde de Vercio')
    const [destination] = await db
      .select()
      .from(backupDestinations)
      .where(eq(backupDestinations.id, plan.destinationId))
    if (!destination) throw new StepError('Destination supprimée')
    const [running] = await db
      .select({ id: backups.id })
      .from(backups)
      .where(and(isNull(backups.environmentId), eq(backups.status, 'running')))
      .limit(1)
    if (running) return running.id
    const id = await this.#createBackup(null, VERCIO_LOCATION, destination, trigger, user)
    void this.#enqueue(() => this.#backup(id))
    return id
  }

  /** Envoie un fichier (chiffré si besoin) et calcule l'empreinte HMAC de ce qui est stocké. */
  async #upload(
    store: BackupStore,
    key: string,
    staged: string,
    passphrase: string | null,
  ): Promise<{ sizeBytes: number; hmac: string }> {
    const mac = this.options.box.hmac('backup')
    const source = createReadStream(staged)
    const stored = passphrase ? source.pipe(await encryptStream(passphrase)) : source
    const sizeBytes = await store.put(key, stored.pipe(hashing(mac)))
    return { sizeBytes, hmac: mac.digest('hex') }
  }

  /**
   * Télécharge un fichier, vérifie son empreinte avant tout usage (un fichier modifié dans la
   * destination ne doit jamais être restauré), puis le déchiffre.
   */
  async #download(
    store: BackupStore,
    key: string,
    item: BackupItem,
    passphrase: string | null,
    target: string,
  ): Promise<void> {
    if (!item.hmac) {
      throw new StepError(
        `${item.name} : sauvegarde sans empreinte d’intégrité (version antérieure), restauration refusée`,
      )
    }
    const raw = `${target}.brut`
    const mac = this.options.box.hmac('backup')
    await pipeline(await store.get(key), hashing(mac), createWriteStream(raw, { mode: 0o600 }))
    const expected = Buffer.from(item.hmac, 'hex')
    const actual = mac.digest()
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await rm(raw, { force: true })
      throw new StepError(
        `${item.name} : fichier modifié dans la destination depuis la sauvegarde, restauration refusée`,
      )
    }
    const steps: (Readable | Transform | NodeJS.WritableStream)[] = [createReadStream(raw)]
    if (passphrase) steps.push(decryptStream(passphrase))
    steps.push(createWriteStream(target, { mode: 0o600 }))
    try {
      await pipeline(steps as never)
    } finally {
      await rm(raw, { force: true })
    }
  }

  async #backupVercio(
    backup: typeof backups.$inferSelect,
    destination: DestinationRow | null,
  ): Promise<void> {
    const { db } = this.options
    const id = backup.id
    const logs: string[] = []
    const log = async (line: string) => {
      logs.push(`${this.#now().toISOString()} ${line}`)
      await db.update(backups).set({ logs }).where(eq(backups.id, id))
    }
    const item: BackupItem = {
      key: VERCIO_ITEM,
      kind: 'database',
      name: 'vercio',
      engine: 'postgres',
      file: null,
      sizeBytes: 0,
      status: 'failed',
      error: null,
    }
    const dir = join(this.#staging, id)
    let error: string | null = null
    try {
      if (!destination) throw new StepError('Destination supprimée')
      const store = this.store(destination)
      const passphrase = this.passphrase(destination)
      await mkdir(dir, { recursive: true })
      await log(
        `Sauvegarde de Vercio vers « ${destination.name} » (${store.location}), dossier ${backup.location}${passphrase ? ', chiffrée' : ''}`,
      )
      const staged = join(dir, 'vercio.sql.gz')
      await this.#dumpVercio(staged, log)
      const file = `databases/vercio.sql.gz${passphrase ? '.enc' : ''}`
      Object.assign(
        item,
        await this.#upload(store, `${backup.location}/${file}`, staged, passphrase),
      )
      item.migrations = await this.#migrationCount()
      item.file = file
      item.status = 'ok'
      await store.put(
        `${backup.location}/${MANIFEST}`,
        Readable.from([
          JSON.stringify(
            {
              format: 1,
              vercio: 'sauvegarde de Vercio',
              // Restauration refusée si la sauvegarde vient d'une version plus récente.
              migrations: await this.#migrationCount(),
              createdAt: backup.startedAt.toISOString(),
              encrypted: !!passphrase,
              items: [item],
            },
            null,
            2,
          ),
        ]),
      )
      await log(`✓ base de Vercio : ${formatSize(item.sizeBytes)}`)
    } catch (cause) {
      error = item.error = (cause as Error).message
      await log(`Échec : ${error}`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
    const status: BackupStatus = error ? 'failed' : 'succeeded'
    await db
      .update(backups)
      .set({
        status,
        items: [item],
        sizeBytes: item.sizeBytes,
        error,
        logs,
        finishedAt: this.#now(),
      })
      .where(eq(backups.id, id))
    await audit(db, {
      userId: backup.userId,
      username: backup.username ?? 'planification',
      action: 'backup.run',
      target: 'vercio',
      success: !error,
      details: { backupId: id, status, sizeBytes: item.sizeBytes, trigger: backup.trigger },
    })
    if (error) {
      await this.options.notifications.notify(
        buildMessage({
          event: 'backup.failed',
          severity: 'critical',
          title: 'Sauvegarde de Vercio échouée',
          summary: error,
          facts: [{ label: 'Destination', value: destination?.name ?? '' }],
          details: error,
          url: this.options.notifications.link('/parametres#sauvegardes'),
          linkLabel: 'Voir les sauvegardes',
          project: null,
          environment: null,
          incident: null,
          data: { backupId: id, status, scope: 'vercio' },
        }),
      )
    }
    const plan = await this.vercioPlan()
    if (!error && plan && destination) await this.#prune(null, plan.keep, destination)
    await this.#pruneFailed(null)
  }

  /**
   * `pg_dump` dans un conteneur `postgres` de la même version que le serveur, sur le réseau de
   * Vercio (`--network container:<vercio>`) : le nom d'hôte de DATABASE_URL s'y résout comme
   * pour Vercio. Hors conteneur (développement) : réseau de l'hôte.
   */
  async #vercioHelper(): Promise<{ image: string; network: string }> {
    const [version] = (await this.options.db.execute(
      sql`select current_setting('server_version_num')::int / 10000 as major`,
    )) as unknown as { major: number }[]
    const self = await this.#docker(['inspect', '--format', '{{.Id}}', hostname()])
    return {
      image: `postgres:${version?.major ?? 17}`,
      network: self.code === 0 ? `container:${hostname()}` : 'host',
    }
  }

  async #migrationCount(): Promise<number> {
    const [row] = (await this.options.db.execute(
      sql`select count(*)::int as count from drizzle.__drizzle_migrations`,
    )) as unknown as { count: number }[]
    return row?.count ?? 0
  }

  async #dumpVercio(file: string, log: (line: string) => Promise<void>): Promise<void> {
    const { image, network } = await this.#vercioHelper()
    await log(`→ base de Vercio (pg_dump, image ${image})…`)
    const out = createWriteStream(file, { mode: 0o600 })
    const sink = createGzip()
    const written = pipeline(sink, out)
    const { code, errors } = await this.#docker(
      [
        'run',
        '--rm',
        '--network',
        network,
        // Adresse passée par l'environnement : absente de la ligne de commande (`ps`).
        '-e',
        'VERCIO_DUMP_URL',
        image,
        'sh',
        '-c',
        'exec pg_dump --clean --if-exists --no-owner --no-privileges "$VERCIO_DUMP_URL"',
      ],
      { stdout: sink, env: { VERCIO_DUMP_URL: this.options.databaseUrl } },
    )
    await written
    if (code !== 0) {
      throw new StepError(errors.at(-1) ?? `export impossible (code ${code})`)
    }
    if ((await stat(file)).size < 20) throw new StepError('export vide')
  }

  /**
   * Sauvegarde de Vercio avant une mise à jour : dans la destination de la sauvegarde de Vercio
   * si elle est configurée (visible dans l'historique), sinon dans le dossier de données.
   * Renvoie où elle se trouve.
   */
  async safetyBackup(user: User, label: string): Promise<string> {
    const { db } = this.options
    const plan = await this.vercioPlan()
    const [destination] = plan
      ? await db
          .select()
          .from(backupDestinations)
          .where(eq(backupDestinations.id, plan.destinationId))
      : []
    if (destination) {
      const id = await this.#createBackup(null, VERCIO_LOCATION, destination, 'manual', user)
      await this.#backup(id)
      const [done] = await db.select().from(backups).where(eq(backups.id, id))
      if (done?.status !== 'succeeded') {
        throw new StepError(`sauvegarde impossible : ${done?.error ?? 'échec'}`)
      }
      return `destination « ${destination.name} »`
    }
    const dir = join(resolve(this.options.dataDir), 'updates')
    await mkdir(dir, { recursive: true })
    const stamp = this.#now()
      .toISOString()
      .replace(/\.\d+Z$/, 'Z')
      .replaceAll(':', '-')
    const file = join(dir, `vercio-avant-${label}-${stamp}.sql.gz`)
    await this.#dumpVercio(file, async () => {})
    return file
  }

  // --- Restauration de Vercio --------------------------------------------------------------

  /** Restauration de Vercio en cours ou échouée ; une réussite redémarre Vercio. */
  get vercioRestore(): VercioRestoreState | null {
    return this.#vercioRestore
  }

  async requestVercioRestore(backupId: string, user: User): Promise<void> {
    const { db } = this.options
    if (this.#vercioRestore?.status === 'running') {
      throw new StepError('Une restauration de Vercio est déjà en cours')
    }
    const [row] = await db
      .select({ backup: backups, destination: backupDestinations })
      .from(backups)
      .leftJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(and(eq(backups.id, backupId), isNull(backups.environmentId)))
    if (!row) throw new StepError('Sauvegarde introuvable')
    if (!(row.backup.items as BackupItem[]).some((item) => item.status === 'ok')) {
      throw new StepError('Cette sauvegarde ne contient pas la base de Vercio')
    }
    if (!row.destination) throw new StepError('Destination supprimée')
    const [busy] = await db
      .select({ id: deployments.id })
      .from(deployments)
      .where(inArray(deployments.status, ['queued', 'running']))
      .limit(1)
    if (busy) throw new StepError('Un déploiement est en cours : attendez sa fin')
    const [running] = await db
      .select({ id: backups.id })
      .from(backups)
      .where(eq(backups.status, 'running'))
      .limit(1)
    if (running) throw new StepError('Une sauvegarde est en cours : attendez sa fin')
    this.#vercioRestore = {
      backupId,
      status: 'running',
      error: null,
      logs: [],
      startedAt: this.#now().toISOString(),
    }
    void this.#enqueue(() => this.#restoreVercio(backupId, user))
  }

  /**
   * Remplace la base de Vercio par une sauvegarde : contrôle de version, sauvegarde de
   * sécurité, import en une seule transaction (tout ou rien), historique des sauvegardes
   * conservé, puis redémarrage (état en mémoire et sessions repartent de la base restaurée).
   */
  async #restoreVercio(backupId: string, user: User): Promise<void> {
    const { db } = this.options
    const state = this.#vercioRestore!
    const log = (line: string) => {
      state.logs.push(`${this.#now().toISOString()} ${line}`)
    }
    const dir = join(this.#staging, `restauration-vercio-${backupId}`)
    try {
      const [row] = await db
        .select({ backup: backups, destination: backupDestinations })
        .from(backups)
        .innerJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
        .where(eq(backups.id, backupId))
      if (!row) throw new StepError('Sauvegarde ou destination introuvable')
      const { backup, destination } = row
      const store = this.store(destination)
      const item = (backup.items as BackupItem[]).find((entry) => entry.status === 'ok')!
      log(`Restauration de Vercio depuis la sauvegarde du ${backup.startedAt.toISOString()}`)

      // 1. Version (notée en base, pas dans le manifeste de la destination) : une base plus
      //    récente que ce Vercio ne se relit pas.
      if (item.migrations !== undefined && item.migrations > (await this.#migrationCount())) {
        throw new StepError(
          'Sauvegarde faite par une version plus récente de Vercio : mettez Vercio à jour d’abord',
        )
      }

      // 2. Téléchargement et déchiffrement avant de toucher à la base.
      await mkdir(dir, { recursive: true })
      const file = join(dir, 'vercio.sql.gz')
      const passphrase = backup.encrypted ? this.passphrase(destination) : null
      if (backup.encrypted && !passphrase) {
        throw new StepError('Sauvegarde chiffrée, mais la destination n’a plus de phrase')
      }
      log('↓ téléchargement et contrôle d’intégrité…')
      await this.#download(store, `${backup.location}/${item.file}`, item, passphrase, file)

      // 3. Sauvegarde de sécurité de l'état actuel : on peut revenir en arrière.
      log('→ sauvegarde de sécurité de l’état actuel…')
      const plan = await this.vercioPlan()
      const [planDestination] = plan
        ? await db
            .select()
            .from(backupDestinations)
            .where(eq(backupDestinations.id, plan.destinationId))
        : []
      const safetyId = await this.#createBackup(
        null,
        VERCIO_LOCATION,
        planDestination ?? destination,
        'manual',
        user,
      )
      await this.#backup(safetyId)
      const [safety] = await db.select().from(backups).where(eq(backups.id, safetyId))
      if (safety?.status !== 'succeeded') {
        throw new StepError(`sauvegarde de sécurité impossible : ${safety?.error ?? 'échec'}`)
      }
      log(`✓ sauvegarde de sécurité (${formatSize(safety.sizeBytes)})`)

      // 4. Historique : les fichiers restent dans les destinations, on les garde visibles
      //    quelle que soit la date de la base restaurée.
      const history = await db.select().from(backups)

      // 5. Import en une transaction : en cas d'erreur, la base reste telle quelle. La base est
      //    d'abord vidée : la sauvegarde recrée exactement sa version (tables ajoutées depuis
      //    comprises), et les migrations la remettent à niveau au redémarrage qui suit.
      log('→ import de la base…')
      const { image, network } = await this.#vercioHelper()
      const { code, errors } = await this.#docker(
        [
          'run',
          '--rm',
          '-i',
          '--network',
          network,
          '-e',
          'VERCIO_DUMP_URL',
          image,
          'sh',
          '-c',
          'exec psql -X -q -v ON_ERROR_STOP=1 --single-transaction "$VERCIO_DUMP_URL"',
        ],
        {
          stdin: Readable.from(withCleanSlate(createReadStream(file).pipe(createGunzip()))),
          env: { VERCIO_DUMP_URL: this.options.databaseUrl },
        },
      )
      if (code !== 0) {
        const reason =
          errors.filter((line) => /ERROR|FATAL/.test(line)).at(-1) ??
          errors.at(-1) ??
          `code ${code}`
        throw new StepError(`import refusé, base inchangée : ${reason}`)
      }
      await this.#keepHistory(history)
      log('✓ base restaurée')
      await audit(db, {
        userId: null,
        username: user?.username ?? null,
        action: 'backup.restore',
        target: 'vercio',
        success: true,
        details: { backupId, safetyBackupId: safetyId, from: backup.startedAt.toISOString() },
      })
      log('Redémarrage de Vercio…')
      this.options.log.warn('Base de Vercio restaurée : redémarrage')
      this.options.restart()
    } catch (cause) {
      state.status = 'failed'
      state.error = (cause as Error).message
      log(`Échec : ${state.error}`)
      await audit(db, {
        userId: user?.id ?? null,
        username: user?.username ?? null,
        action: 'backup.restore',
        target: 'vercio',
        success: false,
        details: { backupId, error: state.error },
      }).catch(() => {})
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  /** Réinsère l'historique des sauvegardes d'avant la restauration (sans ce qui n'existe plus). */
  async #keepHistory(history: (typeof backups.$inferSelect)[]): Promise<void> {
    const { db } = this.options
    const ids = async (rows: Promise<{ id: string }[]>) => new Set((await rows).map((r) => r.id))
    const envIds = await ids(db.select({ id: environments.id }).from(environments))
    const destinationIds = await ids(
      db.select({ id: backupDestinations.id }).from(backupDestinations),
    )
    const userIds = await ids(db.select({ id: users.id }).from(users))
    for (const row of history) {
      if (row.environmentId && !envIds.has(row.environmentId)) continue
      const values = {
        ...row,
        destinationId:
          row.destinationId && destinationIds.has(row.destinationId) ? row.destinationId : null,
        userId: row.userId && userIds.has(row.userId) ? row.userId : null,
      }
      await db
        .insert(backups)
        .values(values)
        .onConflictDoUpdate({ target: backups.id, set: values })
    }
  }

  async #dumpVolume(volume: string, file: string): Promise<void> {
    const out = createWriteStream(file, { mode: 0o600 })
    const written = finished(out)
    const { code, errors } = await this.#docker(
      [
        'run',
        '--rm',
        '--network',
        'none',
        '-v',
        `${volume}:/data:ro`,
        BACKUP_HELPER_IMAGE,
        'tar',
        'czf',
        '-',
        '-C',
        '/data',
        '.',
      ],
      { stdout: out },
    )
    // Fichier fermé avant de le relire (ou de vider le dossier de travail).
    await written
    if (code !== 0) throw new StepError(errors.at(-1) ?? `copie impossible (code ${code})`)
  }

  async #dumpDatabase(
    containers: ContainerView[],
    service: string,
    engine: DatabaseEngine,
    file: string,
  ): Promise<{ image: string; tables?: number }> {
    const container = containers.find(
      (item) => item.service === service && item.state === 'running' && !item.relayFor,
    )
    if (!container) throw new StepError('service arrêté : démarrez-le pour exporter la base')
    const counted = await this.#docker([
      'exec',
      container.id,
      'sh',
      '-c',
      countScript(engine, { rows: false }),
    ])
    const count = parseCount(counted.errors)
    const out = createWriteStream(file, { mode: 0o600 })
    const sink = engine === 'mongo' ? null : createGzip()
    const written = sink ? pipeline(sink, out) : finished(out)
    const { code, errors } = await this.#docker(
      ['exec', container.id, 'sh', '-c', dumpScript(engine)],
      { stdout: sink ?? out },
    )
    await written
    if (code !== 0) {
      throw new StepError(
        errors.filter((line) => !/warning/i.test(line)).at(-1) ??
          `export impossible (code ${code})`,
      )
    }
    if ((await stat(file)).size < 20) throw new StepError('export vide')
    return { image: container.image, ...(count ? { tables: count.tables } : {}) }
  }

  /** Garde les `keep` dernières sauvegardes réussies (ou incomplètes) de l'environnement. */
  async #prune(
    environmentId: string | null,
    keep: number,
    destination: DestinationRow,
    deploy = false,
  ): Promise<void> {
    const { db } = this.options
    const rows = await db
      .select({ id: backups.id, location: backups.location, destinationId: backups.destinationId })
      .from(backups)
      .where(
        and(
          sameScope(environmentId),
          inArray(backups.status, ['succeeded', 'partial']),
          deploy ? eq(backups.trigger, 'deploy') : ne(backups.trigger, 'deploy'),
        ),
      )
      .orderBy(desc(backups.startedAt))
    for (const old of rows.slice(keep)) {
      try {
        // Sauvegarde envoyée ailleurs (destination changée) : on la retire de cette destination-là.
        const [target] =
          old.destinationId === destination.id
            ? [destination]
            : old.destinationId
              ? await db
                  .select()
                  .from(backupDestinations)
                  .where(eq(backupDestinations.id, old.destinationId))
              : []
        if (target) await this.store(target).removeFolder(old.location)
        await db.delete(backups).where(eq(backups.id, old.id))
      } catch (error) {
        this.options.log.warn({ err: error, backup: old.id }, 'Ancienne sauvegarde non supprimée')
      }
    }
  }

  async #pruneFailed(environmentId: string | null): Promise<void> {
    const { db } = this.options
    const failed = await db
      .select({ id: backups.id })
      .from(backups)
      .where(and(sameScope(environmentId), eq(backups.status, 'failed')))
      .orderBy(desc(backups.startedAt))
    const old = failed.slice(FAILED_KEPT).map((row) => row.id)
    if (old.length) await db.delete(backups).where(inArray(backups.id, old))
  }

  /** Supprime une sauvegarde de l'historique et de sa destination. */
  async remove(id: string): Promise<void> {
    const { db } = this.options
    const [row] = await db
      .select({ backup: backups, destination: backupDestinations })
      .from(backups)
      .leftJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(eq(backups.id, id))
    if (!row) return
    if (row.backup.status === 'running') throw new StepError('Sauvegarde en cours')
    if (row.destination && row.backup.location) {
      await this.store(row.destination).removeFolder(row.backup.location)
    }
    await db.delete(backups).where(eq(backups.id, id))
  }

  /** Fichier d'une sauvegarde, déchiffré. */
  async download(id: string, key: string): Promise<{ stream: Readable; name: string }> {
    const { db } = this.options
    const [row] = await db
      .select({ backup: backups, destination: backupDestinations })
      .from(backups)
      .leftJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(eq(backups.id, id))
    const item = (row?.backup.items as BackupItem[] | undefined)?.find(
      (entry) => entry.key === key && entry.status === 'ok' && entry.file,
    )
    if (!row || !item) throw new StepError('Fichier introuvable')
    return this.#open(row.backup, row.destination, item.file!)
  }

  async #open(
    backup: { location: string; encrypted: boolean },
    destination: DestinationRow | null,
    file: string,
  ): Promise<{ stream: Readable; name: string }> {
    if (!destination) throw new StepError('Destination supprimée')
    const raw = await this.store(destination).get(`${backup.location}/${file}`)
    const name = file
      .split('/')
      .at(-1)!
      .replace(/\.enc$/, '')
    if (!backup.encrypted) return { stream: raw, name }
    const passphrase = this.passphrase(destination)
    if (!passphrase) {
      throw new StepError(
        'Sauvegarde chiffrée, mais la destination n’a plus de phrase de chiffrement',
      )
    }
    const plain = decryptStream(passphrase)
    raw.on('error', (error) => plain.destroy(error))
    return { stream: raw.pipe(plain), name }
  }

  // --- Environnements supprimés ------------------------------------------------------------

  /** À appeler avant de supprimer des environnements : leurs sauvegardes restent accessibles. */
  async keepOrphans(environmentIds: string[], tx: Transaction): Promise<void> {
    if (!environmentIds.length) return
    const rows = await tx
      .select({ backup: backups, env: environments, project: projects })
      .from(backups)
      .innerJoin(environments, eq(environments.id, backups.environmentId))
      .innerJoin(projects, eq(projects.id, environments.projectId))
      .where(
        and(
          inArray(backups.environmentId, environmentIds),
          inArray(backups.status, ['succeeded', 'partial']),
        ),
      )
    if (!rows.length) return
    await tx.insert(orphanBackups).values(
      rows.map(({ backup, env, project }) => ({
        id: backup.id,
        projectSlug: project.slug,
        projectName: project.name,
        environmentSlug: env.slug,
        environmentName: env.name,
        destinationId: backup.destinationId,
        location: backup.location,
        encrypted: backup.encrypted,
        items: backup.items as BackupItem[],
        sizeBytes: backup.sizeBytes,
        startedAt: backup.startedAt,
      })),
    )
  }

  async #orphan(id: string) {
    const [row] = await this.options.db
      .select({ backup: orphanBackups, destination: backupDestinations })
      .from(orphanBackups)
      .leftJoin(backupDestinations, eq(backupDestinations.id, orphanBackups.destinationId))
      .where(eq(orphanBackups.id, id))
    if (!row) throw new StepError('Sauvegarde introuvable')
    return row
  }

  async downloadOrphan(id: string, key: string): Promise<{ stream: Readable; name: string }> {
    const { backup, destination } = await this.#orphan(id)
    const item = backup.items.find((entry) => entry.key === key && entry.status === 'ok')
    if (!item?.file) throw new StepError('Fichier introuvable')
    return this.#open(backup, destination, item.file)
  }

  async removeOrphan(id: string): Promise<void> {
    const { backup, destination } = await this.#orphan(id)
    if (destination && backup.location) await this.store(destination).removeFolder(backup.location)
    await this.options.db.delete(orphanBackups).where(eq(orphanBackups.id, id))
  }

  // --- Restauration ------------------------------------------------------------------------

  async requestRestore(backupId: string, keys: string[], user: User): Promise<string> {
    const { db } = this.options
    const [row] = await db.select().from(backups).where(eq(backups.id, backupId))
    if (!row) throw new StepError('Sauvegarde introuvable')
    if (!row.environmentId) {
      throw new StepError('La base de Vercio se restaure à la main (voir le README)')
    }
    const environmentId = row.environmentId
    const available = (row.items as BackupItem[]).filter((item) => item.status === 'ok')
    const unknown = keys.filter((key) => !available.some((item) => item.key === key))
    if (unknown.length) throw new StepError(`Élément absent de la sauvegarde : ${unknown[0]}`)
    const [busy] = await db
      .select({ id: backupRestores.id })
      .from(backupRestores)
      .innerJoin(backups, eq(backups.id, backupRestores.backupId))
      .where(and(eq(backups.environmentId, environmentId), eq(backupRestores.status, 'running')))
      .limit(1)
    if (busy) throw new StepError('Une restauration est déjà en cours sur cet environnement')
    const id = await this.#createRestore(backupId, keys, user)
    void this.#enqueue(() => this.#restore(id))
    return id
  }

  async #createRestore(backupId: string, keys: string[], user: User): Promise<string> {
    const [created] = await this.options.db
      .insert(backupRestores)
      .values({
        backupId,
        status: 'running',
        items: keys,
        userId: user?.id ?? null,
        username: user?.username ?? null,
        startedAt: this.#now(),
      })
      .returning({ id: backupRestores.id })
    return created!.id
  }

  async #restore(restoreId: string, { restart = true } = {}): Promise<RestoreOutcome> {
    const { db, host } = this.options
    const [row] = await db
      .select({
        restore: backupRestores,
        backup: backups,
        destination: backupDestinations,
        env: environments,
        project: projects,
      })
      .from(backupRestores)
      .innerJoin(backups, eq(backups.id, backupRestores.backupId))
      .innerJoin(environments, eq(environments.id, backups.environmentId))
      .innerJoin(projects, eq(projects.id, environments.projectId))
      .leftJoin(backupDestinations, eq(backupDestinations.id, backups.destinationId))
      .where(eq(backupRestores.id, restoreId))
    if (!row) return { error: 'Sauvegarde introuvable', dataChanged: false, stopped: [] }
    const logs: string[] = []
    const log = async (line: string) => {
      logs.push(`${this.#now().toISOString()} ${line}`)
      await db.update(backupRestores).set({ logs }).where(eq(backupRestores.id, restoreId))
    }
    const dir = join(this.#staging, `restauration-${restoreId}`)
    const keys = new Set(row.restore.items)
    const items = (row.backup.items as BackupItem[]).filter((item) => keys.has(item.key))
    const name = composeProjectName(row.project.slug, row.env.slug)
    let error: string | null = null
    // Conteneurs arrêtés par la restauration : redémarrés à la fin, même en cas d'échec.
    let toRestart: ContainerView[] = []
    let dataChanged = false
    try {
      if (!row.destination) throw new StepError('Destination supprimée')
      const store = this.store(row.destination)
      const passphrase = row.backup.encrypted ? this.passphrase(row.destination) : null
      if (row.backup.encrypted && !passphrase) {
        throw new StepError(
          'Sauvegarde chiffrée, mais la destination n’a plus de phrase de chiffrement',
        )
      }
      await mkdir(dir, { recursive: true })
      await log(`Restauration de la sauvegarde du ${row.backup.startedAt.toISOString()}`)

      // 1. Téléchargement (et déchiffrement) avant de toucher à quoi que ce soit.
      const staged = new Map<string, string>()
      for (const item of items) {
        const file = join(dir, item.file!.replaceAll('/', '__').replace(/\.enc$/, ''))
        await log(`↓ ${item.name}…`)
        await this.#download(store, `${row.backup.location}/${item.file}`, item, passphrase, file)
        staged.set(item.key, file)
      }

      // 2. Arrêt de l'environnement (les bases à réimporter restent en marche).
      const containers = (await host.listContainers(name)).filter(
        (item) => item.state === 'running',
      )
      const databases = new Set(
        items.filter((item) => item.kind === 'database').map((item) => item.name),
      )
      const volumes = new Set(
        items.filter((item) => item.kind === 'volume').map((item) => item.name),
      )
      const usesRestoredVolume = async (container: ContainerView) => {
        const details = await host.containerDetails(container.id)
        return (details?.mounts ?? []).some((mount) => volumes.has(mount.source))
      }
      const stopped: ContainerView[] = []
      for (const container of containers) {
        if (databases.has(container.service) && !(await usesRestoredVolume(container))) continue
        stopped.push(container)
      }
      toRestart = stopped
      if (stopped.length) {
        await log(`Arrêt de ${stopped.map((item) => item.service).join(', ')}`)
        await Promise.all(stopped.map((item) => host.containerAction(item.id, 'stop')))
      }

      // 3. Volumes : contenu remplacé.
      for (const item of items.filter((entry) => entry.kind === 'volume')) {
        await log(`→ volume ${item.name}`)
        dataChanged = true
        const { code, errors } = await this.#docker(
          [
            'run',
            '--rm',
            '-i',
            '--network',
            'none',
            '-v',
            `${item.name}:/data`,
            BACKUP_HELPER_IMAGE,
            'sh',
            '-c',
            'find /data -mindepth 1 -delete && tar xzf - -C /data',
          ],
          { stdin: createReadStream(staged.get(item.key)!) },
        )
        if (code !== 0)
          throw new StepError(`volume ${item.name} : ${errors.at(-1) ?? `code ${code}`}`)
      }

      // 4. Bases : le conteneur doit tourner (relancé s'il utilisait un volume restauré).
      for (const item of items.filter((entry) => entry.kind === 'database')) {
        let container = (await host.listContainers(name)).find(
          (entry) => entry.service === item.name && !entry.relayFor,
        )
        if (!container) throw new StepError(`base ${item.name} : conteneur introuvable`)
        if (container.state !== 'running') {
          await host.containerAction(container.id, 'start')
          toRestart = toRestart.filter((entry) => entry.id !== container!.id)
          container = { ...container, state: 'running' }
        }
        await log(`→ base ${item.name}`)
        dataChanged = true
        const file = createReadStream(staged.get(item.key)!)
        const input = item.engine === 'mongo' ? file : file.pipe(createGunzip())
        const { code, errors } = await this.#docker(
          ['exec', '-i', container.id, 'sh', '-c', restoreScript(item.engine!)],
          { stdin: input },
        )
        if (code !== 0)
          throw new StepError(`base ${item.name} : ${errors.at(-1) ?? `code ${code}`}`)
        const warnings = importErrors(errors)
        if (warnings.length)
          await log(`  ${warnings.length} avertissement(s), ex. : ${warnings[0]}`)
      }
    } catch (cause) {
      error = (cause as Error).message
      await log(`Échec : ${error}`)
    } finally {
      await rm(dir, { recursive: true, force: true })
      if (restart || !dataChanged) await this.#startAll(toRestart, log)
    }
    await log(error ? 'Restauration échouée' : 'Restauration terminée')
    await db
      .update(backupRestores)
      .set({ status: error ? 'failed' : 'succeeded', error, logs, finishedAt: this.#now() })
      .where(eq(backupRestores.id, restoreId))
    await audit(db, {
      userId: row.restore.userId,
      username: row.restore.username,
      action: 'backup.restore',
      target: `${row.project.slug}/${row.env.slug}`,
      success: !error,
      details: { backupId: row.backup.id, restoreId, items: row.restore.items },
    })
    return { error, dataChanged, stopped: toRestart }
  }

  /** Destinations utilisées par un plan : suppression interdite. */
  async destinationInUse(id: string): Promise<boolean> {
    const [used] = await this.options.db
      .select({ id: backupPlans.environmentId })
      .from(backupPlans)
      .where(eq(backupPlans.destinationId, id))
      .limit(1)
    return !!used || (await this.vercioPlan())?.destinationId === id
  }
}

/** Laisse passer les données en alimentant l'empreinte. */
function hashing(mac: Hmac): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      mac.update(chunk)
      callback(null, chunk)
    },
  })
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  const units = ['Kio', 'Mio', 'Gio', 'Tio']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0).replace('.', ',')} ${units[unit]}`
}

function verificationLine(result: BackupVerificationResult): string {
  const seconds = `${Math.max(1, Math.round(result.durationMs / 1000))} s`
  if (result.error) return `✗ ${result.name} : ${result.error}`
  if (result.kind === 'volume')
    return `✓ ${result.name} : ${result.files} fichiers relus en ${seconds}`
  return `✓ ${result.name} : ${result.tables} tables, ${result.rows} lignes restaurées en ${seconds}`
}

function savedDatabases(backup: typeof backups.$inferSelect): BackupItem[] {
  return (backup.items as BackupItem[]).filter(
    (item) => item.kind === 'database' && item.status === 'ok',
  )
}

export { StepError as BackupError }

/** Avant l'import d'une sauvegarde de Vercio : schémas vidés, dans la même transaction. */
export const CLEAN_SLATE_SQL =
  'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;\n'

async function* withCleanSlate(dump: AsyncIterable<Buffer | string>) {
  yield Buffer.from(CLEAN_SLATE_SQL)
  yield* dump
}
