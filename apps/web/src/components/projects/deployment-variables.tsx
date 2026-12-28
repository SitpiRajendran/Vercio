import { KeyRound } from 'lucide-react'
import type { DeploymentVariable } from '@vercio/shared'
import { ScrollRegion } from '@/components/common/scroll-region'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const SINCE_LABELS: Record<DeploymentVariable['since'], string> = {
  same: 'Identique',
  changed: 'Modifiée depuis',
  removed: 'Supprimée depuis',
}

export function DeploymentVariables({ variables }: { variables: DeploymentVariable[] | null }) {
  if (!variables?.length) return null
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>Variables de ce déploiement</CardTitle>
        <CardDescription>
          Comparées aux réglages actuels. Un retour à cette version garde les valeurs actuelles,
          sauf si vous demandez de reprendre celles-ci.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollRegion label="Variables de ce déploiement" className="rounded-lg border">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left text-xs">
              <tr className="border-b">
                <th className="px-3 py-2 font-medium">Variable</th>
                <th className="px-3 py-2 font-medium">Valeur</th>
                <th className="px-3 py-2 font-medium">Aujourd’hui</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {variables.map((item) => (
                <tr key={item.key}>
                  <td className="px-3 py-2 font-mono text-xs font-medium">{item.key}</td>
                  <td className="max-w-64 truncate px-3 py-2 font-mono text-xs">
                    {item.secret ? (
                      <span className="text-muted-foreground flex items-center gap-1">
                        <KeyRound className="size-3" />
                        secret
                      </span>
                    ) : (
                      item.value || '(vide)'
                    )}
                  </td>
                  <td
                    className={
                      item.since === 'same'
                        ? 'text-muted-foreground px-3 py-2 text-xs'
                        : 'text-warning px-3 py-2 text-xs'
                    }
                  >
                    {SINCE_LABELS[item.since]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </CardContent>
    </Card>
  )
}
