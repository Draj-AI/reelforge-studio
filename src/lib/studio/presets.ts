// ReelForge Studio — style preset packs + smart engine routing (pure, unit-testable).
import type { MotionPreset, EngineId } from './types'

// ── Phase 6: Hook / trend templates for viral openers ──────────────────────

export interface HookTemplate {
  id: string
  label: string
  description: string
  firstShotDialogue: string
  firstShotPromptPrefix: string
}

export const HOOK_TEMPLATES: HookTemplate[] = [
  {
    id: 'pov',
    label: 'POV hook',
    description: '"POV: you just discovered..."',
    firstShotDialogue: 'POV: you just discovered something that changes everything.',
    firstShotPromptPrefix: 'POV perspective, direct camera address, ',
  },
  {
    id: 'nobody-talking',
    label: 'Nobody is talking about...',
    description: 'Conspiratorial opener',
    firstShotDialogue: 'Nobody is talking about this, and they absolutely should be.',
    firstShotPromptPrefix: 'dramatic close-up, conspiratorial energy, ',
  },
  {
    id: 'wait-for-it',
    label: 'Wait for it...',
    description: 'Builds anticipation',
    firstShotDialogue: 'Wait for it...',
    firstShotPromptPrefix: 'slow build, mysterious, suspenseful, ',
  },
  {
    id: 'three-things',
    label: '3 things nobody tells you',
    description: 'Listicle hook',
    firstShotDialogue: 'Three things nobody tells you about this.',
    firstShotPromptPrefix: 'listicle format, bold overlay text, fast cuts, ',
  },
  {
    id: 'this-changed',
    label: 'This changed everything',
    description: 'Transformative reveal',
    firstShotDialogue: 'This one thing changed everything.',
    firstShotPromptPrefix: 'transformative reveal, cinematic buildup, ',
  },
  {
    id: 'hot-take',
    label: 'Hot take',
    description: 'Provocative opener',
    firstShotDialogue: "This is going to be controversial, but someone has to say it.",
    firstShotPromptPrefix: 'confrontational, direct camera address, intense, ',
  },
  {
    id: 'storytime',
    label: 'Story time',
    description: 'Narrative hook',
    firstShotDialogue: 'Okay, story time. This actually happened.',
    firstShotPromptPrefix: 'casual, conversational, someone sitting and talking to camera, ',
  },
  {
    id: 'did-you-know',
    label: 'Did you know?',
    description: 'Fact-drop hook',
    firstShotDialogue: 'Did you know this? Because most people have no idea.',
    firstShotPromptPrefix: 'educational, infographic style, bold text, ',
  },
]

export function getHookTemplate(id: string): HookTemplate | null {
  return HOOK_TEMPLATES.find((h) => h.id === id) || null
}

export interface StylePreset {
  id: string
  label: string
  description: string
  style: string
  motion: MotionPreset
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'infomercial-80s',
    label: '80s Infomercial',
    description: 'VHS grain, saturated neon, hard studio lighting — the satirical Kuschnir look.',
    style:
      '1980s retro television infomercial, VHS grain, saturated neon colors, hard studio lighting, cheesy product-shot energy',
    motion: 'kenburns',
  },
  {
    id: 'cyberpunk-noir',
    label: 'Cyberpunk Noir',
    description: 'Rain-slicked streets, neon signage, moody cinematic lighting.',
    style:
      'cyberpunk noir at night, rain-slicked streets, glowing neon signage, moody cinematic lighting, reflective pavement',
    motion: 'zoom-in',
  },
  {
    id: 'film-noir-bw',
    label: 'Film Noir (B&W)',
    description: '1940s black-and-white, venetian-blind shadows, dramatic smoke.',
    style:
      '1940s black-and-white film noir, high contrast shadows, venetian blind lighting, cigarette smoke, dramatic framing',
    motion: 'pan-right',
  },
  {
    id: 'anime',
    label: 'Anime',
    description: 'Cel shading, speed lines, studio-quality key animation.',
    style:
      'vibrant anime style, cel shading, dynamic speed lines, studio-quality key animation, expressive faces',
    motion: 'pan-left',
  },
  {
    id: 'documentary',
    label: 'Documentary',
    description: 'Natural light, handheld realism, muted grade.',
    style:
      'modern documentary style, natural lighting, handheld camera realism, muted color grade, observational framing',
    motion: 'kenburns',
  },
  {
    id: 'blockbuster',
    label: 'Blockbuster Trailer',
    description: 'Epic sweeping shots, golden hour, anamorphic flares.',
    style:
      'epic blockbuster movie trailer, sweeping cinematic shots, dramatic golden hour light, anamorphic lens flares',
    motion: 'zoom-out',
  },
  {
    id: 'found-footage',
    label: 'Found Footage',
    description: 'Shaky camcorder, night vision, grainy low light.',
    style:
      'found-footage horror, shaky handheld camcorder, night vision green tint, grainy low-light footage',
    motion: 'kenburns',
  },
  {
    id: 'retro-scifi',
    label: 'Retro Sci-Fi',
    description: '70s analog CRT, chrome and orange palette.',
    style:
      '1970s retro science fiction, analog CRT displays, chrome and orange palette, grainy film, space-age optimism',
    motion: 'zoom-in',
  },
  {
    id: 'claymation',
    label: 'Claymation',
    description: 'Handmade plasticine textures, miniature set lighting.',
    style:
      'stop-motion claymation, handmade plasticine textures, miniature set lighting, charming imperfections',
    motion: 'kenburns',
  },
  {
    id: 'vaporwave',
    label: 'Vaporwave',
    description: 'Pastel gradients, grid horizon, glitch effects.',
    style:
      'vaporwave aesthetic, pastel pink and cyan gradients, grid horizon, classical statues, subtle glitch effects',
    motion: 'pan-right',
  },
]

export function getStylePreset(id: string): StylePreset | null {
  return STYLE_PRESETS.find((p) => p.id === id) || null
}

/**
 * Smart routing — pick the best engine for a shot given what is available.
 * Talking-character shots go to the lip-sync engine; scene shots to the
 * strongest keyed video model; otherwise the free built-in engine.
 * With `optimizeCost`, draft-quality exploration runs on the free built-in
 * engine and only `final` takes spend on paid engines.
 */
export function resolveAutoEngine(opts: {
  talking: boolean
  available: ReadonlySet<string>
  quality?: 'draft' | 'final'
  optimizeCost?: boolean
}): EngineId {
  if (opts.optimizeCost && opts.quality === 'draft') return 'zai-cinematic'
  if (opts.talking && opts.available.has('joypix-motion2')) return 'joypix-motion2'
  if (opts.available.has('wan-3.0')) return 'wan-3.0'
  return 'zai-cinematic'
}
