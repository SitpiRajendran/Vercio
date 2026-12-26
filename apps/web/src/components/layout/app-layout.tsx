import { useEffect, useRef, type ReactNode } from 'react'
import { useRouterState } from '@tanstack/react-router'
import type { SessionUser } from '@vercio/shared'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { WorkbenchProvider } from '@/components/workbench/workbench'
import { AppSidebar } from './app-sidebar'
import { CommandPalette } from './command-palette'

const MAIN_ID = 'contenu'
const TITLE_ID = 'titre-page'

function useFocusOnNavigation() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const main = useRef<HTMLElement>(null)
  const previous = useRef(pathname)
  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (!main.current?.contains(document.activeElement)) main.current?.focus()
  }, [pathname])
  return main
}

export function AppLayout({ user, children }: { user: SessionUser; children: ReactNode }) {
  const main = useFocusOnNavigation()
  return (
    <SidebarProvider className="bg-sidebar">
      <a
        href={`#${MAIN_ID}`}
        onClick={(event) => {
          event.preventDefault()
          main.current?.focus()
        }}
        className="bg-foreground text-background fixed top-3 left-3 z-50 -translate-y-20 rounded-full px-5 py-2.5 text-sm font-semibold focus:translate-y-0"
      >
        Aller au contenu
      </a>
      <AppSidebar user={user} />
      {/* min-w-0 : un texte tronqué (image, URL) ne doit jamais élargir la page. */}
      <SidebarInset
        ref={main}
        id={MAIN_ID}
        tabIndex={-1}
        aria-labelledby={TITLE_ID}
        className="h-svh min-h-0 min-w-0 overflow-hidden outline-none md:h-[calc(100svh-1.25rem)]"
      >
        <WorkbenchProvider>
          {children}
          <CommandPalette />
        </WorkbenchProvider>
      </SidebarInset>
    </SidebarProvider>
  )
}

export function PageHeader({
  title,
  documentTitle = typeof title === 'string' ? title : undefined,
  description,
  actions,
  leading,
}: {
  title: ReactNode
  documentTitle?: string
  description?: ReactNode
  actions?: ReactNode
  /** Avant le titre : avatar du projet… */
  leading?: ReactNode
}) {
  useEffect(() => {
    document.title = documentTitle ? `${documentTitle} · Vercio` : 'Vercio'
  }, [documentTitle])
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pt-4 pb-3 md:px-6 md:pt-6">
      <SidebarTrigger className="-ml-1.5" />
      {leading}
      <div className="min-w-0 flex-1 basis-52">
        <h1 id={TITLE_ID} className="text-2xl leading-tight font-semibold break-words md:text-3xl">
          {title}
        </h1>
        {description && <div className="text-muted-foreground mt-0.5 text-sm">{description}</div>}
      </div>
      {actions}
    </header>
  )
}
