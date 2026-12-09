// ReelForge Studio — Perspective + Format axes.
//
// Additive companion to personas.ts (which is unchanged). A pitch is shaped by
// three independent controls: persona (tone/voice), perspective (viewpoint
// lens), and format (video structure).

export interface Axis {
  id: string
  label: string
  prompt: string
}

// Viewpoint lenses: argue in good faith, punch up at institutions, never at
// groups of people.
export const PERSPECTIVES: Axis[] = [
  { id: 'progressive', label: 'Progressive Lens', prompt: 'Argue from a progressive perspective: equity, climate action, corporate accountability. Punch up at institutions, never down at people.' },
  { id: 'conservative', label: 'Conservative Lens', prompt: 'Argue from a conservative perspective: free markets, individual liberty, tradition, local control. Punch up at institutions, never down at people.' },
  { id: 'libertarian', label: 'Libertarian Lens', prompt: 'Argue from a libertarian perspective: skeptical of regulation and surveillance, pro personal choice. Punch up at institutions.' },
  { id: 'populist', label: 'Populist Lens', prompt: 'Argue from a populist perspective: champion ordinary workers against distant elites and big corporations. Punch up, never at groups of people.' },
  { id: 'centrist', label: 'Centrist / Institutionalist', prompt: 'Argue from a centrist perspective: bipartisan compromise, policy details, institutional norms.' },
  { id: 'neutral', label: 'Neutral / Observational', prompt: 'Take no side. Find the humor in the situation itself and in human nature.' },
]

export const FORMATS: Axis[] = [
  { id: 'hot-take', label: '15s Hot Take', prompt: 'A rapid-fire, high-energy hot take. One idea, one punchline.' },
  { id: 'fake-ad', label: 'Fake Commercial', prompt: 'A cheesy retro TV commercial pitching a product or idea, with an absurd tagline.' },
  { id: 'news-anchor', label: 'Fake News Anchor', prompt: 'A serious breaking-news broadcast read by a clearly fictional anchor.' },
  { id: 'documentary', label: 'Documentary Intro', prompt: 'The dramatic opening of a documentary with a hushed narrator and building tension.' },
  { id: 'mockumentary', label: 'Mockumentary Interview', prompt: 'A deadpan talking-head interview with a fictional character reacting to the news.' },
]

export function getPerspective(id: string): Axis | null {
  return PERSPECTIVES.find((p) => p.id === id) || null
}

export function getFormat(id: string): Axis | null {
  return FORMATS.find((f) => f.id === id) || null
}
