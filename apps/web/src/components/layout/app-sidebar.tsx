import { useState, type ReactNode } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import {
  ChevronsUpDown,
  History,
  Info,
  KeyRound,
  ShieldCheck,
  LayoutGrid,
  LogOut,
  Moon,
  Network,
  Plus,
  Search,
  Server,
  Settings,
  Sun,
  Languages,
  CircleArrowUp,
} from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { hasRole, ROLE_LABELS, type SessionUser } from '@vercio/shared'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { StatusDot } from '@/components/common/status-dot'
import { ProjectAvatar } from '@/components/projects/project-avatar'
import { newerVersion } from '@/lib/dashboard'
import { useImageUpdates, useVulnerabilities } from '@/lib/monitoring'
import { environmentStatus, useOverview, type Tone } from '@/lib/overview'
import { isDeploying, isReady, usePendingUpdates } from '@/lib/pending'
import { openCommandPalette } from './command-palette'
import { api } from '@/lib/api'
import { ChangePasswordDialog } from './change-password-dialog'
import { RecoveryNotice, TotpDevicesDialog } from './totp-devices-dialog'
import { VercioWordmark } from './vercio-logo'
import { UPDATE_RUNNING, UpdateDialog, UpdateNotice, useUpdateStatus } from './vercio-update'
import { meQueryKey } from '@/lib/auth'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { LANGUAGES, chooseLanguage, otherLanguage } from '@/lib/i18n'

const NAVIGATION = [
  { to: '/', label: 'Accueil', icon: LayoutGrid },
  { to: '/securite', label: 'Sécurité', icon: ShieldCheck },
  { to: '/mises-a-jour', label: 'Mises à jour', icon: CircleArrowUp },
  { to: '/evenements', label: 'Activité', icon: History },
  { to: '/carte', label: 'Carte et ports', icon: Network },
  { to: '/conteneurs', label: 'Hôte', icon: Server },
] as const

const TONE_ORDER: Tone[] = ['error', 'busy', 'warning', 'ok', 'stopped']

function useNavigationBadges(isAdmin: boolean): Partial<Record<string, ReactNode>> {
  const environments = useVulnerabilities().data?.environments ?? []
  const updates = useImageUpdates().data
  const critical = environments.reduce((total, item) => total + item.fixable.critical, 0)
  const flaws = environments.reduce((total, item) => total + item.fixable.high, critical)
  const images = updates?.images.filter((item) => item.status === 'rebuilt' || newerVersion(item))
  const available =
    (images?.length ?? 0) + (isAdmin && updates?.docker?.status === 'available' ? 1 : 0)
  return {
    '/securite': flaws > 0 && (
      <CountBadge
        count={flaws}
        tone={critical ? 'critical' : 'neutral'}
        label={flaws > 1 ? `${flaws} failles à corriger` : 'Une faille à corriger'}
      />
    ),
    '/mises-a-jour': available > 0 && (
      <CountBadge
        count={available}
        tone="lagoon"
        label={available > 1 ? `${available} mises à jour possibles` : 'Une mise à jour possible'}
      />
    ),
  }
}

export function AppSidebar({ user }: { user: SessionUser }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const overview = useOverview()
  const isAdmin = hasRole(user.roles, 'vercio-admin')
  const pending = usePendingUpdates(
    overview.data?.projects ?? [],
    hasRole(user.roles, 'vercio-deployer'),
  )
  const badges = useNavigationBadges(isAdmin)
  const vulnerabilities = useVulnerabilities()
  const { isMobile, setOpenMobile } = useSidebar()
  const closeOnMobile = () => isMobile && setOpenMobile(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  // Mise à jour en cours (lancée ici ou ailleurs) : la progression s'affiche d'office.
  const update = useUpdateStatus()
  const updating = !!update.data?.run && UPDATE_RUNNING.includes(update.data.run.phase)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center justify-between group-data-[collapsible=icon]:flex-col">
            <Link
              to="/"
              activeOptions={{ exact: true }}
              onClick={closeOnMobile}
              aria-label="Vercio, accueil"
              className="flex h-11 items-center rounded-lg px-2 group-data-[collapsible=icon]:hidden"
            >
              <VercioWordmark className="h-4.5 w-auto" />
            </Link>
            <SidebarTrigger className="text-muted-foreground hidden md:inline-flex" />
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Rechercher (Ctrl K)"
              className="bg-soft text-muted-foreground"
              onClick={() => {
                closeOnMobile()
                openCommandPalette()
              }}
            >
              <Search />
              <span>Rechercher…</span>
              <kbd className="ml-auto font-mono text-xs">Ctrl K</kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAVIGATION.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    tooltip={item.label}
                    isActive={item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)}
                  >
                    <Link
                      to={item.to}
                      activeOptions={{ exact: item.to === '/' }}
                      onClick={closeOnMobile}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                      {badges[item.to]}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Projets</SidebarGroupLabel>
          {isAdmin && (
            <SidebarGroupAction asChild title="Nouveau projet">
              <Link to="/projets/nouveau" onClick={closeOnMobile}>
                <Plus />
                <span className="sr-only">Nouveau projet</span>
              </Link>
            </SidebarGroupAction>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {overview.data?.projects.map((project) => {
                const tones = project.environments.map((env) => environmentStatus(env).tone)
                const tone = TONE_ORDER.find((item) => tones.includes(item)) ?? 'stopped'
                const path = `/projets/${project.slug}`
                const ready = project.environments
                  .filter((env) => !isDeploying(env) && isReady(pending.get(env.id)))
                  .reduce((total, env) => total + (pending.get(env.id)?.commits.length || 1), 0)
                const critical = (vulnerabilities.data?.environments ?? [])
                  .filter((item) => item.projectId === project.id)
                  .reduce((total, item) => total + item.fixable.critical, 0)
                return (
                  <SidebarMenuItem key={project.id}>
                    <SidebarMenuButton
                      asChild
                      tooltip={project.name}
                      isActive={pathname === path || pathname.startsWith(`${path}/`)}
                    >
                      <Link
                        to="/projets/$slug"
                        params={{ slug: project.slug }}
                        onClick={closeOnMobile}
                      >
                        <ProjectAvatar
                          project={project}
                          size="sm"
                          className="-ml-1 group-data-[collapsible=icon]:-ml-1.5"
                        />
                        <span className="truncate group-data-[collapsible=icon]:hidden">
                          {project.name}
                        </span>
                        <span className="mr-0.5 ml-auto flex items-center gap-2.5 overflow-visible! group-data-[collapsible=icon]:hidden">
                          {critical > 0 && (
                            <CountBadge
                              count={critical}
                              tone="critical"
                              label={
                                critical > 1
                                  ? `${critical} failles critiques`
                                  : 'Une faille critique'
                              }
                            />
                          )}
                          {ready > 0 && (
                            <CountBadge
                              count={ready}
                              tone="lagoon"
                              label={
                                ready > 1
                                  ? `${ready} commits prêts à déployer`
                                  : 'Un commit prêt à déployer'
                              }
                            />
                          )}
                          <StatusDot
                            tone={tone}
                            labelled
                            className="in-data-[active=true]:bg-sidebar in-data-[active=true]:ring-sidebar rounded-full in-data-[active=true]:ring-2"
                          />
                        </span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
              {overview.data?.projects.length === 0 && (
                <p className="text-muted-foreground px-2 text-xs group-data-[collapsible=icon]:hidden">
                  Aucun projet.
                </p>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UpdateNotice onOpen={() => setAboutOpen(true)} />
          </SidebarMenuItem>
          {user.provider === 'local' && (
            <SidebarMenuItem>
              <RecoveryNotice />
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Paramètres"
              isActive={pathname.startsWith('/parametres')}
            >
              <Link to="/parametres" onClick={closeOnMobile}>
                <Settings />
                <span>Paramètres</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <UserMenu user={user} onAbout={() => setAboutOpen(true)} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      {(aboutOpen || updating) && (
        <UpdateDialog isAdmin={isAdmin} onClose={() => setAboutOpen(false)} />
      )}
    </Sidebar>
  )
}

const BADGE_TONES = {
  critical: 'bg-destructive text-destructive-foreground',
  neutral: 'bg-muted text-foreground',
  lagoon: 'bg-lagoon text-ink',
}

function CountBadge({
  count,
  tone,
  label,
}: {
  count: number
  tone: keyof typeof BADGE_TONES
  label: string
}) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'ml-auto min-w-5.5 shrink-0 rounded-full px-1.5 text-center text-xs leading-5.5 font-semibold group-data-[collapsible=icon]:hidden',
        BADGE_TONES[tone],
      )}
    >
      {count}
    </span>
  )
}

function UserMenu({ user, onAbout }: { user: SessionUser; onAbout: () => void }) {
  const { theme, toggleTheme } = useTheme()
  const queryClient = useQueryClient()
  const [changingPassword, setChangingPassword] = useState(false)
  const [managingTotp, setManagingTotp] = useState(false)
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: ({ redirectTo }) => {
      // Session SSO : on ferme aussi la session Keycloak, qui renvoie ensuite vers /connexion.
      if (redirectTo) window.location.assign(redirectTo)
      else queryClient.setQueryData(meQueryKey, null)
    },
    onError: () => queryClient.setQueryData(meQueryKey, null),
  })
  const initials = user.displayName
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton size="lg">
            <Avatar className="size-8">
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.displayName}</span>
              <span className="text-muted-foreground truncate text-xs">
                {user.roles.map((role) => ROLE_LABELS[role].label).join(', ')}
              </span>
            </div>
            <ChevronsUpDown className="ml-auto size-4" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="end" className="min-w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="text-sm font-medium">{user.displayName}</div>
            <div className="text-muted-foreground text-xs">
              {user.email ?? user.username} · {user.provider === 'local' ? 'compte local' : 'SSO'}
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={toggleTheme}>
            {theme === 'dark' ? <Sun /> : <Moon />}
            {theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
          </DropdownMenuItem>
          {user.provider === 'local' && (
            <DropdownMenuItem onSelect={() => setChangingPassword(true)}>
              <KeyRound />
              Changer mon mot de passe
            </DropdownMenuItem>
          )}
          {user.provider === 'local' && (
            <DropdownMenuItem onSelect={() => setManagingTotp(true)}>
              <ShieldCheck />
              Double authentification
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => chooseLanguage(otherLanguage)} lang={otherLanguage}>
            <Languages />
            {LANGUAGES[otherLanguage]}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onAbout}>
            <Info />À propos de Vercio
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => logout.mutate()}>
            <LogOut />
            Se déconnecter
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
      {managingTotp && <TotpDevicesDialog onClose={() => setManagingTotp(false)} />}
    </>
  )
}
