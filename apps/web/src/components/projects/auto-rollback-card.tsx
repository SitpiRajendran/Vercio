import { useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { autoRollbackSchema, type EnvironmentView, type ProjectView } from '@vercio/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'

export function AutoRollbackCard({
  project,
  envId,
  canEdit,
}: {
  project: ProjectView
  envId: string
  canEdit: boolean
}) {
  const environment = project.environments.find((env) => env.id === envId)
  if (!environment) return null
  return (
    <Form
      key={`${environment.id}-${JSON.stringify(environment.autoRollback)}`}
      project={project}
      environment={environment}
      canEdit={canEdit}
    />
  )
}

function Form({
  project,
  environment,
  canEdit,
}: {
  project: ProjectView
  environment: EnvironmentView
  canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const [settings, setSettings] = useState(environment.autoRollback)
  const { onStartFailure, afterDeploy, afterRestarts } = settings
  const valid = autoRollbackSchema.safeParse(settings).success
  const changed = JSON.stringify(settings) !== JSON.stringify(environment.autoRollback)
  const save = useMutation({
    mutationFn: () => api.projects.autoRollback(project.id, environment.id, settings),
    onSuccess: (updated) => {
      queryClient.setQueryData(['projects', project.slug], updated)
      toast.success('Retour automatique enregistré')
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <div className="space-y-3">
      <div className="bg-card divide-y rounded-2xl px-4">
        <Rule
          id="rollback-start"
          title="Au démarrage"
          checked={onStartFailure}
          disabled={!canEdit}
          onChange={(value) => setSettings({ ...settings, onStartFailure: value })}
        >
          La nouvelle version ne démarre pas, ou rate son contrôle de santé.
        </Rule>
        <Rule
          id="rollback-deploy"
          title="Juste après la mise en ligne"
          checked={afterDeploy.enabled}
          disabled={!canEdit}
          onChange={(enabled) =>
            setSettings({ ...settings, afterDeploy: { ...afterDeploy, enabled } })
          }
        >
          Au premier plantage d’un service dans les
          <Amount
            label="Minutes après la mise en ligne"
            value={afterDeploy.minutes}
            max={1440}
            disabled={!canEdit || !afterDeploy.enabled}
            onChange={(minutes) =>
              setSettings({ ...settings, afterDeploy: { ...afterDeploy, minutes } })
            }
          />
          minutes.
        </Rule>
        <Rule
          id="rollback-restarts"
          title="Plus tard, après des redémarrages"
          checked={afterRestarts.enabled}
          disabled={!canEdit}
          onChange={(enabled) =>
            setSettings({ ...settings, afterRestarts: { ...afterRestarts, enabled } })
          }
        >
          Le service est d’abord redémarré. Retour s’il plante encore après
          <Amount
            label="Nombre de redémarrages"
            value={afterRestarts.restarts}
            max={20}
            disabled={!canEdit || !afterRestarts.enabled}
            onChange={(restarts) =>
              setSettings({ ...settings, afterRestarts: { ...afterRestarts, restarts } })
            }
          />
          redémarrages en
          <Amount
            label="Durée de comptage en minutes"
            value={afterRestarts.minutes}
            max={1440}
            disabled={!canEdit || !afterRestarts.enabled}
            onChange={(minutes) =>
              setSettings({ ...settings, afterRestarts: { ...afterRestarts, minutes } })
            }
          />
          minutes.
        </Rule>
      </div>
      {environment.restartPolicy === 'no' && afterRestarts.enabled && (
        <p className="text-warning text-sm">
          Le redémarrage automatique est coupé sur cet environnement : un service planté reste
          arrêté, et la dernière règle ne se déclenche pas.
        </p>
      )}
      <p className="text-muted-foreground max-w-[80ch] text-sm">
        Seuls comptent les services modifiés par la nouvelle version : une base de données inchangée
        qui plante ne fait pas revenir en arrière. Les données ne sont pas modifiées. Après un
        retour, manuel ou automatique, Vercio ne remonte pas plus loin.
      </p>
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={!changed || !valid || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />}
            Enregistrer
          </Button>
        </div>
      )}
    </div>
  )
}

function Rule({
  id,
  title,
  checked,
  disabled,
  onChange,
  children,
}: {
  id: string
  title: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <div className="min-w-0 space-y-1">
        <Label htmlFor={id} className="font-medium">
          {title}
        </Label>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {children}
        </div>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  )
}

function Amount({
  label,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string
  value: number
  max: number
  disabled: boolean
  onChange: (value: number) => void
}) {
  return (
    <Input
      type="number"
      aria-label={label}
      min={1}
      max={max}
      disabled={disabled}
      value={value || ''}
      aria-invalid={value < 1 || value > max}
      onChange={(event) => onChange(event.target.valueAsNumber || 0)}
      className="text-foreground h-8 w-16 text-center"
    />
  )
}
