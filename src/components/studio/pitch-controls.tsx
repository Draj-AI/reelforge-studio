// ReelForge Studio — Pitch controls (voice / perspective / format + real-person flag).
//
// Drop-in controlled component for the Newsroom. It loads its option lists from
// GET /api/pitch and reports changes through onChange(). The parent owns the
// state and sends it to POST /api/pitch when the "10 Ideas" button is clicked.
'use client'

import { useEffect, useState } from 'react'

export interface PitchOptions {
  personaId: string
  perspectiveId: string
  formatId: string
  realPerson: boolean
}

export const DEFAULT_PITCH_OPTIONS: PitchOptions = {
  personaId: '',
  perspectiveId: '',
  formatId: '',
  realPerson: false,
}

interface Option {
  id: string
  label: string
}

interface OptionLists {
  personas: Option[]
  perspectives: Option[]
  formats: Option[]
}

type SelectField = 'personaId' | 'perspectiveId' | 'formatId'

export function PitchControls({
  value,
  onChange,
}: {
  value: PitchOptions
  onChange: (next: PitchOptions) => void
}) {
  const [lists, setLists] = useState<OptionLists>({ personas: [], perspectives: [], formats: [] })
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/pitch')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad status'))))
      .then((d: Partial<OptionLists>) => {
        if (cancelled) return
        setLists({
          personas: d.personas || [],
          perspectives: d.perspectives || [],
          formats: d.formats || [],
        })
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const set = (patch: Partial<PitchOptions>) => onChange({ ...value, ...patch })

  const selects: Array<{
    id: string
    label: string
    field: SelectField
    empty: string
    options: Option[]
  }> = [
    { id: 'pitch-persona', label: 'Voice', field: 'personaId', empty: 'Mixed voices', options: lists.personas },
    { id: 'pitch-perspective', label: 'Perspective', field: 'perspectiveId', empty: 'No viewpoint lens', options: lists.perspectives },
    { id: 'pitch-format', label: 'Format', field: 'formatId', empty: 'Any format', options: lists.formats },
  ]

  const selectClass =
    'h-8 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-100 outline-none focus:border-emerald-600/60'
  const labelClass = 'mb-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-500'

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {selects.map((s) => (
          <div key={s.id}>
            <label className={labelClass} htmlFor={s.id}>
              {s.label}
            </label>
            <select
              id={s.id}
              className={selectClass}
              value={value[s.field]}
              onChange={(e) => set({ [s.field]: e.target.value } as Partial<PitchOptions>)}
            >
              <option value="">{s.empty}</option>
              {s.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs text-zinc-300">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={value.realPerson}
          onChange={(e) => set({ realPerson: e.target.checked })}
        />
        <span>
          Mentions a real person
          <span className="block text-[11px] text-zinc-500">
            Scripts stay clearly satirical and are prefixed with [SATIRE].
          </span>
        </span>
      </label>

      {loadError && (
        <p className="mt-2 text-[11px] text-amber-400">
          Could not load the option lists. Pitches still work with the defaults.
        </p>
      )}
    </div>
  )
}
