import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ROLE_LABELS, type ApiTokenRole, type ApiTokenView } from '@vercio/shared'
import { CopyField } from '@/components/common/copy-field'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { formatDate, formatRelative } from '@/lib/format'
import { EmptyState } from './resource-list'

const QUERY_KEY = ['api-tokens']
const ROLES: ApiTokenRole[] = ['vercio-deployer', 'vercio-viewer']
const NEVER = 'never'

export function ApiTokensTab() {
  const [creating, setCreating] = useState(false)
  const tokens = useQuery({ queryKey: QUERY_KEY, queryFn: api.apiTokens.list })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground max-w-2xl text-sm">
          Pour piloter Vercio depuis un script ou une CI. Un jeton lit ou déploie, mais ne touche
          jamais aux paramètres ni aux comptes.
        </p>
        <Button onClick={() => setCreating(true)}>
          <Plus />
          Nouveau jeton
        </Button>
      </div>
      {tokens.isPending && <Skeleton className="h-24 w-full" />}
      {tokens.error && (
        <p role="alert" className="text-destructive text-sm">
          {tokens.error.message}
        </p>
      )}
      {tokens.data?.length === 0 && (
        <EmptyState icon={<KeyRound />} title="Aucun jeton">
          Créez-en un pour appeler l’API de Vercio.
        </EmptyState>
      )}
      {!!tokens.data?.length && (
        <ul className="divide-y rounded-lg border">
          {tokens.data.map((token) => (
            <TokenRow key={token.id} token={token} />
          ))}
        </ul>
      )}
      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base">Exemple</CardTitle>
          <CardDescription>
            Lister les projets. Le jeton va dans l’en-tête Authorization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CopyField
            value={`curl -H "Authorization: Bearer $VERCIO_TOKEN" ${window.location.origin}/api/projects`}
          />
        </CardContent>
      </Card>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

function TokenRow({ token }: { token: ApiTokenView }) {
  const queryClient = useQueryClient()
  const revoke = useMutation({
    mutationFn: () => api.apiTokens.revoke(token.id),
    onSuccess: async () => {
      toast.success('Jeton révoqué')
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (error) => toast.error(error.message),
  })
  const expired = token.expiresAt !== null && new Date(token.expiresAt) < new Date()
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-medium">
          {token.name}{' '}
          <span className="text-muted-foreground font-mono text-xs">{token.preview}…</span>
        </p>
        <p className="text-muted-foreground text-xs">
          {ROLE_LABELS[token.role].label} · {token.username} ·{' '}
          {token.lastUsedAt ? `utilisé ${formatRelative(token.lastUsedAt)}` : 'jamais utilisé'} ·{' '}
          <span className={expired ? 'text-destructive' : undefined}>
            {token.expiresAt ? `expire le ${formatDate(token.expiresAt)}` : 'sans expiration'}
          </span>
        </p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        onClick={() => revoke.mutate()}
        disabled={revoke.isPending}
      >
        {revoke.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
        Révoquer
      </Button>
    </li>
  )
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [role, setRole] = useState<ApiTokenRole>('vercio-deployer')
  const [expiry, setExpiry] = useState('90')
  const create = useMutation({
    mutationFn: () =>
      api.apiTokens.create({
        name,
        role,
        expiresInDays: expiry === NEVER ? null : Number(expiry),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{create.data ? 'Jeton créé' : 'Nouveau jeton d’API'}</DialogTitle>
          <DialogDescription>
            {create.data
              ? 'Copiez-le maintenant : il ne sera plus jamais affiché.'
              : 'Il agit en votre nom, avec le rôle choisi ici.'}
          </DialogDescription>
        </DialogHeader>
        {create.data ? (
          <>
            <CopyField value={create.data.token} />
            <DialogFooter>
              <Button onClick={onClose}>Terminé</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              create.mutate()
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="tk-name">Nom</Label>
              <Input
                id="tk-name"
                placeholder="CI GitLab"
                autoComplete="off"
                maxLength={64}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tk-role">Rôle</Label>
              <Select value={role} onValueChange={(value) => setRole(value as ApiTokenRole)}>
                <SelectTrigger id="tk-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ROLE_LABELS[item].label} · {ROLE_LABELS[item].description}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tk-expiry">Expiration</Label>
              <Select value={expiry} onValueChange={setExpiry}>
                <SelectTrigger id="tk-expiry" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 jours</SelectItem>
                  <SelectItem value="90">90 jours</SelectItem>
                  <SelectItem value="365">1 an</SelectItem>
                  <SelectItem value={NEVER}>Jamais</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {create.error && (
              <p role="alert" className="text-destructive text-sm">
                {create.error.message}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                Annuler
              </Button>
              <Button type="submit" disabled={create.isPending || !name.trim()}>
                {create.isPending && <Loader2 className="animate-spin" />}
                Créer
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
