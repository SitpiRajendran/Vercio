import type { HostContainerView, OverviewProject, PublishedPort } from '@vercio/shared'
import { isPublicPort, type MapPort } from '@/lib/topology'

/** Port ouvert sur l'hôte, quel que soit ce qui l'a ouvert. */
export interface HostPort {
  containerId: string
  service: string
  port: PublishedPort
  public: boolean
  /** null : conteneur lancé hors de Vercio. */
  project: OverviewProject | null
  environment: string | null
  composeProject: string | null
  /** Vercio lui-même et sa base. */
  ownStack: boolean
}

export const projectPorts = (ports: MapPort[]): HostPort[] =>
  ports.map(({ item, port, public: open }) => ({
    containerId: item.container.id,
    service: item.container.service,
    port,
    public: open,
    project: item.project,
    environment: item.project.environments.length > 1 ? item.env.name : null,
    composeProject: item.env.composeProject,
    ownStack: false,
  }))

const externalPorts = (containers: HostContainerView[]): HostPort[] =>
  containers
    .filter((container) => !container.vercio)
    .flatMap((container) =>
      container.published.map((port) => ({
        containerId: container.id,
        service: container.service ?? container.name,
        port,
        public: isPublicPort(port),
        project: null,
        environment: null,
        composeProject: container.composeProject,
        ownStack: container.ownStack ?? false,
      })),
    )

export const allHostPorts = (ports: MapPort[], containers: HostContainerView[]): HostPort[] =>
  [...projectPorts(ports), ...externalPorts(containers)].sort(
    (a, b) => a.port.hostPort - b.port.hostPort,
  )
