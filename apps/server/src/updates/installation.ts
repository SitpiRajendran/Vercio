import { resolve } from 'node:path'
import type { SelfContainer } from '../docker/host-driver.js'

/** Erreur à montrer telle quelle à l'administrateur. */
export class UpdateError extends Error {}

/** Ce que le conteneur auxiliaire doit savoir de l'installation de Vercio. */
export interface Installation {
  project: string
  service: string
  workingDir: string
  configFiles: string[]
  dataDirOnHost: string
  socketOnHost: string
}

export function composeInstallation(self: SelfContainer, dataDir: string): Installation {
  const label = (key: string) => self.labels[`com.docker.compose.${key}`]
  const project = label('project')
  const service = label('service')
  const workingDir = label('project.working_dir')
  const configFiles = label('project.config_files')?.split(',').filter(Boolean) ?? []
  if (!project || !service || !workingDir || !configFiles.length) {
    throw new UpdateError('Vercio n’a pas été lancé avec docker compose')
  }
  const mount = (destination: string) =>
    self.mounts.find((item) => resolve(item.destination) === resolve(destination))?.source
  const dataDirOnHost = mount(dataDir)
  const socketOnHost = mount('/var/run/docker.sock')
  if (!dataDirOnHost) throw new UpdateError('Dossier de données de Vercio non monté')
  if (!socketOnHost) throw new UpdateError('Socket Docker non monté')
  return { project, service, workingDir, configFiles, dataDirOnHost, socketOnHost }
}
