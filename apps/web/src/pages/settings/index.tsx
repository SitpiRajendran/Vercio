import { useEffect, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { hasRole } from '@vercio/shared'
import { PageHeader } from '@/components/layout/app-layout'
import { StickyTabsList } from '@/components/layout/sticky-tabs-list'
import { Tabs, TabsContent, TabsTrigger } from '@/components/ui/tabs'
import { useCurrentUser } from '@/lib/auth'
import { CodeToImageFlow } from '@/components/projects/code-to-image-flow'
import { ApiTokensTab } from './api-tokens'
import { BackupsSettingsTab } from './backups'
import { GitProvidersTab } from './git-providers'
import { ImageUpdatesTab } from './image-updates'
import { NotificationsSettingsTab } from './notifications'
import { RegistriesTab } from './registries'
import { SecuritySettingsTab } from './security'
import { SsoSettingsTab } from './sso'
import { SystemInfoTab } from './system-info'
import { EmptyState } from './resource-list'
import { UsersTab } from './users'
import { WebhooksSettingsTab } from './webhooks'

const TABS = [
  'users',
  'connexion',
  'code',
  'webhooks',
  'api',
  'notifications',
  'sauvegardes',
  'mises-a-jour',
  'securite',
  'infos',
] as const
/** Anciens onglets, réunis dans « Code et images ». */
const LEGACY: Record<string, string> = { git: 'code', registries: 'code' }

/** Onglet ouvert d'office : `/parametres#registries`, par exemple depuis l'assistant de projet. */
function initialTab(): string {
  const hash = window.location.hash.slice(1)
  if (LEGACY[hash]) return LEGACY[hash]
  return (TABS as readonly string[]).includes(hash) ? hash : 'users'
}

export function SettingsPage() {
  const { data: user } = useCurrentUser()
  const isAdmin = user ? hasRole(user.roles, 'vercio-admin') : false
  // Onglet lié à l'adresse (`#sauvegardes`) : un lien ou le bouton précédent l'ouvrent.
  const [tab, setTab] = useState(initialTab)
  useEffect(() => {
    const sync = () => setTab(initialTab())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const choose = (value: string) => {
    setTab(value)
    window.history.replaceState(null, '', `#${value}`)
  }

  return (
    <>
      <PageHeader
        title="Paramètres"
        description="Utilisateurs, connexion SSO, code et images (GitLab, GitHub, registries), webhooks, notifications, sauvegardes et mises à jour"
      />
      <div className="p-4 md:px-10 md:py-6">
        {isAdmin ? (
          <Tabs value={tab} onValueChange={choose}>
            <StickyTabsList>
              <TabsTrigger value="users">Utilisateurs</TabsTrigger>
              <TabsTrigger value="connexion">Connexion SSO</TabsTrigger>
              <TabsTrigger value="code">Code et images</TabsTrigger>
              <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
              <TabsTrigger value="api">API</TabsTrigger>
              <TabsTrigger value="notifications">Notifications</TabsTrigger>
              <TabsTrigger value="sauvegardes">Sauvegardes</TabsTrigger>
              <TabsTrigger value="mises-a-jour">Mises à jour</TabsTrigger>
              <TabsTrigger value="securite">Sécurité</TabsTrigger>
              <TabsTrigger value="infos">Pour les nerds</TabsTrigger>
            </StickyTabsList>
            <TabsContent value="users" className="pt-4">
              <UsersTab />
            </TabsContent>
            <TabsContent value="connexion" className="pt-4">
              <SsoSettingsTab />
            </TabsContent>
            <TabsContent value="code" className="space-y-8 pt-4">
              <CodeToImageFlow />
              <section className="space-y-3">
                <h2 className="text-xl font-semibold">GitLab et GitHub</h2>
                <GitProvidersTab />
              </section>
              <section className="space-y-3">
                <h2 className="text-xl font-semibold">Registries d’images</h2>
                <RegistriesTab />
              </section>
            </TabsContent>
            <TabsContent value="webhooks" className="pt-4">
              <WebhooksSettingsTab />
            </TabsContent>
            <TabsContent value="api" className="pt-4">
              <ApiTokensTab />
            </TabsContent>
            <TabsContent value="notifications" className="pt-4">
              <NotificationsSettingsTab />
            </TabsContent>
            <TabsContent value="sauvegardes" className="pt-4">
              <BackupsSettingsTab />
            </TabsContent>
            <TabsContent value="mises-a-jour" className="pt-4">
              <ImageUpdatesTab />
            </TabsContent>
            <TabsContent value="securite" className="pt-4">
              <SecuritySettingsTab />
            </TabsContent>
            <TabsContent value="infos" className="pt-4">
              <SystemInfoTab />
            </TabsContent>
          </Tabs>
        ) : (
          <EmptyState icon={<ShieldAlert />} title="Accès réservé aux administrateurs">
            Les paramètres nécessitent le rôle vercio-admin.
          </EmptyState>
        )}
      </div>
    </>
  )
}
