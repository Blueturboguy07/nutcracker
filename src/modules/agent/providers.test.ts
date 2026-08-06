// src/modules/agent/providers.test.ts
// The header sets are the most bug-prone part of this app (PLAN.md) — every
// mode is asserted against the exact header keys/values it must send, and
// crucially, the header it must NOT send (x-api-key on OAuth calls, etc).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentSettings } from '../../lib/types'
import { callLLM } from './providers'

function jsonResponse(body: unknown, init: { ok?: boolean; status?: number } = {}): Response {
  const ok = init.ok ?? true
  const status = init.status ?? (ok ? 200 : 500)
  return {
    ok,
    status,
    statusText: ok ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response
}

function settings(overrides: Partial<AgentSettings> = {}): AgentSettings {
  return { id: 1, provider: 'anthropic', apiKey: 'test-key', model: '', ...overrides }
}

describe('callLLM — Anthropic API-key mode', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ content: [{ type: 'text', text: 'hello from claude' }] })),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends exactly the API-key header set and no Authorization header', async () => {
    const result = await callLLM(settings({ provider: 'anthropic', apiKey: 'sk-ant-api-abc' }), 'sys', 'usr')
    expect(result).toBe('hello from claude')

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect(init.method).toBe('POST')

    const headers = init.headers as Record<string, string>
    expect(headers).toEqual({
      'x-api-key': 'sk-ant-api-abc',
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json',
    })
    expect(headers.Authorization).toBeUndefined()
    expect(headers['anthropic-beta']).toBeUndefined()
  })

  it('defaults the model to claude-sonnet-5 and sets max_tokens 1500', async () => {
    await callLLM(settings({ provider: 'anthropic', model: '' }), 'sys', 'usr')
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.model).toBe('claude-sonnet-5')
    expect(body.max_tokens).toBe(1500)
    expect(body.system).toBe('sys')
    expect(body.messages).toEqual([{ role: 'user', content: 'usr' }])
  })

  it('respects a custom model when set', async () => {
    await callLLM(settings({ provider: 'anthropic', model: 'claude-opus-5' }), 'sys', 'usr')
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.model).toBe('claude-opus-5')
  })
})

describe('callLLM — Anthropic OAuth mode', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ content: [{ type: 'text', text: 'hello via oauth' }] })),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends Bearer auth + oauth beta header and NEVER x-api-key', async () => {
    const result = await callLLM(
      settings({ provider: 'anthropic-oauth', apiKey: 'sk-ant-oat-xyz' }),
      'sys',
      'usr',
    )
    expect(result).toBe('hello via oauth')

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')

    const headers = init.headers as Record<string, string>
    expect(headers).toEqual({
      Authorization: 'Bearer sk-ant-oat-xyz',
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'oauth-2025-04-20',
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json',
    })
    expect(headers['x-api-key']).toBeUndefined()
  })
})

describe('callLLM — OpenAI mode', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ choices: [{ message: { content: 'hello from gpt' } }] })),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends Bearer auth to the chat completions endpoint with system+user messages', async () => {
    const result = await callLLM(settings({ provider: 'openai', apiKey: 'sk-openai-abc' }), 'sys', 'usr')
    expect(result).toBe('hello from gpt')

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/chat/completions')

    const headers = init.headers as Record<string, string>
    expect(headers).toEqual({
      Authorization: 'Bearer sk-openai-abc',
      'content-type': 'application/json',
    })
    expect(headers['x-api-key']).toBeUndefined()
    expect(headers['anthropic-version']).toBeUndefined()

    const body = JSON.parse(init.body as string)
    expect(body.model).toBe('gpt-4o-mini')
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'usr' },
    ])
  })

  it('respects a custom model when set', async () => {
    await callLLM(settings({ provider: 'openai', model: 'gpt-4o' }), 'sys', 'usr')
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.model).toBe('gpt-4o')
  })
})

describe('callLLM — error handling', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('surfaces a readable message from a JSON error body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: { message: 'invalid x-api-key' } }, { ok: false, status: 401 })),
    )
    await expect(callLLM(settings({ provider: 'anthropic' }), 'sys', 'usr')).rejects.toThrow(
      /Anthropic error \(401\): invalid x-api-key/,
    )
  })

  it('surfaces a readable message for OpenAI HTTP errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: { message: 'insufficient_quota' } }, { ok: false, status: 429 })),
    )
    await expect(callLLM(settings({ provider: 'openai' }), 'sys', 'usr')).rejects.toThrow(
      /OpenAI error \(429\): insufficient_quota/,
    )
  })

  it('throws when the API key is missing', async () => {
    vi.stubGlobal('fetch', vi.fn())
    await expect(callLLM(settings({ provider: 'anthropic', apiKey: '' }), 'sys', 'usr')).rejects.toThrow(
      /Missing Anthropic API key/,
    )
    expect(fetch).not.toHaveBeenCalled()
  })

  it('throws for provider "none"', async () => {
    await expect(callLLM(settings({ provider: 'none' }), 'sys', 'usr')).rejects.toThrow(/No AI provider configured/)
  })

  it('throws when the response has no text content', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ content: [] })))
    await expect(callLLM(settings({ provider: 'anthropic' }), 'sys', 'usr')).rejects.toThrow(
      /Anthropic returned an empty response/,
    )
  })
})
