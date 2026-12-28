import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageHeader } from '@/components/layout/app-layout'
import { StickyTabsList } from '@/components/layout/sticky-tabs-list'
import { useSharedNetworks } from '@/components/networks/dependencies'
import { PortsTable } from '@/components/map/ports-table'
import { SharedNetworksPanel } from '@/components/map/shared-networks-panel'
import { TopologyMap } from '@/components/map/topology-map'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsTrigger } from '@/components/ui/tabs'
import { useOverview } from '@/lib/overview'
import { api } from '@/lib/api'
import { allHostPorts } from '@/lib/host-ports'
import { buildTopology } from '@/lib/topology'

/** Qui communique avec qui, et ce qui est ouvert sur l'hôte. */
export function MapPage() {
  const overview = useOverview()
  const networks = useSharedNetworks()
  const [tab, setTab] = useState('carte')
  const topology =
    overview.data && networks.data ? buildTopology(overview.data.projects, networks.data) : null
  const containers = useQuery({
    queryKey: ['system', 'containers'],
    queryFn: api.hostContainers,
    refetchInterval: 15_000,
    retry: false,
  })
  const ports =
    topology && !containers.isPending ? allHostPorts(topology.ports, containers.data ?? []) : null

  return (
    <>
      <PageHeader
        title="Carte et ports"
        description="Qui communique avec qui, par quel réseau, et ce qui est ouvert sur l’hôte"
      />
      <div className="p-4 md:px-8 md:py-4">
        <Tabs value={tab} onValueChange={setTab}>
          <StickyTabsList>
            <TabsTrigger value="carte">Carte</TabsTrigger>
            <TabsTrigger value="ports">
              Ports ouverts{ports ? ` (${ports.length})` : ''}
            </TabsTrigger>
            <TabsTrigger value="reseaux">Réseaux partagés</TabsTrigger>
          </StickyTabsList>
          <TabsContent value="carte" className="pt-4">
            {topology ? <TopologyMap topology={topology} /> : <Skeleton className="h-96 w-full" />}
          </TabsContent>
          <TabsContent value="ports" className="pt-4">
            {ports ? (
              <div className="space-y-3">
                {containers.error && (
                  <p role="alert" className="text-destructive text-sm">
                    Conteneurs hors de Vercio inconnus : {containers.error.message}
                  </p>
                )}
                <PortsTable ports={ports} />
                <p className="text-muted-foreground text-xs">
                  Tous les ports publiés par Docker sur ce serveur. Ceux des programmes installés
                  sans Docker (SSH, nginx…) et des conteneurs en réseau <code>host</code>{' '}
                  n’apparaissent pas.
                </p>
              </div>
            ) : (
              <Skeleton className="h-40 w-full" />
            )}
          </TabsContent>
          <TabsContent value="reseaux" className="pt-4">
            <SharedNetworksPanel />
          </TabsContent>
        </Tabs>
      </div>
    </>
  )
}
