export const EDITIONS_PATH = '/_editions'

type Env = { ASSETS: { fetch(request: Request): Promise<Response> } }

const parisDate = (now: Date) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

export const createWorker = (editions: string[]) => ({
  async fetch(request: Request, { ASSETS }: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith(EDITIONS_PATH)) {
      return ASSETS.fetch(new Request(new URL('/404', url), { method: request.method })).then(
        ({ body, headers }) => new Response(body, { status: 404, headers }),
      )
    }
    const today = parisDate(new Date())
    const edition = editions.findLast((date) => date <= today)
    if (!edition) return ASSETS.fetch(request)

    const prefix = `${EDITIONS_PATH}/${edition}`
    const dated = new URL(prefix + url.pathname + url.search, url)
    const response = await ASSETS.fetch(new Request(dated, request))
    if (response.status === 404) return ASSETS.fetch(request)

    const location = response.headers.get('Location')
    if (!location) return response
    const headers = new Headers(response.headers)
    headers.set('Location', location.replace(prefix, ''))
    return new Response(null, { status: response.status, headers })
  },
})
