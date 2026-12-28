import { Globe, Lock, TriangleAlert } from 'lucide-react'
import { PortChip } from '@/components/containers/container-list'
import { ProjectAvatar } from '@/components/projects/project-avatar'
import { Badge } from '@/components/ui/badge'
import type { HostPort } from '@/lib/host-ports'
import { ScrollRegion } from '@/components/common/scroll-region'

/** Ports publiés sur l'hôte : qui écoute où, et qui peut y accéder. */
export function PortsTable({
  ports,
  showProject = true,
}: {
  ports: HostPort[]
  showProject?: boolean
}) {
  const hasPublic = ports.some((item) => item.public)
  return (
    <div className="space-y-3">
      {ports.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
          Aucun port ouvert sur l’hôte : les conteneurs ne sont joignables que par les autres
          conteneurs de leurs réseaux.
        </p>
      ) : (
        <ScrollRegion label="Ports ouverts" className="rounded-lg border">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr className="border-b">
                <th className="px-3 py-2 font-medium">Port de l’hôte</th>
                <th className="px-3 py-2 font-medium">Accessible depuis</th>
                {showProject && <th className="px-3 py-2 font-medium">Projet</th>}
                <th className="px-3 py-2 font-medium">Service</th>
                <th className="px-3 py-2 font-medium">Port du conteneur</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ports.map(({ port, public: open, ...item }) => (
                <tr key={`${item.containerId}-${port.ip}-${port.hostPort}-${port.protocol}`}>
                  <td className="px-3 py-2">
                    <PortChip port={port} />
                  </td>
                  <td className="px-3 py-2">
                    {open ? (
                      <span className="flex items-center gap-1.5">
                        <Globe className="text-success size-3.5" />
                        {port.ip ? `l’adresse ${port.ip}` : 'Internet (toutes les interfaces)'}
                      </span>
                    ) : (
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <Lock className="size-3.5" />
                        l’hôte seulement
                      </span>
                    )}
                  </td>
                  {showProject && (
                    <td className="px-3 py-2">
                      {item.project ? (
                        <span className="flex items-center gap-2">
                          <ProjectAvatar project={item.project} size="sm" />
                          {item.project.name}
                          {item.environment && (
                            <span className="text-muted-foreground text-xs">
                              {item.environment}
                            </span>
                          )}
                        </span>
                      ) : item.ownStack ? (
                        'Vercio'
                      ) : (
                        <span className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">Hors Vercio</Badge>
                          {item.composeProject && (
                            <span className="font-mono text-xs">{item.composeProject}</span>
                          )}
                        </span>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2 font-medium">{item.service}</td>
                  <td className="text-muted-foreground px-3 py-2 font-mono text-xs">
                    {port.containerPort}/{port.protocol}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
      {hasPublic && (
        <p className="text-muted-foreground flex gap-2 text-xs">
          <TriangleAlert className="text-warning mt-0.5 size-3.5 shrink-0" />
          <span>
            Docker ouvre lui-même les ports publics dans le pare-feu de l’hôte, même si ufw ou
            firewalld les bloquent. Derrière un proxy (Traefik, nginx), publiez plutôt sur{' '}
            <code>127.0.0.1:PORT:PORT</code>, ou utilisez un réseau partagé avec le proxy.
          </span>
        </p>
      )}
    </div>
  )
}
