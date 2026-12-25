import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { parseProbe, PROBE_SCRIPT, taskScript } from '../src/updates/docker-engine.js'

const run = promisify(execFile)

/**
 * Hôte simulé : apt-get, dpkg-query, systemctl, docker et sleep remplacés par des scripts qui
 * notent leurs appels. `version` : version de Docker installée ; BROKEN : version qui ne
 * démarre pas.
 */
async function fakeHost(broken = '') {
  const root = await mkdtemp(join(tmpdir(), 'vercio-host-'))
  const bin = join(root, 'bin')
  const dir = join(root, 'data')
  await mkdir(bin)
  await mkdir(dir)
  await writeFile(join(root, 'version'), 'old\n')
  const stubs: Record<string, string> = {
    'apt-get': `echo "apt-get $*" >> ${root}/calls
case "$*" in
  *--only-upgrade*) [ -f ${root}/apt-fail ] && exit 100; echo new > ${root}/version ;;
  *--allow-downgrades*) echo "$*" | grep -q 'docker-ce=5:28.5.1' && echo old > ${root}/version ;;
esac`,
    'dpkg-query': `case "$*" in
  *Status*) echo "install ok installed" ;;
  *Version*) case "$*" in *docker-ce\\ *|*docker-ce) echo 5:28.5.1-1~ubuntu ;; *) echo 1.7.0-1 ;; esac ;;
esac`,
    systemctl: `echo "systemctl $*" >> ${root}/calls; exit 0`,
    'systemd-run': 'exit 0',
    docker: `case "$1" in
  info) [ "$(cat ${root}/version)" != "${broken}" ] ;;
  inspect) echo healthy ;;
  *) exit 0 ;;
esac`,
    sleep: 'exit 0',
  }
  for (const [name, body] of Object.entries(stubs)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`)
    await chmod(join(bin, name), 0o755)
  }
  const exec = async (script: string, args: string[] = []) => {
    await writeFile(join(root, 'script.sh'), script)
    return run('sh', [join(root, 'script.sh'), ...args], {
      env: { PATH: `${bin}:/usr/bin:/bin` },
    }).catch((error: { code: number }) => error)
  }
  const read = (file: string) => readFile(join(root, file), 'utf8').catch(() => '')
  return { root, dir, exec, read }
}

const task = (dir: string, action: 'upgrade' | 'rollback') =>
  taskScript({
    dir,
    action,
    packageManager: 'apt',
    packages: ['docker-ce', 'docker-ce-cli'],
    previous: { 'docker-ce': '5:28.5.1-1~ubuntu', 'docker-ce-cli': '5:28.5.1-1~ubuntu' },
    vercio: 'abc123',
  })

describe('Scripts de mise à jour de Docker (hôte simulé)', () => {
  it('sonde : gestionnaire de paquets et versions', async () => {
    const host = await fakeHost()
    await host.exec(PROBE_SCRIPT, [host.dir])
    const probe = parseProbe(await host.read('data/probe.out'))
    expect(probe.packageManager).toBe('apt')
    expect(probe.packages['docker-ce']).toBe('5:28.5.1-1~ubuntu')
    expect(await host.read('data/probe.done')).toBe('')
  })

  it('mise à jour réussie', async () => {
    const host = await fakeHost()
    await host.exec(task(host.dir, 'upgrade'))
    expect(await host.read('data/status')).toContain('phase=done')
    expect(await host.read('version')).toBe('new\n')
    expect(await host.read('calls')).toContain('--only-upgrade')
  })

  it('nouvelle version qui ne démarre pas : retour automatique', async () => {
    const host = await fakeHost('new')
    const result = (await host.exec(task(host.dir, 'upgrade'))) as { code?: number }
    expect(result.code).toBe(1)
    const status = await host.read('data/status')
    expect(status).toContain('phase=rolled_back')
    expect(status).toContain('version précédente rétablie')
    expect(await host.read('version')).toBe('old\n')
    expect(await host.read('calls')).toContain(
      '--allow-downgrades -o Dpkg::Options::=--force-confold docker-ce=5:28.5.1-1~ubuntu docker-ce-cli=5:28.5.1-1~ubuntu',
    )
    expect(await host.read('data/task.log')).toContain('rolling_back')
  })

  it('installation impossible : versions d’origine remises', async () => {
    const host = await fakeHost()
    await writeFile(join(host.root, 'apt-fail'), '')
    await host.exec(task(host.dir, 'upgrade'))
    expect(await host.read('data/status')).toContain('phase=rolled_back')
    expect(await host.read('version')).toBe('old\n')
  })

  it('retour arrière demandé', async () => {
    const host = await fakeHost()
    await writeFile(join(host.root, 'version'), 'new\n')
    await host.exec(task(host.dir, 'rollback'))
    expect(await host.read('data/status')).toContain('phase=done')
    expect(await host.read('version')).toBe('old\n')
  })

  it('retour arrière impossible : échec signalé', async () => {
    const host = await fakeHost('old')
    await writeFile(join(host.root, 'version'), 'new\n')
    await host.exec(task(host.dir, 'rollback'))
    expect(await host.read('data/status')).toContain('phase=failed')
    expect(await host.read('data/status')).toContain('connectez-vous au serveur')
  })
})
