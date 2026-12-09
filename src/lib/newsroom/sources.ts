// SF / Bay Area newsroom source configuration.
// News = RSS feeds (reliable, no anti-bot). Events = HTML pages scraped via BrightData.

export type NewsCategory = 'general' | 'ai-tech' | 'vc-pe' | 'startup'

export interface NewsFeedSource {
  id: string
  label: string
  url: string
  category: NewsCategory
}

export const NEWS_FEEDS: NewsFeedSource[] = [
  {
    id: 'gn-sf-general',
    label: 'Google News — SF Bay Area',
    url: 'https://news.google.com/rss/search?q=San+Francisco+Bay+Area&hl=en-US&gl=US&ceid=US:en',
    category: 'general',
  },
  {
    id: 'gn-sf-ai',
    label: 'Google News — SF AI',
    url: 'https://news.google.com/rss/search?q=San+Francisco+AI+OR+%22artificial+intelligence%22&hl=en-US&gl=US&ceid=US:en',
    category: 'ai-tech',
  },
  {
    id: 'gn-sf-vc',
    label: 'Google News — SF Venture Capital',
    url: 'https://news.google.com/rss/search?q=San+Francisco+%22venture+capital%22+OR+%22startup+funding%22&hl=en-US&gl=US&ceid=US:en',
    category: 'vc-pe',
  },
  {
    id: 'mission-local',
    label: 'Mission Local',
    url: 'https://missionlocal.org/feed/',
    category: 'general',
  },
  {
    id: 'berkeleyside',
    label: 'Berkeleyside',
    url: 'https://www.berkeleyside.org/feed',
    category: 'general',
  },
  {
    id: 'sf-public-press',
    label: 'SF Public Press',
    url: 'https://sfpublicpress.org/feed/',
    category: 'general',
  },
]

export type EventCategory = 'community' | 'ai-tech' | 'vc-pe' | 'conference'

export interface EventHtmlSource {
  id: string
  label: string
  url: string
  category: EventCategory
  extractor: 'funcheap-bookmark'
  /** Date to assign to events found on this page. */
  dateHint: 'today'
}

export const EVENT_PAGES: EventHtmlSource[] = [
  {
    id: 'funcheap-today',
    label: 'Funcheap SF — Today',
    url: 'https://sf.funcheap.com/today/',
    category: 'community',
    extractor: 'funcheap-bookmark',
    dateHint: 'today',
  },
]

export const CATEGORY_LABELS: Record<string, string> = {
  general: 'General news',
  'ai-tech': 'AI / tech',
  'vc-pe': 'VC / PE',
  startup: 'Startup',
  community: 'Community / parties',
  conference: 'Conference',
  newsletter: 'Subscribed newsletter',
}

export const CATEGORY_COLORS: Record<string, string> = {
  general: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  'ai-tech': 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
  'vc-pe': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  startup: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  community: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  conference: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  newsletter: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
}
