import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, RefreshCcw } from 'lucide-react'
import { toast } from 'sonner'
import {
  VULN_IGNORE_DURATIONS,
  VULN_IGNORE_REASONS,
  type EnvironmentImageScan,
  type EnvironmentVulnerabilities,
  type ProjectView,
  type ScannerStatus,
  type VulnIgnoreDuration,
  type VulnIgnoreReason,
} from '@vercio/shared'
import {
  coverageLabel,
  imageVerdict,
  TONE_CLASSES,
} from '@/components/security/vulnerability-parts'
import { FixAllButton } from '@/components/security/fix-all-button'
import { VulnerabilityTable } from '@/components/security/vulnerability-table'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { formatDate, formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'
import { translateMessage } from '@/lib/i18n'
import { groupByPackage, type ImageVulnerability } from '@/lib/vulnerability-fixes'

type Target = { image: EnvironmentImageScan; vuln: ImageVulnerability }

/** Failles connues des images en ligne (analyse Trivy). */
export function SecurityTab({
  project,
  envId,
  canDeploy,
  isAdmin,
}: {
  project: ProjectView
  envId: string
  canDeploy: boolean
  isAdmin: boolean
}) {
  const projectId = project.id
  const client = useQueryClient()
  const key = ['vulnerabilities', envId]
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.vulnerabilities.environment(projectId, envId),
    // Analyses en cours : relues souvent.
    refetchInterval: (state) => {
      const data = state.state.data
      const busy =
        data &&
        (data.scanner.queued > 0 ||
          data.images.some((item) => item.state === 'pending' || item.state === 'scanning'))
      return busy ? 4000 : 60_000
    },
  })
  const refresh = () => {
    void client.invalidateQueries({ queryKey: key })
    void client.invalidateQueries({ queryKey: ['vulnerability-summary', envId] })
  }
  const scan = useMutation({
    mutationFn: () => api.vulnerabilities.scan(projectId, envId),
    onSuccess: () => {
      toast.success('Analyse lancée : quelques secondes à quelques minutes par image')
      refresh()
    },
    onError: (error) => toast.error(error.message),
  })
  const policy = useMutation({
    mutationFn: (blockCritical: boolean) =>
      api.vulnerabilities.policy(projectId, envId, blockCritical),
    onSuccess: (data) => {
      client.setQueryData<EnvironmentVulnerabilities>(key, (old) =>
        old ? { ...old, blockCritical: data.blockCritical } : old,
      )
      toast.success(
        data.blockCritical
          ? 'Les déploiements avec une faille critique corrigeable seront refusés'
          : 'Blocage désactivé',
      )
    },
    onError: (error) => toast.error(error.message),
  })
  const [accepting, setAccepting] = useState<Target | null>(null)

  if (query.isPending) return <Skeleton className="h-64 w-full" />
  if (query.error)
    return (
      <p role="alert" className="text-destructive text-sm">
        {query.error.message}
      </p>
    )
  const data = query.data

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ScannerLine scanner={data.scanner} />
        <div className="flex flex-wrap gap-2">
          <FixAllButton
            project={project.name}
            repositories={project.sources.map((source) => source.repository)}
            images={data.images}
          />
          {canDeploy && data.scanner.enabled && (
            <Button
              size="sm"
              variant="outline"
              disabled={scan.isPending}
              onClick={() => scan.mutate()}
            >
              {scan.isPending ? <Loader2 className="animate-spin" /> : <RefreshCcw />}
              Analyser maintenant
            </Button>
          )}
        </div>
      </div>

      {isAdmin && (
        <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
          <Switch
            checked={data.blockCritical}
            disabled={policy.isPending}
            onCheckedChange={(checked) => policy.mutate(checked)}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium">
              Refuser un déploiement dont une image a une faille critique corrigeable
            </span>
            <span className="text-muted-foreground block">
              Analyse faite pendant le déploiement, avant le démarrage des conteneurs. Les risques
              acceptés et les outils de l’image (npm…) ne bloquent pas ; une analyse impossible non
              plus (signalée dans le journal).
            </span>
          </span>
        </label>
      )}

      {data.images.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-6 text-center text-sm">
          Aucun conteneur déployé dans cet environnement.
        </p>
      ) : (
        data.images.map((image) => (
          <ImageCard
            key={image.imageId}
            image={image}
            canAccept={canDeploy}
            scannerError={data.scanner.error}
            onAccept={(vuln) => setAccepting({ image, vuln })}
            onChanged={refresh}
          />
        ))
      )}

      <AcceptDialog target={accepting} onClose={() => setAccepting(null)} onDone={refresh} />
    </div>
  )
}

function ScannerLine({ scanner }: { scanner: ScannerStatus }) {
  if (!scanner.enabled) {
    return (
      <p className="text-muted-foreground text-sm">
        Analyse des failles désactivée (VERCIO_VULN_SCAN=false).
      </p>
    )
  }
  return (
    <div className="space-y-0.5 text-sm">
      <p className="text-muted-foreground">
        Trivy {scanner.trivyVersion} ·{' '}
        {scanner.databaseUpdatedAt
          ? `base des failles du ${formatDate(scanner.databaseUpdatedAt)}`
          : 'base des failles pas encore téléchargée'}{' '}
        · analyse après chaque déploiement et chaque jour
        {scanner.queued > 0 && ` · ${scanner.queued} en cours`}
      </p>
      {scanner.error && (
        <p role="alert" className="text-destructive">
          {translateMessage(scanner.error)}
        </p>
      )}
    </div>
  )
}

function ImageCard({
  image,
  scannerError,
  canAccept,
  onAccept,
  onChanged,
}: {
  image: EnvironmentImageScan
  scannerError: string | null
  canAccept: boolean
  onAccept: (vuln: ImageVulnerability) => void
  onChanged: () => void
}) {
  const verdict = imageVerdict(image, scannerError)
  const fixable = image.fixable.critical + image.fixable.high
  const [fixableOnly, setFixableOnly] = useState(true)
  const [withTools, setWithTools] = useState(false)
  const packages = useMemo(
    () =>
      groupByPackage(
        image.vulnerabilities.filter(
          (item) => (!fixableOnly || item.fixed) && (withTools || item.kind !== 'tool'),
        ),
      ),
    [image.vulnerabilities, fixableOnly, withTools],
  )
  const tools = image.vulnerabilities.filter((item) => item.kind === 'tool').length
  const unfixed = image.vulnerabilities.filter((item) => !item.fixed && item.kind !== 'tool').length

  return (
    <Card className="gap-3">
      <CardHeader className="gap-1">
        <CardTitle className="flex flex-wrap items-baseline gap-x-2 text-base">
          {image.services.join(', ')}
          <span className="text-muted-foreground font-mono text-xs font-normal break-all">
            {image.image}
          </span>
        </CardTitle>
        <p
          className={cn(
            'flex items-center gap-1.5 text-sm font-medium [&_svg]:size-4',
            TONE_CLASSES[verdict.tone],
          )}
        >
          {verdict.icon}
          {verdict.label}
          {image.state === 'done' && image.counts.critical + image.counts.high > 0 && (
            <span className="text-muted-foreground font-normal">
              {`(${fixable} corrigeable${fixable > 1 ? 's' : ''})`}
            </span>
          )}
        </p>
        {verdict.detail && <p className="text-muted-foreground text-sm">{verdict.detail}</p>}
        {image.visibility === 'system_only' && image.tracked && (
          <p className="text-muted-foreground text-xs">
            Pour un front compilé, copiez le lockfile dans l’image finale, hors du dossier servi :{' '}
            <code>COPY --from=build /app/package-lock.json /opt/sbom/package-lock.json</code>
          </p>
        )}
        {image.coverage?.os?.eosl && (
          <p className="text-warning text-sm">
            Système {image.coverage.os.family} {image.coverage.os.name} en fin de support : ses
            failles ne sont plus corrigées, changez d’image de base.
          </p>
        )}
        {image.coverage && (
          <p className="text-muted-foreground text-xs">
            {coverageLabel(image.coverage)}
            {image.scannedAt && ` · analysée ${formatRelative(image.scannedAt)}`}
          </p>
        )}
      </CardHeader>
      {image.vulnerabilities.length > 0 && (
        <CardContent className="space-y-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                checked={fixableOnly}
                onCheckedChange={(value) => setFixableOnly(value === true)}
              />
              Corrigeables uniquement
              {unfixed > 0 && fixableOnly && ` (${unfixed} sans correctif masquées)`}
            </label>
            {tools > 0 && (
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={withTools}
                  onCheckedChange={(value) => setWithTools(value === true)}
                />
                Outils de l’image : npm… ({tools})
              </label>
            )}
          </div>
          {packages.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune faille avec ces filtres.</p>
          ) : (
            <VulnerabilityTable
              packages={packages}
              canAccept={canAccept}
              onAccept={onAccept}
              onChanged={onChanged}
            />
          )}
        </CardContent>
      )}
    </Card>
  )
}

function AcceptDialog({
  target,
  onClose,
  onDone,
}: {
  target: Target | null
  onClose: () => void
  onDone: () => void
}) {
  const [choice, setChoice] = useState<VulnIgnoreReason | 'other' | ''>('')
  const [otherReason, setOtherReason] = useState('')
  const reason =
    choice === 'other' ? otherReason.trim() : choice === '' ? '' : VULN_IGNORE_REASONS[choice]
  const [duration, setDuration] = useState<VulnIgnoreDuration>('3m')
  const accept = useMutation({
    mutationFn: () =>
      api.vulnerabilities.ignore({
        repository: target!.image.repository,
        vulnerabilityId: target!.vuln.id,
        reason,
        duration,
      }),
    onSuccess: (data) => {
      toast.success(`${target!.vuln.id} acceptée jusqu’au ${formatDate(data.expiresAt)}`)
      setChoice('')
      setOtherReason('')
      onClose()
      onDone()
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Accepter le risque : {target?.vuln.id}</DialogTitle>
          <DialogDescription>
            {target?.vuln.pkg} {target?.vuln.installed}, pour toutes les versions de{' '}
            <span className="font-mono">{target?.image.repository}</span>. La faille n’est plus
            comptée, notifiée ni bloquante jusqu’à la date choisie, puis revient. Noté dans l’audit.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="accept-reason">Motif</Label>
            <Select value={choice} onValueChange={(value) => setChoice(value as typeof choice)}>
              <SelectTrigger id="accept-reason" className="w-full">
                <SelectValue placeholder="Choisir un motif" />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(VULN_IGNORE_REASONS) as VulnIgnoreReason[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {VULN_IGNORE_REASONS[key]}
                  </SelectItem>
                ))}
                <SelectItem value="other">Autre</SelectItem>
              </SelectContent>
            </Select>
            {choice === 'other' && (
              <Textarea
                autoFocus
                aria-label="Précisez le motif"
                placeholder="Précisez le motif"
                value={otherReason}
                onChange={(event) => setOtherReason(event.target.value)}
                maxLength={500}
              />
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Durée</Label>
            <Select
              value={duration}
              onValueChange={(value) => setDuration(value as VulnIgnoreDuration)}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(VULN_IGNORE_DURATIONS) as VulnIgnoreDuration[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {VULN_IGNORE_DURATIONS[key].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button disabled={reason.length < 3 || accept.isPending} onClick={() => accept.mutate()}>
            {accept.isPending && <Loader2 className="animate-spin" />}
            Accepter le risque
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
