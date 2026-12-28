import { useQuery } from '@tanstack/react-query'
import type { EnvironmentView, ProjectView } from '@vercio/shared'
import { envTarget } from '@/components/projects/project-overview-card'
import { VariablesEditor } from '@/components/projects/variables-editor'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkbench } from '@/components/workbench/workbench'
import { api } from '@/lib/api'
import { useDeploymentPreview } from '@/lib/deployment-preview'
import { useProjectCompose } from '@/lib/project-compose'
import { translateMessage } from '@/lib/i18n'

export function VariablesTab({
  project,
  environment,
  canEdit,
}: {
  project: ProjectView
  environment: EnvironmentView
  canEdit: boolean
}) {
  const workbench = useWorkbench()
  const compose = useProjectCompose(project, canEdit)
  const preview = useDeploymentPreview(project, environment)
  const shared = useQuery({
    queryKey: ['projects', project.id, 'variables', 'shared'],
    queryFn: () => api.projects.variables(project.id),
  })
  const own = useQuery({
    queryKey: ['projects', project.id, 'variables', environment.id],
    queryFn: () => api.projects.variables(project.id, environment.id),
  })
  const analysis = compose.data?.analysis
  const error = shared.error ?? own.error
  const composeError = compose.error?.message ?? analysis?.error

  return (
    <Card>
      <CardHeader>
        <CardTitle>Variables du projet</CardTitle>
        <CardDescription>
          {project.type === 'single'
            ? 'Service seul : toutes les variables sont transmises au conteneur.'
            : 'Un service reçoit une variable s’il la cite dans le fichier Compose (${NOM} ou environment: [NOM]), ou s’il lit un env_file.'}{' '}
          Un secret est chiffré et n’est plus jamais affiché. Les modifications s’appliquent au
          prochain déploiement.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {composeError && (
          <p className="text-warning text-xs">
            Fichier Compose illisible ({translateMessage(composeError)}) : services inconnus.
          </p>
        )}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error.message}
          </p>
        ) : shared.data && own.data && !compose.isLoading ? (
          <VariablesEditor
            // Repart des valeurs enregistrées quand elles changent, pas à chaque actualisation.
            key={JSON.stringify([shared.data, own.data, compose.data?.content])}
            project={project}
            environment={environment}
            shared={shared.data}
            own={own.data}
            analysis={analysis?.error ? undefined : analysis}
            pending={preview.data?.changes?.variables ?? []}
            canEdit={canEdit}
            onDeploy={() => workbench.openDeploy(envTarget(project, environment))}
          />
        ) : (
          <Skeleton className="h-32 w-full" />
        )}
      </CardContent>
    </Card>
  )
}
