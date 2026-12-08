// ReelForge Studio — AI Director chat with voice input.
//
// A conversational brainstorm partner that lives in the Remix panel. The user
// types (or speaks via the mic button) a video idea; the LLM replies with a
// script and structured settings; the component calls onApplySettings() which
// auto-fills every dropdown in the Remix panel.
//
// Voice input uses the browser's native Web Speech API (Chrome/Edge) — free,
// no backend needed. Requires HTTPS or localhost.
'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

export interface DirectorSettings {
  presetId?: string
  style?: string
  duration?: number
  aspect?: '16:9' | '9:16' | '1:1'
  engine?: string
  motion?: 'kenburns' | 'zoom-in' | 'zoom-out' | 'pan-right' | 'pan-left'
  quality?: 'draft' | 'final'
  voiceoverEnabled?: boolean
  voiceoverText?: string
  context?: string
  hookTemplate?: string
  captions?: boolean
  exportAspect?: '16:9' | '9:16'
  optimizeCost?: boolean
}

interface Notice {
  kind: 'ok' | 'error'
  text: string
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  applied?: string[]
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}
interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((e: unknown) => void) | null
  onresult: ((e: SpeechRecognitionEventLike) => void) | null
  start(): void
  stop(): void
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

export function DirectorChat({
  onApplySettings,
  onNotice,
}: {
  onApplySettings: (settings: DirectorSettings) => void
  onNotice: (n: Notice) => void
}) {
  const [chatInput, setChatInput] = useState('')
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([])
  const [isThinking, setIsThinking] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [chatHistory])

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop()
    }
  }, [])

  const toggleListening = () => {
    const Ctor = getSpeechRecognition()
    if (!Ctor) {
      onNotice({
        kind: 'error',
        text: 'Voice input needs Chrome or Edge, served over localhost or HTTPS.',
      })
      return
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop()
      setIsListening(false)
      return
    }

    const recognition = new Ctor()
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = 'en-US'

    recognition.onstart = () => setIsListening(true)
    recognition.onend = () => setIsListening(false)
    recognition.onerror = () => setIsListening(false)
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results as ArrayLike<ArrayLike<{ transcript: string }>>)
        .map((result) => (result as ArrayLike<{ transcript: string }>)[0].transcript)
        .join('')
        .trim()
      if (transcript) {
        setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
    }

    recognitionRef.current = recognition
    recognition.start()
  }

  const send = async () => {
    const text = chatInput.trim()
    if (!text || isThinking) return

    const userMsg: ChatMessage = { role: 'user', content: text }
    const newHistory = [...chatHistory, userMsg]
    setChatHistory(newHistory)
    setChatInput('')
    setIsThinking(true)

    try {
      const res = await fetch('/api/brainstorm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: chatHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string
        settings?: DirectorSettings
        error?: string
      }

      if (!res.ok || !data.reply) {
        onNotice({ kind: 'error', text: data.error || 'The Director could not respond.' })
        setChatHistory([...newHistory, { role: 'assistant', content: '(no response — try again)' }])
        return
      }

      const settings = data.settings || {}
      if (Object.keys(settings).length > 0) {
        onApplySettings(settings)
      }

      const applied: string[] = []
      if (settings.presetId) applied.push(`style: ${settings.presetId}`)
      if (settings.duration) applied.push(`${settings.duration}s`)
      if (settings.aspect) applied.push(settings.aspect)
      if (settings.engine) applied.push(`engine: ${settings.engine}`)
      if (settings.voiceoverText) applied.push('voiceover')
      if (settings.hookTemplate) applied.push(`hook: ${settings.hookTemplate}`)
      if (settings.optimizeCost) applied.push('cost-optimized')

      setChatHistory([
        ...newHistory,
        { role: 'assistant', content: data.reply, applied: applied.length ? applied : undefined },
      ])
    } catch (e) {
      onNotice({ kind: 'error', text: (e as Error).message || 'Network error' })
      setChatHistory([...newHistory, { role: 'assistant', content: '(network error)' }])
    } finally {
      setIsThinking(false)
    }
  }

  return (
    <div className="rounded-lg border border-emerald-800/40 bg-zinc-950 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-emerald-300">AI Director</span>
          <Badge variant="outline" className="border-emerald-700/50 text-[10px] text-emerald-400">
            GLM
          </Badge>
        </div>
        {chatHistory.length > 0 && (
          <button
            onClick={() => setChatHistory([])}
            className="text-[11px] text-zinc-500 hover:text-zinc-300"
          >
            clear
          </button>
        )}
      </div>

      <div ref={scrollRef} className="mb-3 max-h-64 space-y-2 overflow-y-auto pr-1">
        {chatHistory.length === 0 && (
          <p className="text-xs italic text-zinc-600">
            Describe your video idea and the Director writes the script + configures every setting
            below. Try: &quot;15-second vertical TikTok about a cat running for SF mayor, 80s
            infomercial style, the cat says &apos;Vote for me, you fools&apos;&quot;
          </p>
        )}
        {chatHistory.map((m, i) => (
          <div
            key={i}
            className={`rounded-md p-2.5 text-xs leading-relaxed ${
              m.role === 'user'
                ? 'ml-8 border border-sky-800/40 bg-sky-950/30 text-sky-100'
                : 'mr-8 border border-zinc-800 bg-zinc-900 text-zinc-200'
            }`}
          >
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide opacity-60">
              {m.role === 'user' ? 'You' : 'Director'}
            </span>
            <span className="whitespace-pre-wrap">{m.content}</span>
            {m.applied && m.applied.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {m.applied.map((a) => (
                  <Badge
                    key={a}
                    variant="outline"
                    className="border-emerald-700/40 bg-emerald-500/10 text-[9px] text-emerald-300"
                  >
                    ✓ {a}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        ))}
        {isThinking && (
          <div className="mr-8 rounded-md border border-zinc-800 bg-zinc-900 p-2.5 text-xs text-zinc-500">
            <span className="animate-pulse">Director is writing…</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={toggleListening}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition ${
            isListening
              ? 'animate-pulse border-red-500/60 bg-red-500/20 text-red-300'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-emerald-600/50 hover:text-emerald-300'
          }`}
          title={isListening ? 'Stop listening' : 'Speak your prompt'}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </svg>
        </button>

        <input
          type="text"
          className="h-9 min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-emerald-600/60"
          placeholder={isListening ? 'Listening… speak now' : 'Describe your video idea…'}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void send()
            }
          }}
          disabled={isThinking}
        />

        <Button
          size="sm"
          onClick={() => void send()}
          disabled={isThinking || !chatInput.trim()}
          className="h-9 shrink-0 bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:from-emerald-500 hover:to-teal-500"
        >
          {isThinking ? '…' : 'Send'}
        </Button>
      </div>
    </div>
  )
}
