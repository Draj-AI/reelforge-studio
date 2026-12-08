// ReelForge Studio — /api/seed-library
//
// Seeds the CustomPreset + StoryTemplate tables with 58 curated visual styles
// and 10 viral story structures. This is the API equivalent of
// scripts/seed-library.ts — it runs inside the Next.js app so you don't need
// tsx or the prisma CLI in the container.
//
// Idempotent: skips items that already exist (by name).
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isAuthed } from '@/lib/studio/auth'

export const dynamic = 'force-dynamic'

const STYLES = [
  // Cinematic Film
  { name: 'Blade Runner Cyberpunk', prompt: 'cyberpunk city, neon rain, dark shadows, cinematic lighting, 35mm lens, moody, Blade Runner style', motion: 'kenburns', category: 'cinematic' },
  { name: 'Wes Anderson Symmetry', prompt: 'perfectly symmetrical framing, pastel color palette, flat lighting, quirky retro aesthetic, Wes Anderson style', motion: 'pan-right', category: 'cinematic' },
  { name: 'Michael Bay Action', prompt: 'explosive action, low angle hero shot, orange and teal color grading, lens flares, fast cuts', motion: 'zoom-in', category: 'cinematic' },
  { name: 'Tarantino Tension', prompt: 'long take, slow build tension, 70s aesthetic, close-up on feet or hands, sudden violence, Tarantino style', motion: 'kenburns', category: 'cinematic' },
  { name: 'Nolan Epic Scale', prompt: 'grand epic scale, IMAX framing, desaturated colors, practical effects feel, Hans Zimmer score energy, Christopher Nolan style', motion: 'zoom-out', category: 'cinematic' },
  { name: 'Dark Documentary', prompt: 'cinematic true crime documentary, low-key lighting, desaturated colors, slow push in, serious mood', motion: 'zoom-in', category: 'cinematic' },
  { name: 'Found Footage Horror', prompt: 'shaky handheld camera, grainy night vision, dark forest, found footage style, suspenseful', motion: 'pan-right', category: 'cinematic' },
  { name: 'Film Noir B&W', prompt: '1940s black-and-white film noir, high contrast shadows, venetian blind lighting, cigarette smoke', motion: 'pan-left', category: 'cinematic' },
  { name: 'Spike Lee Dolly', prompt: 'Spike Lee dolly shot, character floating while background moves, urban setting, bold colors', motion: 'zoom-in', category: 'cinematic' },
  { name: 'A24 Indie Aesthetic', prompt: 'A24 indie film style, natural lighting, muted tones, intimate close-ups, melancholic mood, 16mm film grain', motion: 'kenburns', category: 'cinematic' },
  // Retro & Vintage
  { name: '80s VHS Infomercial', prompt: '1980s cheesy infomercial, VHS tape grain, bright neon colors, hard studio lighting, retro tech', motion: 'zoom-in', category: 'retro' },
  { name: '90s VHS Camcorder', prompt: '1990s home video, VHS grain, timestamp in corner, low quality, nostalgic', motion: 'kenburns', category: 'retro' },
  { name: '1950s Technicolor', prompt: '1950s technicolor film, grainy film stock, vintage costumes, retro furniture, saturated warm colors', motion: 'kenburns', category: 'retro' },
  { name: '70s Retro Sci-Fi', prompt: '1970s retro science fiction, analog CRT displays, chrome and orange palette, grainy film', motion: 'zoom-in', category: 'retro' },
  { name: 'Silent Film Era', prompt: '1920s silent film, black and white, high contrast, vintage intertitle cards, exaggerated expressions', motion: 'kenburns', category: 'retro' },
  { name: 'Vaporwave Aesthetic', prompt: 'vaporwave, pastel pink and cyan gradients, grid horizon, classical statues, glitch effects', motion: 'pan-right', category: 'retro' },
  { name: 'Y2K Aesthetic', prompt: 'Y2K aesthetic, early 2000s, frosted plastic, metallic surfaces, blue and silver palette, futuristic optimism', motion: 'zoom-out', category: 'retro' },
  { name: 'Polaroid Snapshot', prompt: 'vintage Polaroid photo aesthetic, washed out colors, soft focus, white border, nostalgic warmth', motion: 'kenburns', category: 'retro' },
  // Animation & 3D
  { name: 'Studio Ghibli Anime', prompt: 'Studio Ghibli style, hand-drawn anime, lush green landscapes, soft lighting, magical atmosphere', motion: 'pan-left', category: 'animation' },
  { name: 'Pixar 3D Render', prompt: 'Pixar-style 3D render, subsurface scattering, warm lighting, expressive characters, polished surfaces', motion: 'kenburns', category: 'animation' },
  { name: 'Stop-Motion Claymation', prompt: 'stop-motion claymation, handmade plasticine textures, miniature set lighting, charming imperfections', motion: 'kenburns', category: 'animation' },
  { name: '8-Bit Pixel Art', prompt: '8-bit pixel art, retro game aesthetic, limited color palette, blocky pixels, NES style', motion: 'kenburns', category: 'animation' },
  { name: 'Anime Speed Lines', prompt: 'dynamic anime style, cel shading, speed lines, dramatic angles, intense expression, shonen battle aesthetic', motion: 'zoom-in', category: 'animation' },
  { name: 'Watercolor Animation', prompt: 'hand-painted watercolor animation style, soft bleeding colors, textured paper background, dreamlike', motion: 'pan-right', category: 'animation' },
  { name: 'Low Poly 3D', prompt: 'low poly 3D render, flat shading, geometric shapes, minimalist, vibrant colors, PS1 era aesthetic', motion: 'kenburns', category: 'animation' },
  // Futuristic & Sci-Fi
  { name: 'Solarpunk Utopia', prompt: 'solarpunk, lush green technology, solar panels, vertical gardens, bright optimistic future, golden hour', motion: 'pan-right', category: 'scifi' },
  { name: 'Mars Colony', prompt: 'Mars colony, red dusty atmosphere, futuristic domes, space suits, harsh alien sunlight', motion: 'zoom-out', category: 'scifi' },
  { name: 'Space Station Interior', prompt: 'space station interior, zero gravity, white panels, blue LED lighting, viewport showing stars', motion: 'kenburns', category: 'scifi' },
  { name: 'Holographic Interface', prompt: 'futuristic holographic interface, translucent blue data, floating UI elements, dark background, sci-fi', motion: 'pan-left', category: 'scifi' },
  { name: 'Post-Apocalyptic', prompt: 'post-apocalyptic wasteland, overgrown ruins, dusty atmosphere, muted greens and browns, survival aesthetic', motion: 'zoom-in', category: 'scifi' },
  // Commercial & Advertising
  { name: 'Apple Commercial Minimalist', prompt: 'clean white background, soft natural lighting, minimalist, high-end product photography, shallow depth of field', motion: 'zoom-in', category: 'commercial' },
  { name: 'MrBeast Thumbnail', prompt: 'hyper-saturated colors, extreme high contrast, wide angle lens, surprised facial expression, bright studio lighting', motion: 'zoom-out', category: 'commercial' },
  { name: 'Luxury Car Commercial', prompt: 'sleek luxury car ad, glossy reflections, dramatic studio lighting, slow pan, premium aesthetic, black and chrome', motion: 'pan-right', category: 'commercial' },
  { name: 'Fast Food Ad', prompt: 'fast food commercial, extreme close-up of food, steam rising, warm appetizing lighting, over-saturated colors', motion: 'zoom-in', category: 'commercial' },
  { name: 'Nike Sport Ad', prompt: 'high-energy sports commercial, sweat and motion, dramatic backlighting, motivational, slow-motion action', motion: 'zoom-in', category: 'commercial' },
  { name: 'Pharmaceutical Ad', prompt: 'clean medical aesthetic, white coats, soft blue lighting, trustworthy, happy people, pharmaceutical commercial', motion: 'kenburns', category: 'commercial' },
  // Social Media
  { name: 'TikTok Get Ready With Me', prompt: 'extreme close up, high contrast ring lighting, hyper-stylized, 9:16 vertical, vibrant colors, beauty content', motion: 'kenburns', category: 'social' },
  { name: 'Instagram Travel Reel', prompt: 'travel reel, golden hour, drone-like sweeping shots, vibrant destination, aspirational lifestyle', motion: 'pan-right', category: 'social' },
  { name: 'YouTube Gaming Setup', prompt: 'gaming room, RGB LED strips, mechanical keyboard, dual monitors, dark room with colorful glow', motion: 'kenburns', category: 'social' },
  { name: 'LinkedIn Professional', prompt: 'professional headshot style, office background, soft natural lighting, business casual, clean aesthetic', motion: 'kenburns', category: 'social' },
  { name: 'Twitch Stream Overlay', prompt: 'Twitch stream aesthetic, webcam frame, game capture, chat sidebar, neon accent colors, gaming setup', motion: 'kenburns', category: 'social' },
  // Artistic & Abstract
  { name: 'Oil Painting Style', prompt: 'oil painting aesthetic, thick brushstrokes, rich textures, Renaissance lighting, canvas grain', motion: 'kenburns', category: 'artistic' },
  { name: 'Cyberpunk Glitch', prompt: 'glitch art, datamosh, RGB split, digital corruption, neon colors, VHS tracking errors', motion: 'zoom-in', category: 'artistic' },
  { name: 'Black Ink Sketch', prompt: 'black ink sketch, crosshatching, white background, hand-drawn, artistic, rough lines', motion: 'kenburns', category: 'artistic' },
  { name: 'Double Exposure', prompt: 'double exposure photography, silhouette with landscape inside, surreal, ethereal, blended images', motion: 'pan-right', category: 'artistic' },
  { name: 'Neon Wireframe', prompt: 'neon wireframe, glowing lines on black, 3D mesh, Tron aesthetic, electric blue and pink', motion: 'pan-left', category: 'artistic' },
  // Documentary & News
  { name: 'BBC News Studio', prompt: 'BBC news studio, professional broadcast lighting, clean desk, world map background, authoritative', motion: 'kenburns', category: 'news' },
  { name: 'Field Reporter', prompt: 'field reporter, outdoor setting, handheld camera, wind noise, breaking news aesthetic, serious tone', motion: 'kenburns', category: 'news' },
  { name: '60 Minutes Interview', prompt: '60 Minutes style interview, close-up, soft key light, dark background, serious journalistic tone', motion: 'zoom-in', category: 'news' },
  { name: 'Vice Documentary', prompt: 'Vice documentary style, gritty, on-the-ground, raw footage, urban environment, edgy reporting', motion: 'pan-right', category: 'news' },
  // Music Video
  { name: 'Rap Music Video', prompt: 'rap music video, mansion or luxury car, gold chains, slow-motion, high contrast, neon mood lighting', motion: 'zoom-in', category: 'music' },
  { name: 'EDM Festival', prompt: 'EDM festival, laser show, strobing lights, massive crowd, smoke effects, euphoric energy', motion: 'pan-right', category: 'music' },
  { name: 'Indie Acoustic', prompt: 'indie acoustic music video, cozy room, warm string lights, soft natural light, intimate, vinyl record aesthetic', motion: 'kenburns', category: 'music' },
  // Specialty
  { name: 'Thermal Camera', prompt: 'thermal camera view, heat signature colors, blue to red gradient, infrared, military or surveillance aesthetic', motion: 'pan-right', category: 'specialty' },
  { name: 'Drone Aerial', prompt: 'drone aerial shot, top-down view, sweeping landscape, smooth motion, cinematic, 4K quality', motion: 'pan-right', category: 'specialty' },
  { name: 'Time-Lapse City', prompt: 'time-lapse city, streaking lights, fast cloud movement, day to night transition, urban energy', motion: 'kenburns', category: 'specialty' },
  { name: 'Macro Insect', prompt: 'extreme macro photography, insect eye detail, shallow depth of field, nature documentary style', motion: 'zoom-in', category: 'specialty' },
  { name: 'Underwater Scene', prompt: 'underwater scene, caustic light patterns, blue green tones, bubbles, marine life, serene', motion: 'pan-left', category: 'specialty' },
]

const STORIES = [
  { name: 'The Wait What Hook', prompt: 'Start with a crazy, confusing statement or visual that makes no sense. Then spend the next 10 seconds explaining it. End with a punchline.', category: 'viral' },
  { name: 'The Us vs Them Rant', prompt: 'Start by calling out a specific group. Build anger/annoyance. Reveal a shocking truth. End with a call to action.', category: 'viral' },
  { name: 'The Fake Tutorial', prompt: 'Start like a helpful tutorial. Do something absurd or impossible. Reveal it was a joke.', category: 'viral' },
  { name: 'The Day in the Life Flex', prompt: 'Show a hyper-luxurious lifestyle. Contrast it with a subtle, unexpected struggle. End with a motivational quote.', category: 'viral' },
  { name: 'The News Parody', prompt: 'Read a real, ridiculous news headline. React with over-the-top sarcasm. Bring in a guest expert who is equally absurd.', category: 'viral' },
  { name: 'The Three Things List', prompt: 'Present three surprising facts or tips about a topic. Each one escalates in absurdity. End with the most unexpected one.', category: 'viral' },
  { name: 'The POV Skit', prompt: 'Frame everything as POV. The viewer IS the character. Put them in an increasingly absurd situation.', category: 'viral' },
  { name: 'The Storytime', prompt: 'Start with Okay, story time. Tell a personal anecdote that escalates into something ridiculous. End with a lesson learned.', category: 'viral' },
  { name: 'The Hot Take', prompt: 'State a controversial opinion with absolute confidence. Defend it with increasingly absurd logic. End with a mic drop.', category: 'viral' },
  { name: 'The Did You Know', prompt: 'Present a mind-blowing fact. Explain why nobody is talking about it. Connect it to the viewers daily life.', category: 'viral' },
]

export async function POST(req: NextRequest) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: 'Passcode required' }, { status: 401 })
  }

  let stylesAdded = 0
  let stylesSkipped = 0
  let storiesAdded = 0
  let storiesSkipped = 0
  const errors: string[] = []

  for (const s of STYLES) {
    try {
      // Check if a preset with this name already exists.
      const existing = await db.customPreset.findFirst({ where: { name: s.name } })
      if (existing) {
        stylesSkipped++
        continue
      }
      await db.customPreset.create({ data: s })
      stylesAdded++
    } catch (e) {
      errors.push(`style "${s.name}": ${(e as Error).message.slice(0, 100)}`)
    }
  }

  for (const s of STORIES) {
    try {
      const existing = await db.storyTemplate.findFirst({ where: { name: s.name } })
      if (existing) {
        storiesSkipped++
        continue
      }
      await db.storyTemplate.create({ data: s })
      storiesAdded++
    } catch (e) {
      errors.push(`story "${s.name}": ${(e as Error).message.slice(0, 100)}`)
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    stylesAdded,
    stylesSkipped,
    storiesAdded,
    storiesSkipped,
    errors: errors.length > 0 ? errors : undefined,
  })
}
