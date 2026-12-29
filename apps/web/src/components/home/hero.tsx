import type { ReactNode } from 'react'
import { Link, linkOptions } from '@tanstack/react-router'
import type { HomeStat } from '@vercio/shared'
import { Check } from 'lucide-react'
import { PAGE_TITLE_ID, useDocumentTitle } from '@/components/layout/app-layout'
import { SidebarTrigger } from '@/components/ui/sidebar'
import type { HeroTone } from '@/lib/dashboard'
import type { Meter } from '@/lib/meters'
import { cn } from '@/lib/utils'

const SHORT_TITLE = 14
const LABEL_FITS_AFTER = 0.55
const LONG_VALUE = 5

const ACTIVITY = linkOptions({ to: '/evenements' })
const HOST = linkOptions({ to: '/conteneurs' })
const BACKUP_SETTINGS = linkOptions({ to: '/parametres', hash: 'sauvegardes' })
const BACKUP_STATS: HomeStat[] = ['backups', 'unprotected', 'backup-size']

const DESTINATIONS = {
  security: linkOptions({ to: '/securite' }),
  critical: linkOptions({ to: '/securite' }),
  updates: linkOptions({ to: '/mises-a-jour' }),
  ready: linkOptions({ to: '/mises-a-jour' }),
  projects: HOST,
  containers: HOST,
  incidents: ACTIVITY,
  saturation: ACTIVITY,
  deployments: ACTIVITY,
  'last-deployment': ACTIVITY,
  backups: ACTIVITY,
  unprotected: ACTIVITY,
  'backup-size': ACTIVITY,
  disk: HOST,
  cpu: HOST,
  memory: HOST,
} satisfies Record<HomeStat, object>

const STAGGER = [
  '@xl:ml-[12%] bg-hero-deep',
  'bg-hero-pale',
  '@xl:ml-[18%] bg-hero-deep',
  '@xl:ml-[6%] bg-hero-pale',
]

export function Hero({
  title,
  tone = 'neutral',
  children,
  actions,
  meters,
  isAdmin,
}: {
  title: string
  tone?: HeroTone
  children: ReactNode
  actions?: ReactNode
  meters: Meter[]
  isAdmin: boolean
}) {
  useDocumentTitle('Accueil')
  return (
    <header
      data-tone={tone}
      className="hero bg-hero text-ink @container overflow-hidden rounded-b-[2.25rem] transition-colors duration-600"
    >
      <SidebarTrigger className="hover:bg-ink/10 mt-3 ml-2.5 md:hidden" />
      <div className="grid items-center gap-7 pt-4 pb-9 pl-4 md:pt-9 md:pl-8 lg:pl-11 @4xl:grid-cols-[1.15fr_1fr]">
        <div className="min-w-0 pr-4">
          <h1
            id={PAGE_TITLE_ID}
            className={cn(
              'font-semibold tracking-[-0.045em]! wrap-anywhere',
              title.length <= SHORT_TITLE
                ? 'text-[clamp(3.25rem,8.6cqw,7rem)] leading-[0.95]'
                : 'text-[clamp(2.25rem,5cqw,4.25rem)] leading-none',
            )}
          >
            {title}
          </h1>
          <p className="mt-5 max-w-[32em] text-[1.0625rem] leading-snug font-medium text-pretty @4xl:text-[1.1875rem]">
            {children}
          </p>
          {actions && <div className="mt-6 flex flex-wrap gap-2">{actions}</div>}
        </div>
        {meters.length > 0 && <MeterList meters={meters} isAdmin={isAdmin} />}
      </div>
    </header>
  )
}

export function MeterList({ meters, isAdmin }: { meters: Meter[]; isAdmin: boolean }) {
  return (
    <ul className="grid min-w-0 gap-3" aria-label="État du serveur">
      {meters.map((meter, index) => (
        <li key={meter.id} className="min-w-0">
          <Rail
            meter={meter}
            className={STAGGER[index]}
            link={
              isAdmin && BACKUP_STATS.includes(meter.id) ? BACKUP_SETTINGS : DESTINATIONS[meter.id]
            }
          />
        </li>
      ))}
    </ul>
  )
}

function Rail({
  meter,
  link,
  className,
}: {
  meter: Meter
  link: typeof BACKUP_SETTINGS | (typeof DESTINATIONS)[Meter['id']]
  className?: string
}) {
  const position = `(100% - 5.25rem) * ${Math.min(1, Math.max(0, meter.ratio))}`
  const labelFirst = meter.ratio > LABEL_FITS_AFTER
  return (
    <Link
      {...link}
      className={cn(
        'hover:bg-hero-light focus-visible:outline-ink relative block h-19 rounded-l-full transition-colors focus-visible:-outline-offset-4',
        className,
      )}
    >
      <span
        className="ease-glide absolute top-2 flex size-15 items-center justify-center transition-[left] duration-600"
        style={{ left: `calc(${position} + 0.5rem)` }}
      >
        <span
          className={cn(
            'font-display flex size-full items-center justify-center rounded-full font-semibold tracking-tight',
            meter.value.length > LONG_VALUE ? 'text-[0.8125rem]' : 'text-[1.0625rem]',
            meter.alert ? 'bg-ink text-white' : 'text-ink bg-white',
          )}
        >
          {meter.done ? (
            <Check className="animate-in zoom-in-50 size-6 duration-500" strokeWidth={2.75} />
          ) : (
            meter.value
          )}
        </span>
      </span>
      <span
        className={cn(
          'absolute top-1/2 -translate-y-1/2 text-[0.8125rem] leading-tight font-medium @xl:text-sm',
          labelFirst ? 'left-4 text-right @xl:left-6' : 'right-2',
        )}
        style={
          labelFirst
            ? { right: `calc(100% - (${position}) - 0.5rem + 0.75rem)` }
            : { left: `calc(${position} + 5rem)` }
        }
      >
        <strong className="font-display line-clamp-2 text-base leading-tight font-semibold text-balance @xl:text-[1.0625rem] tracking-tight">
          {meter.label}
        </strong>
        <span className="block truncate">{meter.detail}</span>
      </span>
    </Link>
  )
}
