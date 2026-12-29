import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, posix, resolve } from 'node:path'
import type { FastifyBaseLogger } from 'fastify'
import { inArray } from 'drizzle-orm'
import {
  DOCKER_UPGRADE_FINISHED,
  type DockerEngineStatus,
  type DockerUpgradePhase,
  type DockerUpgradeRun,
} from '@vercio/shared'
import type { Database } from '../db/client.js'
import { deployments } from '../db/schema.js'
import type { HostDriver } from '../docker/host-driver.js'
import { audit } from '../lib/audit.js'
import { buildMessage } from '../notifications/message.js'
import type { NotificationService } from '../notifications/service.js'
import { UPDATE_HELPER_IMAGE } from './service.js'

/** Paquets du dépôt officiel de Docker, mis à jour ensemble. */
export const DOCKER_PACKAGES = [
  'docker-ce',
  'docker-ce-cli',
  'containerd.io',
  'docker-buildx-plugin',
  'docker-compose-plugin',
] as const

const PROBE_TTL_MS = 10 * 60 * 1000
/** Attente d'un conteneur auxiliaire synchrone (téléchargement de son image compris). */
const HELPER_TIMEOUT_MS = 120_000

type User = { id: string; username: string }
type PackageManager = NonNullable<DockerEngineStatus['packageManager']>

export class DockerEngineError extends Error {}

export interface DockerEngineUpdaterOptions {
  db: Database
  host: HostDriver
  dataDir: string
  notifications?: NotificationService | null
  log: FastifyBaseLogger
  /** Dernière version stable connue (vérification des mises à jour), pour l'affichage. */
  latestVersion?: () => string | null
  /** Tests : attente des fichiers écrits par l'hôte. */
  pollMs?: number
  helperTimeoutMs?: number
}

interface Probe {
  packageManager: PackageManager | null
  systemd: boolean
  packages: Record<string, string>
  /** Contenu de /etc/docker/daemon.json ; null s'il n'existe pas. */
  daemonJson: string | null
  probedAt: string
}

/** Ce que Vercio garde de la dernière opération (fichier run.json de son dossier de données). */
interface StoredRun extends Omit<DockerUpgradeRun, 'phase' | 'message' | 'log'> {
  phase: DockerUpgradePhase
  message: string | null
  /** Versions installées avant la mise à jour : cible d'un retour arrière. */
  previous: { version: string | null; packages: Record<string, string> } | null
  reported: boolean
}

/**
 * Mise à jour du moteur Docker de l'hôte, depuis l'interface. Le démon redémarre (et Vercio
 * avec lui) : un conteneur auxiliaire privilégié confie donc le travail à systemd sur l'hôte
 * (`systemd-run`), qui survit au redémarrage. Le script note les versions installées, met à
 * jour par apt ou dnf, attend que Docker et Vercio repartent (3 min), sinon réinstalle les
 * versions précédentes. Un retour arrière manuel reste possible ensuite.
 */
export class DockerEngineUpdater {
  #probe: Probe | null = null
  #probing: Promise<Probe> | null = null
  #run: StoredRun | null = null
  readonly #dir: string

  constructor(private readonly options: DockerEngineUpdaterOptions) {
    this.#dir = join(resolve(options.dataDir), 'docker-engine')
  }

  get #runFile() {
    return join(this.#dir, 'run.json')
  }

  /** Au démarrage : issue de l'opération qui a redémarré Docker (et Vercio). */
  async recover(): Promise<void> {
    const run = await readJson<StoredRun>(this.#runFile)
    if (!run) return
    this.#run = run
    await this.#refreshRun()
    // Vercio a redémarré pendant l'opération : le script de l'hôte finit après lui.
    if (!DOCKER_UPGRADE_FINISHED.includes(run.phase)) {
      const timer = setInterval(() => {
        void this.#refreshRun().then(() => {
          if (!this.#run || DOCKER_UPGRADE_FINISHED.includes(this.#run.phase)) clearInterval(timer)
        })
      }, 5000)
      timer.unref()
      setTimeout(() => clearInterval(timer), 15 * 60 * 1000).unref()
    }
  }

  async status(force = false): Promise<DockerEngineStatus> {
    await this.#refreshRun()
    let probe: Probe | null = null
    let reason: string | null = null
    try {
      await this.#hostDir()
      probe = await this.probe(force)
      reason = unsupportedReason(probe)
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error)
    }
    let liveRestore: boolean | null = null
    try {
      liveRestore = (await this.options.host.info()).liveRestore ?? null
    } catch {
      // Démon injoignable : inconnu.
    }
    const run = this.#run
    return {
      supported: reason === null,
      reason,
      packageManager: probe?.packageManager ?? null,
      packages: probe?.packages ?? {},
      previous: run?.previous && run.action === 'upgrade' ? run.previous : null,
      liveRestore,
      run: run ? await this.#publicRun(run) : null,
      probedAt: probe?.probedAt ?? null,
    }
  }

  /** Système de l'hôte : gestionnaire de paquets, systemd, versions installées. */
  async probe(force = false): Promise<Probe> {
    const fresh =
      this.#probe && Date.now() - Date.parse(this.#probe.probedAt) < PROBE_TTL_MS && !force
    if (fresh) return this.#probe!
    this.#probing ??= (async () => {
      this.#probe = parseProbe(await this.#runOnHost('probe', PROBE_SCRIPT))
      return this.#probe
    })().finally(() => {
      this.#probing = null
    })
    return this.#probing
  }

  async isRunning(): Promise<boolean> {
    await this.#refreshRun()
    return this.#run !== null && !DOCKER_UPGRADE_FINISHED.includes(this.#run.phase)
  }

  async upgrade(user: User, ip: string): Promise<DockerEngineStatus> {
    await this.#ensureIdle()
    const probe = await this.probe(true)
    const reason = unsupportedReason(probe)
    if (reason) throw new DockerEngineError(reason)
    const from = await this.#serverVersion()
    const latest = this.options.latestVersion?.() ?? null
    await this.#start(
      {
        action: 'upgrade',
        from,
        to: latest,
        previous: { version: from, packages: probe.packages },
      },
      probe,
      user,
      ip,
    )
    return this.status()
  }

  async rollback(user: User, ip: string): Promise<DockerEngineStatus> {
    await this.#ensureIdle()
    const previous = this.#run?.action === 'upgrade' ? this.#run.previous : null
    if (!previous || !Object.keys(previous.packages).length) {
      throw new DockerEngineError('Aucune version précédente connue : rien à rétablir')
    }
    const probe = await this.probe(true)
    const reason = unsupportedReason(probe)
    if (reason) throw new DockerEngineError(reason)
    await this.#start(
      {
        action: 'rollback',
        from: await this.#serverVersion(),
        to: previous.version,
        previous,
      },
      probe,
      user,
      ip,
    )
    return this.status()
  }

  /**
   * Active `live-restore` dans /etc/docker/daemon.json (copie de sauvegarde gardée) puis
   * recharge le démon, sans redémarrer les conteneurs. Rien n'est changé si le rechargement
   * échoue : l'ancien fichier est remis.
   */
  async enableLiveRestore(user: User, ip: string): Promise<DockerEngineStatus> {
    await this.#ensureIdle()
    const probe = await this.probe(true)
    if (!probe.systemd) throw new DockerEngineError('systemd introuvable sur l’hôte')
    let config: Record<string, unknown> = {}
    if (probe.daemonJson?.trim()) {
      try {
        const parsed = JSON.parse(probe.daemonJson) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
        config = parsed as Record<string, unknown>
      } catch {
        throw new DockerEngineError(
          '/etc/docker/daemon.json n’est pas un JSON valide : corrigez-le sur le serveur',
        )
      }
    }
    await mkdir(this.#dir, { recursive: true })
    await writeFile(
      join(this.#dir, 'daemon.new.json'),
      `${JSON.stringify({ ...config, 'live-restore': true }, null, 2)}\n`,
    )
    const output = await this.#runOnHost('live-restore', LIVE_RESTORE_SCRIPT)
    const result = parseLines(output)
    const success = result.result === 'ok'
    await audit(this.options.db, {
      userId: user.id,
      username: user.username,
      action: 'docker.live_restore',
      target: 'live-restore',
      ip,
      success,
      details: success ? {} : { message: result.message },
    })
    if (!success) {
      throw new DockerEngineError(
        result.message || 'Rechargement de Docker impossible : configuration remise',
      )
    }
    return this.status()
  }

  async #start(
    run: Pick<StoredRun, 'action' | 'from' | 'to' | 'previous'>,
    probe: Probe,
    user: User,
    ip: string,
  ): Promise<void> {
    const hostDir = await this.#hostDir()
    const self = await this.options.host.selfContainer()
    const stored: StoredRun = {
      ...run,
      phase: 'starting',
      message: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      reported: false,
    }
    await mkdir(this.#dir, { recursive: true })
    await rm(join(this.#dir, 'status'), { force: true })
    await writeFile(join(this.#dir, 'task.log'), '')
    const packages =
      run.action === 'upgrade'
        ? Object.keys(probe.packages)
        : Object.keys(run.previous!.packages).filter((name) => name in probe.packages)
    await writeFile(
      join(this.#dir, 'task.sh'),
      taskScript({
        dir: hostDir,
        action: run.action,
        packageManager: probe.packageManager!,
        packages,
        previous: run.previous!.packages,
        vercio: self?.id ?? '',
      }),
    )
    this.#run = stored
    await this.#save()
    await audit(this.options.db, {
      userId: user.id,
      username: user.username,
      action: run.action === 'upgrade' ? 'docker.upgrade.start' : 'docker.rollback.start',
      target: `${run.from ?? '?'} → ${run.to ?? 'dernière version'}`,
      ip,
      success: true,
    })
    const unit = `vercio-docker-${Date.now()}`
    try {
      await this.options.host.runDetached({
        image: UPDATE_HELPER_IMAGE,
        command: [
          'chroot',
          '/host',
          'systemd-run',
          `--unit=${unit}`,
          '--description=Vercio : mise à jour de Docker',
          '--collect',
          '/bin/sh',
          posix.join(hostDir, 'task.sh'),
        ],
        env: {},
        binds: ['/:/host'],
        labels: { 'vercio.managed': 'true', 'vercio.docker-upgrade': unit },
        hostAccess: true,
      })
    } catch (error) {
      stored.phase = 'failed'
      stored.message = `Conteneur auxiliaire non lancé : ${error instanceof Error ? error.message : String(error)}`
      stored.finishedAt = new Date().toISOString()
      await this.#save()
      throw new DockerEngineError(stored.message)
    }
  }

  async #ensureIdle(): Promise<void> {
    await this.#refreshRun()
    if (this.#run && !DOCKER_UPGRADE_FINISHED.includes(this.#run.phase)) {
      throw new DockerEngineError('Une mise à jour de Docker est déjà en cours')
    }
    const [busy] = await this.options.db
      .select({ id: deployments.id })
      .from(deployments)
      .where(inArray(deployments.status, ['queued', 'running']))
      .limit(1)
    if (busy) throw new DockerEngineError('Un déploiement est en cours : attendez sa fin')
  }

  /** Étape écrite par le script de l'hôte ; à la fin : audit et notification, une fois. */
  async #refreshRun(): Promise<void> {
    const run = this.#run
    if (!run || run.reported) return
    const status = parseLines((await readText(join(this.#dir, 'status'))) ?? '')
    const phase = status.phase as DockerUpgradePhase | undefined
    if (phase && phase !== run.phase) {
      run.phase = phase
      run.message = status.message || null
    }
    if (!DOCKER_UPGRADE_FINISHED.includes(run.phase)) return
    run.finishedAt ??= new Date().toISOString()
    run.reported = true
    // Après un retour arrière réussi, plus rien à rétablir.
    if (run.action === 'rollback' && run.phase === 'done') run.previous = null
    const version = await this.#serverVersion()
    if (run.phase === 'done') run.to = version ?? run.to
    await this.#save()
    await audit(this.options.db, {
      action: run.action === 'upgrade' ? 'docker.upgrade' : 'docker.rollback',
      target: `${run.from ?? '?'} → ${version ?? '?'}`,
      success: run.phase === 'done',
      details: { phase: run.phase, message: run.message },
    }).catch(() => {})
    await this.#notify(run, version)
  }

  async #notify(run: StoredRun, version: string | null): Promise<void> {
    const notifications = this.options.notifications
    if (!notifications) return
    const upgrade = run.action === 'upgrade'
    const title =
      run.phase === 'done'
        ? upgrade
          ? `Docker mis à jour · ${version ?? ''}`
          : `Docker revenu à la version ${version ?? 'précédente'}`
        : run.phase === 'rolled_back'
          ? 'Mise à jour de Docker annulée : version précédente rétablie'
          : upgrade
            ? 'Mise à jour de Docker échouée'
            : 'Retour à la version précédente de Docker échoué'
    try {
      await notifications.notify(
        buildMessage({
          event: 'docker.update_available',
          severity:
            run.phase === 'done' ? 'success' : run.phase === 'rolled_back' ? 'warning' : 'critical',
          title,
          summary: run.message ?? (run.phase === 'done' ? 'Docker et Vercio ont redémarré.' : ''),
          facts: [
            { label: 'Avant', value: run.from ?? '' },
            { label: 'Maintenant', value: version ?? 'Docker injoignable' },
          ],
          url: notifications.link('/mises-a-jour'),
          linkLabel: 'Voir les mises à jour',
          project: null,
          environment: null,
          incident: null,
          data: { action: run.action, phase: run.phase, from: run.from, to: version },
        }),
      )
    } catch (error) {
      this.options.log.warn({ err: error }, 'Notification de mise à jour de Docker non créée')
    }
  }

  async #publicRun(run: StoredRun): Promise<DockerUpgradeRun> {
    const failed = run.phase === 'failed' || run.phase === 'rolled_back'
    const log = failed ? await readText(join(this.#dir, 'task.log')) : null
    return {
      action: run.action,
      phase: run.phase,
      from: run.from,
      to: run.to,
      message: run.message,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      log: log ? log.split('\n').slice(-60).join('\n').trim() || null : null,
    }
  }

  async #serverVersion(): Promise<string | null> {
    try {
      return (await this.options.host.info()).serverVersion
    } catch {
      return null
    }
  }

  /** Dossier `docker-engine` des données de Vercio, vu depuis l'hôte. */
  async #hostDir(): Promise<string> {
    let self: Awaited<ReturnType<HostDriver['selfContainer']>>
    try {
      self = await this.options.host.selfContainer()
    } catch {
      throw new DockerEngineError('Docker injoignable')
    }
    if (!self) {
      throw new DockerEngineError(
        'Vercio ne tourne pas dans un conteneur : mettez Docker à jour sur le serveur',
      )
    }
    const data = self.mounts.find(
      (item) => resolve(item.destination) === resolve(this.options.dataDir),
    )
    if (!data) throw new DockerEngineError('Dossier de données de Vercio non monté')
    return posix.join(data.source, 'docker-engine')
  }

  /** Conteneur auxiliaire synchrone : script lancé sur l'hôte, sortie lue dans un fichier. */
  async #runOnHost(name: string, script: string): Promise<string> {
    const hostDir = await this.#hostDir()
    await mkdir(this.#dir, { recursive: true })
    const output = join(this.#dir, `${name}.out`)
    const done = join(this.#dir, `${name}.done`)
    await rm(output, { force: true })
    await rm(done, { force: true })
    await writeFile(join(this.#dir, `${name}.sh`), script)
    await this.options.host.runDetached({
      image: UPDATE_HELPER_IMAGE,
      command: ['chroot', '/host', '/bin/sh', posix.join(hostDir, `${name}.sh`), hostDir],
      // Sans cette valeur, l'entrypoint de docker:cli impose DOCKER_HOST=tcp://docker:2375.
      env: { DOCKER_HOST: 'unix:///var/run/docker.sock' },
      binds: ['/:/host'],
      labels: { 'vercio.managed': 'true', 'vercio.docker-helper': name },
      hostAccess: true,
    })
    const deadline = Date.now() + (this.options.helperTimeoutMs ?? HELPER_TIMEOUT_MS)
    while (Date.now() < deadline) {
      if ((await readText(done)) !== null) return (await readText(output)) ?? ''
      await new Promise((resolve) => setTimeout(resolve, this.options.pollMs ?? 500))
    }
    throw new DockerEngineError('L’hôte n’a pas répondu (conteneur auxiliaire)')
  }

  async #save(): Promise<void> {
    await mkdir(this.#dir, { recursive: true })
    await writeFile(this.#runFile, JSON.stringify(this.#run, null, 2))
  }
}

function unsupportedReason(probe: Probe): string | null {
  if (!probe.systemd) return 'systemd introuvable sur l’hôte : mettez Docker à jour à la main'
  if (!probe.packageManager || !probe.packages['docker-ce']) {
    return 'Docker n’est pas installé depuis le dépôt officiel (paquet docker-ce, apt ou dnf) : mettez-le à jour à la main'
  }
  return null
}

function parseLines(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const index = line.indexOf('=')
    if (index > 0) values[line.slice(0, index)] = line.slice(index + 1)
  }
  return values
}

export function parseProbe(text: string): Probe {
  const packages: Record<string, string> = {}
  let daemon: string[] | null = null
  let packageManager: PackageManager | null = null
  let systemd = false
  for (const line of text.split('\n')) {
    if (daemon) {
      if (line === 'daemon-end') break
      daemon.push(line)
      continue
    }
    if (line === 'daemon-begin') daemon = []
    else if (line.startsWith('pm=')) {
      const value = line.slice(3)
      packageManager = value === 'apt' || value === 'dnf' || value === 'yum' ? value : null
    } else if (line === 'systemd=yes') systemd = true
    else if (line.startsWith('pkg ')) {
      const [, name, version] = line.split(' ')
      if (name && version && (DOCKER_PACKAGES as readonly string[]).includes(name)) {
        packages[name] = version.replace(/^\(none\):/, '')
      }
    }
  }
  return {
    packageManager,
    systemd,
    packages,
    daemonJson: daemon ? daemon.join('\n') : null,
    probedAt: new Date().toISOString(),
  }
}

/** Valeur entre apostrophes pour sh. */
function quote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** Paquet à une version donnée, dans la syntaxe du gestionnaire. */
function pinned(manager: PackageManager, name: string, version: string): string {
  return manager === 'apt' ? `${name}=${version}` : `${name}-${version}`
}

/** Système de l'hôte, lancé dans `chroot /host` ; $1 : dossier d'échange (chemin de l'hôte). */
export const PROBE_SCRIPT = `
D="$1"
out="$D/probe.out"
{
  if command -v dpkg-query >/dev/null 2>&1 && dpkg-query -W -f='\${Status}' docker-ce 2>/dev/null | grep -q 'install ok installed'; then
    echo pm=apt
    for p in docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin; do
      dpkg-query -W -f='\${Status}' "$p" 2>/dev/null | grep -q 'install ok installed' && echo "pkg $p $(dpkg-query -W -f='\${Version}' "$p")"
    done
  elif command -v rpm >/dev/null 2>&1 && rpm -q docker-ce >/dev/null 2>&1; then
    if command -v dnf >/dev/null 2>&1; then echo pm=dnf; else echo pm=yum; fi
    for p in docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin; do
      rpm -q "$p" >/dev/null 2>&1 && echo "pkg $p $(rpm -q --qf '%{EPOCH}:%{VERSION}-%{RELEASE}' "$p")"
    done
  fi
  [ -d /run/systemd/system ] && command -v systemd-run >/dev/null 2>&1 && echo systemd=yes
  if [ -f /etc/docker/daemon.json ]; then echo daemon-begin; cat /etc/docker/daemon.json; echo; echo daemon-end; fi
} > "$out" 2>/dev/null
touch "$D/probe.done"
`

/**
 * Active live-restore : copie de sauvegarde, nouveau fichier préparé par Vercio, rechargement
 * du démon (SIGHUP, conteneurs intacts) ; en cas d'échec, l'ancien fichier est remis.
 */
export const LIVE_RESTORE_SCRIPT = String.raw`
D="$1"
out="$D/live-restore.out"
F=/etc/docker/daemon.json
B=/etc/docker/daemon.json.vercio-bak
swarm=$(docker info --format '{{.Swarm.LocalNodeState}}' 2>/dev/null)
if [ "$swarm" != inactive ]; then
  echo result=failed > "$out"
  if [ -n "$swarm" ]; then
    echo "message=live-restore est incompatible avec le mode swarm, actif sur ce serveur : rien n’a été changé" >> "$out"
  else
    echo "message=Docker ne répond pas sur /var/run/docker.sock : rien n’a été changé" >> "$out"
  fi
  touch "$D/live-restore.done"
  exit 0
fi
had=no
mkdir -p /etc/docker
[ -f "$F" ] && cp -p "$F" "$B" && had=yes
if cp "$D/daemon.new.json" "$F" && chmod 644 "$F" && systemctl reload docker && sleep 3 \
  && [ "$(docker info --format '{{.LiveRestoreEnabled}}' 2>/dev/null)" = true ]; then
  echo result=ok > "$out"
else
  if [ "$had" = yes ]; then cp -p "$B" "$F"; else rm -f "$F"; fi
  systemctl reload docker
  echo result=failed > "$out"
  echo "message=Docker n’a pas activé live-restore (voir journalctl -u docker) : configuration d’origine remise" >> "$out"
fi
touch "$D/live-restore.done"
`

/**
 * Script lancé par systemd sur l'hôte : il survit au redémarrage de Docker et de Vercio.
 * Mise à jour : installe les nouvelles versions, attend Docker puis Vercio (3 min), sinon
 * réinstalle les versions notées avant. Retour arrière : réinstalle ces versions.
 */
export function taskScript(input: {
  dir: string
  action: 'upgrade' | 'rollback'
  packageManager: PackageManager
  packages: string[]
  previous: Record<string, string>
  vercio: string
}): string {
  const manager = input.packageManager
  const previous = Object.entries(input.previous)
    .map(([name, version]) => pinned(manager, name, version))
    .map(quote)
    .join(' ')
  const packages = input.packages.map(quote).join(' ')
  const tool = manager === 'apt' ? 'apt' : manager
  const installNew =
    tool === 'apt'
      ? `apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --only-upgrade -o Dpkg::Options::=--force-confold ${packages}`
      : `${tool} -y upgrade ${packages}`
  const installPrevious =
    tool === 'apt'
      ? `DEBIAN_FRONTEND=noninteractive apt-get install -y -q --allow-downgrades -o Dpkg::Options::=--force-confold ${previous}`
      : `${tool} -y downgrade ${previous} || ${tool} -y install ${previous}`
  return String.raw`#!/bin/sh
set -u
D=${quote(input.dir)}
ACTION=${quote(input.action)}
VERCIO=${quote(input.vercio)}
exec >>"$D/task.log" 2>&1
st() { printf 'phase=%s\nmessage=%s\n' "$1" "$2" > "$D/status.tmp" && mv "$D/status.tmp" "$D/status"; echo "== $(date -Is) $1 $2"; }
install_new() { ${installNew}; }
install_previous() { ${installPrevious}; }
restart_docker() { systemctl daemon-reload; systemctl restart docker; }
# Docker répond, puis Vercio est sain (ou en marche depuis 20 s s'il n'a pas de healthcheck).
healthy() {
  i=0; while [ $i -lt 60 ]; do docker info >/dev/null 2>&1 && break; i=$((i + 1)); sleep 2; done
  docker info >/dev/null 2>&1 || return 1
  [ -n "$VERCIO" ] || return 0
  i=0
  while [ $i -lt 90 ]; do
    s=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$VERCIO" 2>/dev/null)
    [ "$s" = healthy ] && return 0
    [ "$s" = running ] && [ $i -ge 10 ] && return 0
    [ "$s" = exited ] && [ $i -ge 15 ] && docker start "$VERCIO" >/dev/null 2>&1
    i=$((i + 1)); sleep 2
  done
  return 1
}
# $1 : raison ; $2 : étape finale en cas de succès.
back() {
  st rolling_back "$1"
  if install_previous; then
    systemctl is-active --quiet docker || restart_docker
    if healthy; then st "$2" "$1 · version précédente rétablie"; return 0; fi
    restart_docker
    if healthy; then st "$2" "$1 · version précédente rétablie"; return 0; fi
  fi
  st failed "$1 · retour à la version précédente impossible : connectez-vous au serveur (journal : $D/task.log)"
  return 1
}
if [ "$ACTION" = upgrade ]; then
  st upgrading ""
  if ! install_new; then back "Installation de la nouvelle version impossible" rolled_back; exit 1; fi
  st restarting ""
  systemctl is-active --quiet docker || restart_docker
  st checking ""
  if healthy; then st done ""; exit 0; fi
  back "Docker ou Vercio n’a pas redémarré avec la nouvelle version" rolled_back
  exit 1
else
  back "Retour demandé depuis Vercio" done
fi
`
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

async function readJson<T>(file: string): Promise<T | null> {
  const text = await readText(file)
  if (text === null) return null
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}
