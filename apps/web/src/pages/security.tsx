import { Link } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, RefreshCcw, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import type { EnvironmentVulnerabilitySummary } from '@vercio/shared'
import { PageHeader } from '@/components/layout/app-layout'
import { countsLabel } from '@/lib/vulnerabilities'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { translateMessage } from '@/lib/i18n'
import { useVulnerabilities } from '@/lib/monitoring'

export function SecurityPage() {
  return (
    <>
      <PageHeader title="Sécurité" description="Failles connues des images en ligne" />
      <div className="p-4 md:px-8 md:py-4">
        <VulnerabilitiesCard />
      </div>
    </>
  )
}

function VulnerabilitiesCard() {
  const client = useQueryClient()
  const { canDeploy } = useWorkbench()
  const overview = useVulnerabilities()
  const scan = useMutation({
    mutationFn: api.vulnerabilities.scanAll,
    onSuccess: (data) => {
      toast.success(`${data.queued} image${data.queued > 1 ? 's' : ''} en cours d’analyse`)
      void client.invalidateQueries({ queryKey: ['vulnerabilities'] })
    },
    onError: (error) => toast.error(error.message),
  })
  if (overview.isPending) return <Skeleton className="h-64 w-full" />
  if (overview.error)
    return (
      <p role="alert" className="text-destructive text-sm">
        {overview.error.message}
      </p>
    )
  const { scanner, environments } = overview.data

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-4">
          <ShieldAlert className="text-muted-foreground" />
          Failles des images en ligne
        </CardTitle>
        <CardDescription>
          {scanner.enabled
            ? `Trivy ${scanner.trivyVersion} analyse chaque image après son déploiement, puis chaque jour avec la base des failles du jour${
                scanner.databaseUpdatedAt
                  ? ` (actuelle : ${formatDate(scanner.databaseUpdatedAt)})`
                  : ''
              }. Compte : failles corrigeables du système et de l’application, hors risques acceptés.`
            : 'Analyse désactivée (VERCIO_VULN_SCAN=false).'}
        </CardDescription>
        {scanner.error && (
          <p role="alert" className="text-destructive text-sm">
            {translateMessage(scanner.error)}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {scanner.enabled && canDeploy && (
          <Button
            size="sm"
            variant="outline"
            disabled={scan.isPending}
            onClick={() => scan.mutate()}
          >
            {scan.isPending || scanner.queued > 0 ? (
              <Loader2 className="animate-spin" />
            ) : (
              <RefreshCcw />
            )}
            {scanner.queued > 0 ? `${scanner.queued} en cours…` : 'Tout analyser maintenant'}
          </Button>
        )}
        {environments.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun conteneur déployé.</p>
        ) : (
          <ul className="divide-y text-sm">
            {environments.map((item) => (
              <EnvironmentRow key={item.environmentId} item={item} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function EnvironmentRow({ item }: { item: EnvironmentVulnerabilitySummary }) {
  const fixable = countsLabel(item.fixable, true)
  const notes: string[] = []
  const waiting = item.images - item.scanned - item.failed
  if (waiting > 0) {
    notes.push(waiting > 1 ? `${waiting} pas encore analysées` : 'Une pas encore analysée')
  }
  if (item.failed) {
    notes.push(
      item.failed > 1
        ? `${item.failed} analyses impossibles : failles inconnues`
        : 'Une analyse impossible : failles inconnues',
    )
  }
  if (item.hidden) {
    notes.push(
      item.hidden > 1
        ? `${item.hidden} images dont le code n’est pas visible`
        : 'Une image dont le code n’est pas visible',
    )
  }
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
      <div className="min-w-0">
        <Link
          to="/projets/$slug"
          params={{ slug: item.projectSlug }}
          search={{ onglet: 'securite', env: item.environmentSlug }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {item.projectName}
        </Link>{' '}
        <span className="text-muted-foreground">
          · {item.environmentName} · {item.images} image{item.images > 1 ? 's' : ''}
        </span>
        {notes.length > 0 && <p className="text-muted-foreground text-xs">{notes.join(' · ')}</p>}
      </div>
      <span
        className={cn(
          'font-medium',
          item.fixable.critical
            ? 'text-destructive'
            : item.fixable.high
              ? 'text-warning'
              : 'text-success',
        )}
      >
        {fixable ??
          (item.scanned === item.images && !item.hidden
            ? 'Aucune faille corrigeable'
            : item.scanned
              ? 'Rien de corrigeable dans ce qui est visible'
              : '—')}
      </span>
    </li>
  )
}
