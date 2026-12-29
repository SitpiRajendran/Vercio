import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { inArray, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import {
  resolveImageReference,
  type DatabaseUpdateRun,
  type DatabaseUpdateStatus,
  type UpdatePhase,
} from '@vercio/shared'
import type { BackupService } from '../backups/service.js'
import type { Database } from '../db/client.js'
import { deployments } from '../db/schema.js'
import type { HostDriver, RunningImage } from '../docker/host-driver.js'
import { audit } from '../lib/audit.js'
import { composeInstallation, UpdateError, type Installation } from './installation.js'
import { UPDATE_HELPER_IMAGE } from './service.js'

const FINISHED: UpdatePhase[] = ['done', 'failed', 'rolled_back']
const LATEST_TTL_MS = 10 * 60 * 1000
/** Conteneur auxiliaire disparu sans compte rendu (serveur redémarré…). */
const ABANDONED_MS = 30 * 60 * 1000

export interface DatabaseUpdateOptions {
  db: Database
  host: HostDriver
  backups: BackupService
  dataDir: string
  databaseUrl: string
  /** VERCIO_UPDATE_CHECK=false : aucun accès sortant. */
  enabled: boolean
  isLatest: (row: RunningImage) => Promise<boolean | null>
  log: FastifyBaseLogger
}

interface Target {
  installation: Installation
  container: RunningImage
}

/**
 * Correctifs du PostgreSQL de Vercio, sans changer de version majeure. Après une sauvegarde, un
 * conteneur auxiliaire arrête Vercio, remplace la base, puis relance Vercio dans tous les cas :
 * son verrou « une seule instance » ne survivrait pas à un redémarrage de la base.
 */
export class DatabaseUpdateService {
  #run: DatabaseUpdateRun | null = null
  #latest: { imageId: string; value: boolean | null; at: number } | null = null
  readonly #dir: string

  constructor(private readonly options: DatabaseUpdateOptions) {
    this.#dir = join(resolve(options.dataDir), 'updates')
  }

  get #runFile() {
    return join(this.#dir, 'database-run.json')
  }

  get #helperFile() {
    return join(this.#dir, 'database-helper.json')
  }

  async recover(): Promise<void> {
    const run = await readJson<DatabaseUpdateRun>(this.#runFile)
    if (run?.phase === 'backup') {
      await this.#finish(run, 'failed', 'La mise à jour ne s’est pas terminée')
    }
    this.#run = run
    await this.#refresh()
  }

  async isRunning(): Promise<boolean> {
    await this.#refresh()
    return this.#run !== null && !FINISHED.includes(this.#run.phase)
  }

  async status(): Promise<DatabaseUpdateStatus> {
    await this.#refresh()
    let target: Target | null = null
    let reason: string | null = null
    try {
      target = await this.#target()
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error)
    }
    return {
      version: await this.#version(),
      image: target?.container.image ?? null,
      available: target ? await this.#available(target.container) : null,
      canUpdate: target !== null,
      reason,
      run: this.#run,
    }
  }

  async update(user: { id: string; username: string }, ip: string): Promise<void> {
    if (await this.isRunning()) throw new UpdateError('Une mise à jour est déjà en cours')
    const target = await this.#target()
    const [busy] = await this.options.db
      .select({ id: deployments.id })
      .from(deployments)
      .where(inArray(deployments.status, ['queued', 'running']))
      .limit(1)
    if (busy) throw new UpdateError('Un déploiement est en cours : attendez sa fin')
    const run: DatabaseUpdateRun = {
      from: await this.#version(),
      to: null,
      phase: 'backup',
      message: null,
      backup: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
    }
    this.#run = run
    await this.#save(run)
    await audit(this.options.db, {
      userId: user.id,
      username: user.username,
      action: 'vercio.database_update.start',
      target: target.container.image,
      ip,
      success: true,
    })
    void this.#execute(run, target, user).catch(async (error: unknown) => {
      this.options.log.error({ err: error }, 'Mise à jour de la base de Vercio impossible')
      await this.#finish(
        run,
        'failed',
        error instanceof Error ? error.message : String(error),
      ).catch(() => {})
    })
  }

  async #execute(
    run: DatabaseUpdateRun,
    { installation, container }: Target,
    user: { id: string; username: string },
  ): Promise<void> {
    run.backup = await this.options.backups.safetyBackup(user, `postgres-${run.from}`)
    await rm(this.#helperFile, { force: true })
    run.phase = 'starting'
    await this.#save(run)
    const url = new URL(this.options.databaseUrl)
    await this.options.host.runDetached({
      image: UPDATE_HELPER_IMAGE,
      command: ['sh', '-c', DATABASE_HELPER_SCRIPT],
      env: {
        PROJECT: installation.project,
        SERVICE: installation.service,
        DATABASE: container.service,
        VERCIO_DB_USER: decodeURIComponent(url.username),
        VERCIO_DB_NAME: decodeURIComponent(url.pathname.slice(1)),
        WORKDIR: installation.workingDir,
        FILES: installation.configFiles.join(','),
        STATUS_FILE: '/vercio-updates/database-helper.json',
      },
      binds: [
        `${installation.socketOnHost}:/var/run/docker.sock`,
        `${installation.workingDir}:${installation.workingDir}`,
        `${installation.dataDirOnHost}/updates:/vercio-updates`,
      ],
      labels: { 'vercio.managed': 'true', 'vercio.update': 'postgres' },
    })
  }

  async #target(): Promise<Target> {
    if (!this.options.enabled) {
      throw new UpdateError('Vérification désactivée (VERCIO_UPDATE_CHECK=false)')
    }
    const self = await this.options.host.selfContainer().catch(() => {
      throw new UpdateError('Docker injoignable')
    })
    if (!self) throw new UpdateError('Vercio ne tourne pas dans un conteneur')
    const installation = composeInstallation(self, this.options.dataDir)
    const service = new URL(this.options.databaseUrl).hostname
    const container = (
      await this.options.host.runningImages(`com.docker.compose.project=${installation.project}`)
    ).find((row) => row.service === service)
    if (!container) {
      throw new UpdateError(
        'La base n’est pas dans l’installation de Vercio : à mettre à jour à part',
      )
    }
    const reference = resolveImageReference(container.image)
    if (reference?.registry !== 'docker.io' || reference.repository !== 'library/postgres') {
      throw new UpdateError(
        `Image ${container.image} : seule l’image officielle postgres est mise à jour`,
      )
    }
    return { installation, container }
  }

  async #available(container: RunningImage): Promise<boolean | null> {
    const known = this.#latest
    if (known?.imageId === container.imageId && Date.now() - known.at < LATEST_TTL_MS) {
      return known.value === null ? null : !known.value
    }
    const value = await this.options.isLatest(container).catch((error: unknown) => {
      this.options.log.warn({ err: error }, 'Image de la base de Vercio non vérifiée')
      return null
    })
    this.#latest = { imageId: container.imageId, value, at: Date.now() }
    return value === null ? null : !value
  }

  async #version(): Promise<string> {
    const [row] = (await this.options.db.execute(
      sql`select current_setting('server_version') as version`,
    )) as unknown as { version: string }[]
    return row!.version.split(' ')[0]!
  }

  /** L'étape vient du conteneur auxiliaire dès qu'il a pris la suite. */
  async #refresh(): Promise<void> {
    const run = this.#run
    if (!run || run.phase === 'backup' || FINISHED.includes(run.phase)) return
    const helper = await readJson<{ phase: UpdatePhase; message: string }>(this.#helperFile)
    if (helper && FINISHED.includes(helper.phase)) {
      await this.#finish(run, helper.phase, helper.message || null)
    } else if (Date.now() - Date.parse(run.startedAt) > ABANDONED_MS) {
      await this.#finish(run, 'failed', 'La mise à jour ne s’est pas terminée')
    } else if (helper) {
      run.phase = helper.phase
    }
  }

  async #finish(run: DatabaseUpdateRun, phase: UpdatePhase, message: string | null): Promise<void> {
    const to = await this.#version()
    if (FINISHED.includes(run.phase)) return
    Object.assign(run, { phase, message, to, finishedAt: new Date().toISOString() })
    await this.#save(run)
    await audit(this.options.db, {
      action: 'vercio.database_update',
      target: `PostgreSQL ${run.from} → ${to}`,
      success: phase === 'done',
      details: { phase, message },
    })
  }

  async #save(run: DatabaseUpdateRun): Promise<void> {
    await mkdir(this.#dir, { recursive: true })
    await writeFile(this.#runFile, JSON.stringify(run, null, 2))
  }
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return null
  }
}

/**
 * Script du conteneur auxiliaire. Rien n'est arrêté tant que la nouvelle image n'est pas
 * téléchargée et de la même version majeure : un tag comme `latest` peut en changer.
 */
export const DATABASE_HELPER_SCRIPT = String.raw`
set -u
PREVIOUS=vercio-db-previous
status() { printf '{"phase":"%s","message":"%s"}\n' "$1" "$2" > "$STATUS_FILE.tmp" && mv "$STATUS_FILE.tmp" "$STATUS_FILE"; }
fail() { status failed "$1"; exit 1; }
cd "$WORKDIR" || fail "Dossier d’installation introuvable"
FLAGS="-p $PROJECT"
for file in $(echo "$FILES" | tr ',' ' '); do FLAGS="$FLAGS -f $file"; done
major() { docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$1" | sed -n 's/^PG_MAJOR=//p'; }

container=$(docker compose $FLAGS ps -q "$DATABASE")
[ -n "$container" ] || fail "Conteneur de la base introuvable"
image=$(docker inspect -f '{{.Config.Image}}' "$container")
old=$(docker inspect -f '{{.Image}}' "$container")
docker compose $FLAGS config --images "$DATABASE" | grep -qxF "$image" \
  || fail "L’image de la base n’est plus $image dans le fichier Compose : mettez à jour avec docker compose"
docker tag "$old" "$PREVIOUS" || fail "Image actuelle de la base introuvable"

status pulling ""
docker pull "$image" || fail "Téléchargement de l’image $image impossible"
if [ "$(docker image inspect -f '{{.Id}}' "$image")" = "$old" ]; then
  docker rmi "$PREVIOUS"
  status done ""
  exit 0
fi
if [ -z "$(major "$old")" ] || [ "$(major "$old")" != "$(major "$image")" ]; then
  docker tag "$PREVIOUS" "$image"
  docker rmi "$PREVIOUS"
  fail "$image a changé de version majeure de PostgreSQL : rien n’a été changé"
fi

replace_database() {
  docker compose $FLAGS up -d -t 60 --no-deps "$DATABASE" || return 1
  tries=0
  while [ $tries -lt 60 ]; do
    docker exec "$(docker compose $FLAGS ps -q "$DATABASE")" pg_isready -q && return 0
    tries=$((tries + 1)); sleep 2
  done
  return 1
}

in_database() { docker exec -i "$(docker compose $FLAGS ps -q "$DATABASE")" "$@"; }
query() { echo "$1" | in_database psql -v ON_ERROR_STOP=1 -qAt -U "$VERCIO_DB_USER" -d "$VERCIO_DB_NAME"; }

# Une autre version de Debian dans l’image trie le texte autrement : les index existants seraient faux.
reindex_if_needed() {
  outdated=$(query "select datcollversion is distinct from pg_database_collation_actual_version(oid) from pg_database where datname = current_database()") || return 1
  [ "$outdated" = t ] || [ "$1" = always ] || return 0
  reindexed=always
  in_database reindexdb -q --all -U "$VERCIO_DB_USER" || return 1
  query "select format('alter database %I refresh collation version', datname) from pg_database where datallowconn \\gexec"
}

vercio=$(docker compose $FLAGS ps -q "$SERVICE")
[ -n "$vercio" ] || fail "Conteneur de Vercio introuvable"
trap 'docker start "$vercio"' EXIT
status restarting ""
reindexed=no
docker compose $FLAGS stop -t 30 "$SERVICE" || fail "Arrêt de Vercio impossible"
if replace_database && reindex_if_needed no; then
  docker rmi "$PREVIOUS"
  status done ""
  exit 0
fi
docker tag "$PREVIOUS" "$image"
if replace_database && reindex_if_needed "$reindexed"; then
  docker rmi "$PREVIOUS"
  status rolled_back "La nouvelle image n’a pas fonctionné : retour à la précédente"
else
  status failed "La base ne redémarre pas : voir docker compose logs $DATABASE"
fi
`
