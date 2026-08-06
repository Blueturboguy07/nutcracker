// Nutcracker LLM provider client — src/modules/agent/providers.ts
//
// Direct-from-browser calls only (`anthropic-dangerous-direct-browser-access:
// true`) — the key never leaves this browser, no backend proxy. Anthropic
// API-key and Anthropic OAuth (`claude setup-token`) send different header
// sets (see callAnthropic below) — this is the single most bug-prone part of
// the app per PLAN.md, so the header sets are asserted exactly (present AND
// absent keys) in providers.test.ts.

import type { AgentSettings } from '../../lib/types'

const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-5'
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini'

interface AnthropicMessageResponse {
  content?: Array<{ type?: string; text?: string }>
}

interface OpenAIChatResponse {
  choices?: Array<{ message?: { content?: string } }>
}

interface ProviderErrorBody {
  error?: { message?: string }
}

/** Best-effort readable error message from a non-2xx response body; falls back to statusText. */
async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as ProviderErrorBody
    if (body?.error?.message) return body.error.message
  } catch {
    // Non-JSON error body — fall through to the fallback.
  }
  return fallback || 'Unknown error'
}

async function callAnthropic(settings: AgentSettings, system: string, user: string): Promise<string> {
  if (!settings.apiKey) throw new Error('Missing Anthropic API key.')

  const model = settings.model || DEFAULT_ANTHROPIC_MODEL

  const headers: Record<string, string> =
    settings.provider === 'anthropic-oauth'
      ? {
          // `claude setup-token` OAuth token — bearer auth, no x-api-key.
          Authorization: `Bearer ${settings.apiKey}`,
          'anthropic-version': '2023-06-01',
          'anthropic-beta': 'oauth-2025-04-20',
          'anthropic-dangerous-direct-browser-access': 'true',
          'content-type': 'application/json',
        }
      : {
          'x-api-key': settings.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
          'content-type': 'application/json',
        }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  })

  if (!res.ok) {
    const message = await readErrorMessage(res, res.statusText)
    throw new Error(`Anthropic error (${res.status}): ${message}`)
  }

  const data = (await res.json()) as AnthropicMessageResponse
  const text = data.content?.find((block) => typeof block.text === 'string')?.text
  if (!text) throw new Error('Anthropic returned an empty response.')
  return text
}

async function callOpenAI(settings: AgentSettings, system: string, user: string): Promise<string> {
  if (!settings.apiKey) throw new Error('Missing OpenAI API key.')

  const model = settings.model || DEFAULT_OPENAI_MODEL

  const headers: Record<string, string> = {
    Authorization: `Bearer ${settings.apiKey}`,
    'content-type': 'application/json',
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })

  if (!res.ok) {
    const message = await readErrorMessage(res, res.statusText)
    throw new Error(`OpenAI error (${res.status}): ${message}`)
  }

  const data = (await res.json()) as OpenAIChatResponse
  const text = data.choices?.[0]?.message?.content
  if (!text) throw new Error('OpenAI returned an empty response.')
  return text
}

/**
 * Calls the configured provider directly from the browser and returns the
 * assistant's text reply. Throws a readable error on any failure — callers
 * (runTask) are expected to catch and fall back to the deterministic
 * heuristic (zero-cost directive).
 */
export async function callLLM(settings: AgentSettings, system: string, user: string): Promise<string> {
  if (settings.provider === 'anthropic' || settings.provider === 'anthropic-oauth') {
    return callAnthropic(settings, system, user)
  }
  if (settings.provider === 'openai') {
    return callOpenAI(settings, system, user)
  }
  throw new Error('No AI provider configured.')
}
