import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { DEFAULT_HOME_STATS, type HomeStat, type HomeStats } from '@vercio/shared'
import { MeterList } from '@/components/home/hero'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { headline, placesOf } from '@/lib/dashboard'
import { metersOf } from '@/lib/meters'
import { HOME_STATS_KEY, useHomeStats } from '@/lib/monitoring'
import { useOverview } from '@/lib/overview'
import { useChecks } from '@/lib/use-checks'

const EMPTY = 'vide'

const SLOTS = ['En haut', 'En deuxième', 'En troisième', 'En bas']

const GROUPS: { label: string; stats: Partial<Record<HomeStat, string>> }[] = [
  {
    label: 'Sécurité et versions',
    stats: {
      security: 'Projets avec des failles graves',
      critical: 'Failles critiques',
      updates: 'Projets à mettre à jour',
      ready: 'Versions à déployer',
    },
  },
  {
    label: 'Fonctionnement',
    stats: {
      projects: 'Projets en ligne',
      containers: 'Conteneurs en marche',
      incidents: 'Pannes en cours',
      saturation: 'Services saturés',
      deployments: 'Derniers déploiements réussis',
      'last-deployment': 'Dernier déploiement',
    },
  },
  {
    label: 'Sauvegardes',
    stats: {
      backups: 'Sauvegardes réussies',
      unprotected: 'Projets jamais sauvegardés',
      'backup-size': 'Taille des sauvegardes',
    },
  },
  {
    label: 'Serveur',
    stats: { disk: 'Disque occupé', cpu: 'Processeur', memory: 'Mémoire' },
  },
]

/** Une statistique déjà placée ailleurs échange sa place. */
function place(stats: HomeStats, slot: number, stat: HomeStat | null): HomeStats {
  return stats.map((current, index) => {
    if (index === slot) return stat
    return stat && current === stat ? stats[slot]! : current
  })
}

export function HomeStatsTab() {
  const saved = useHomeStats()
  if (saved.isError) return <p role="alert">{saved.error.message}</p>
  if (!saved.data) return <Skeleton className="h-80 w-full" />
  return <Form key={saved.data.join()} initial={saved.data} />
}

function Form({ initial }: { initial: HomeStats }) {
  const queryClient = useQueryClient()
  const [stats, setStats] = useState(initial)
  const save = useMutation({
    mutationFn: () => api.overview.saveStats(stats),
    onSuccess: (saved) => {
      queryClient.setQueryData(HOME_STATS_KEY, saved)
      toast.success('Accueil enregistré')
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">Statistiques de l’accueil</h2>
        <p className="text-muted-foreground max-w-2xl text-sm">
          Choisissez ce qu’affiche le bandeau de l’accueil, et à quelle place. Le choix vaut pour
          tous les utilisateurs.
        </p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="space-y-4">
          {SLOTS.map((label, slot) => (
            <div key={label} className="space-y-1.5">
              <Label htmlFor={`stat-${slot}`}>{label}</Label>
              <Select
                value={stats[slot] ?? EMPTY}
                onValueChange={(value) =>
                  setStats(place(stats, slot, value === EMPTY ? null : (value as HomeStat)))
                }
              >
                <SelectTrigger id={`stat-${slot}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value={EMPTY}>Ne rien afficher</SelectItem>
                  {GROUPS.map((group) => (
                    <SelectGroup key={group.label}>
                      <SelectLabel>{group.label}</SelectLabel>
                      {Object.entries(group.stats).map(([stat, name]) => (
                        <SelectItem key={stat} value={stat}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <Preview stats={stats} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => save.mutate()}
          disabled={stats.join() === initial.join() || save.isPending}
        >
          {save.isPending && <Loader2 className="animate-spin" />}
          Enregistrer
        </Button>
        <Button
          variant="outline"
          onClick={() => setStats(DEFAULT_HOME_STATS)}
          disabled={stats.join() === DEFAULT_HOME_STATS.join()}
        >
          Revenir au choix d’origine
        </Button>
      </div>
    </section>
  )
}

function Preview({ stats }: { stats: HomeStats }) {
  const { data } = useOverview()
  const dockerError = data?.dockerError ?? null
  const places = placesOf(data?.projects ?? [])
  const checks = useChecks(data?.projects ?? [], dockerError, stats)
  if (!data) return <Skeleton className="h-80 w-full rounded-3xl" />
  const meters = metersOf(stats, places, checks)
  return (
    <figure className="space-y-2">
      <div
        inert
        data-tone={headline(places, checks, dockerError).tone}
        className="hero bg-hero text-ink @container flex min-h-97 flex-col justify-center overflow-hidden rounded-3xl py-6 pl-4"
      >
        {meters.length ? (
          <MeterList meters={meters} isAdmin />
        ) : (
          <p className="pr-4 text-center font-medium">Le bandeau n’affichera que son message.</p>
        )}
      </div>
      <figcaption className="text-muted-foreground text-sm">
        Aperçu avec les chiffres actuels du serveur
      </figcaption>
    </figure>
  )
}
