// ReelForge Studio — Pitch Controls (persona selector for the 10-Ideas pitcher).
'use client'

import { useEffect, useState } from 'react'
import { Label } from '@/components/ui/label'

export interface PitchOptions {
  personaId: string
  count: number
}

export const DEFAULT_PITCH_OPTIONS: PitchOptions = {
  personaId: 'tabloid-gossip',
  count: 10,
}

interface PersonaOption {
  id: string
  label: string
  description: string
}

export function PitchControls({
  value,
  onChange,
}: {
  value: PitchOptions
  onChange: (v: PitchOptions) => void
}) {
  const [personas, setPersonas] = useState<PersonaOption[]>([])

  useEffect(() => {
    fetch('/api/pitch')
      .then((r) => r.json())
      .then((data) => {
        if (data.personas) setPersonas(data.personas)
      })
      .catch(() => {
        setPersonas([
          { id: 'tabloid-gossip', label: 'Tabloid Gossip', description: 'Scandalous, dramatic' },
          { id: 'dark-humor', label: 'Dark Humor', description: 'Cynical, morbid' },
          { id: 'snarky-tech-bro', label: 'Snarky Tech Bro', description: 'Startup jargon' },
          { id: 'left-pundit', label: 'Progressive Activist', description: 'Social justice focus' },
          { id: 'right-pundit', label: 'Conservative Pundit', description: 'Tradition + freedom' },
          { id: 'unhinged-conspiracy', label: 'Unhinged Conspiracy (Parody)', description: 'Absurd connections' },
          { id: 'wholesome-sarcastic', label: 'Wholesome Sarcasm', description: 'Passive-aggressive' },
          { id: 'deadpan-mundane', label: 'Deadpan Mundane', description: 'Bored by everything' },
          { id: 'true-crime-narrator', label: 'True Crime Narrator', description: 'Ominous, serious' },
          { id: 'telenovela', label: 'Telenovela Drama', description: 'Over-the-top emotions' },
          { id: 'condescending-expert', label: 'Condescending Expert', description: 'Explains obvious things' },
          { id: 'hype-man', label: 'Hype Man', description: 'MrBeast energy' },
        ])
      })
  }, [])

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label className="text-xs text-zinc-400">Narrative voice</Label>
        <select
          value={value.personaId}
          onChange={(e) => onChange({ ...value, personaId: e.target.value })}
          className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-600/60"
        >
          {personas.map((p) => (
            <option key={p.id} value={p.id} className="bg-zinc-950">
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs text-zinc-400">Number of pitches</Label>
        <select
          value={String(value.count)}
          onChange={(e) => onChange({ ...value, count: parseInt(e.target.value, 10) })}
          className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-600/60"
        >
          {[3, 5, 8, 10].map((c) => (
            <option key={c} value={String(c)} className="bg-zinc-950">
              {c} pitches
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
