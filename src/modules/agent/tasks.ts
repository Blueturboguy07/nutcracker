// Nutcracker agent tasks — src/modules/agent/tasks.ts
//
// Each task is an `AgentTask<TContext>` (src/lib/types.ts, LAW): a function
// from a typed context to `{llmPrompt, heuristicFallback}`. Every
// heuristicFallback must produce real, useful, deterministic text with zero
// cost/no key configured (PLAN.md's zero-cost directive) — see
// tasks.test.ts, which asserts on content, not just "non-empty string".
//
// `runTask` dispatches by task NAME (a key of the TASKS registry below)
// rather than by function reference, so screens call e.g.
// `runTask(settings, 'coffeeChatPlan', { radarItem })`.

import type {
  AgentSettings,
  AgentTask,
  Bridge,
  Contact,
  LumaEvent,
  MetEntry,
  Profile,
  RadarItem,
  TaskResult,
} from '../../lib/types'
import { callLLM } from './providers'

export interface WeeklyDigestContext {
  contacts: Contact[]
  radar: RadarItem[]
}

export interface ProfileDiagnosisContext {
  profile: Profile
}

export interface CoffeeChatPlanContext {
  radarItem: RadarItem
}

export interface EventGamePlanContext {
  event: LumaEvent
  bridges: Bridge[]
  goal: string
  guestNames: string[]
}

export interface FollowUpDraftContext {
  metEntry: MetEntry
  /**
   * The event you met them at, when there is one. Null for the People
   * screen's row-level follow-up, where the contact came from a CSV import
   * and was never tied to an event — inventing "great meeting you at
   * <whatever event happens to be loaded>" there would put a false claim in
   * the user's outbox.
   */
  event: LumaEvent | null
}

const SYSTEM_PROMPT =
  'You are Nutcracker, a local-first networking assistant. Be concise, warm, specific, and never generic. ' +
  'Output plain text only — no markdown headers, no bullet asterisks.'

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName
}

// ---------------------------------------------------------------------------
// weeklyDigest
// ---------------------------------------------------------------------------

function weeklyDigestHeuristic(ctx: WeeklyDigestContext): string {
  if (ctx.contacts.length === 0) {
    return 'Import your LinkedIn connections to get your first weekly digest — Nutcracker needs a graph to work from.'
  }

  const mine = ctx.contacts.filter((c) => c.owner === 'me')
  const pooled = ctx.contacts.filter((c) => c.owner !== 'me')
  const dormant = ctx.radar.filter((r) => r.kind === 'dormant')
  const secondDeg = ctx.radar.filter((r) => r.kind === 'second-degree')

  const lines: string[] = [
    `You have ${mine.length} contact${mine.length === 1 ? '' : 's'} of your own, plus ${pooled.length} pooled contact${
      pooled.length === 1 ? '' : 's'
    } reachable through your pools.`,
  ]

  if (dormant.length > 0) {
    lines.push('', 'Dormant ties worth reviving:')
    for (const item of dormant) lines.push(`- ${item.contact.fullName}: ${item.reason}`)
  }

  if (secondDeg.length > 0) {
    lines.push('', '2nd-degree candidates matching your goal:')
    for (const item of secondDeg) {
      const via = item.via && item.via.length > 0 ? ` (via ${item.via.map((v) => v.fullName).join(', ')})` : ''
      lines.push(`- ${item.contact.fullName}${via}: ${item.reason}`)
    }
  }

  if (dormant.length === 0 && secondDeg.length === 0) {
    lines.push('', 'No radar items this week — set a networking goal or import a pool to surface some.')
  }

  return lines.join('\n')
}

export const weeklyDigest: AgentTask<WeeklyDigestContext> = (ctx) => ({
  llmPrompt: {
    system: SYSTEM_PROMPT,
    user: [
      'Write a short weekly networking digest.',
      `They have ${ctx.contacts.filter((c) => c.owner === 'me').length} of their own contacts and ${
        ctx.contacts.filter((c) => c.owner !== 'me').length
      } pooled contacts.`,
      ctx.radar.length > 0
        ? `Coffee Chat Radar this week: ${ctx.radar.map((r) => `${r.contact.fullName} (${r.reason})`).join('; ')}.`
        : 'No radar items yet.',
      'Summarize what to do this week in 3-5 short sentences.',
    ].join(' '),
  },
  heuristicFallback: () => weeklyDigestHeuristic(ctx),
})

// ---------------------------------------------------------------------------
// profileDiagnosis
// ---------------------------------------------------------------------------

const VAGUE_GOALS = new Set(['network', 'networking', 'connect', 'meet people', 'meet more people'])

function profileDiagnosisHeuristic(ctx: ProfileDiagnosisContext): string {
  const p = ctx.profile
  const issues: string[] = []

  if (!p.headline || p.headline.trim().length < 10) {
    issues.push('Your headline is missing or too short — add a one-line "what I do" so intros write themselves.')
  }
  if (!p.about || p.about.trim().length < 20) {
    issues.push('Your about section is empty or thin — a few sentences of context helps every draft sound like you.')
  }

  const goal = p.goal.trim()
  if (!goal) {
    issues.push('Add a networking goal — it powers every recommendation Nutcracker makes.')
  } else if (goal.split(/\s+/).length <= 2 || VAGUE_GOALS.has(goal.toLowerCase())) {
    issues.push(`Your goal ("${p.goal}") is too vague to act on — try something specific, like "raise a seed round for an AI dev-tools startup."`)
  }

  if (!p.city) {
    issues.push('Add your city so event and venue context can be tailored to you.')
  }
  if (!p.links || p.links.length === 0) {
    issues.push('Add at least one link (LinkedIn, site, X) so drafts can reference it.')
  }

  if (issues.length === 0) {
    return `Your profile is working well — specific and ready to power good recommendations. Goal on file: "${p.goal}".`
  }

  return issues.join('\n\n')
}

export const profileDiagnosis: AgentTask<ProfileDiagnosisContext> = (ctx) => ({
  llmPrompt: {
    system: SYSTEM_PROMPT,
    user: [
      'Diagnose this networking profile and suggest concrete improvements.',
      `Name: ${ctx.profile.name || '(none)'}.`,
      `Headline: ${ctx.profile.headline || '(none)'}.`,
      `About: ${ctx.profile.about || '(none)'}.`,
      `Goal: ${ctx.profile.goal || '(none)'}.`,
      `City: ${ctx.profile.city || '(none)'}.`,
      `Links: ${ctx.profile.links.length > 0 ? ctx.profile.links.join(', ') : '(none)'}.`,
    ].join(' '),
  },
  heuristicFallback: () => profileDiagnosisHeuristic(ctx),
})

// ---------------------------------------------------------------------------
// coffeeChatPlan
// ---------------------------------------------------------------------------

function coffeeChatPlanHeuristic(ctx: CoffeeChatPlanContext): string {
  const item = ctx.radarItem
  const c = item.contact
  const first = c.firstName || firstName(c.fullName)
  const roleCompany = [c.position, c.company].filter(Boolean).join(' at ')

  const lines: string[] = [`Why ${c.fullName}: ${item.reason}`]
  lines.push(
    '',
    `Icebreaker: "Hey ${first}, it's been a while${roleCompany ? ` — congrats on everything at ${c.company}` : ''}! Would love to catch up."`,
  )
  lines.push(
    '',
    `Coffee invite draft: "Would you be up for a quick coffee chat in the next couple weeks? I'd love to hear what you're working on."`,
  )

  const via = item.via ?? []
  if (via.length > 0) {
    const mutual = via[0]
    const mutualFirst = mutual.firstName || firstName(mutual.fullName)
    lines.push(
      '',
      `Intro request draft (to ${mutual.fullName}): "Hey ${mutualFirst}, would you be open to introducing me to ${c.fullName}? ${item.reason}"`,
    )
  }

  return lines.join('\n')
}

export const coffeeChatPlan: AgentTask<CoffeeChatPlanContext> = (ctx) => ({
  llmPrompt: {
    system: SYSTEM_PROMPT,
    user: [
      `Draft a coffee-chat outreach plan for reconnecting with ${ctx.radarItem.contact.fullName}.`,
      `Why reach out: ${ctx.radarItem.reason}.`,
      ctx.radarItem.via && ctx.radarItem.via.length > 0
        ? `I'd be reaching them via ${ctx.radarItem.via.map((v) => v.fullName).join(', ')}.`
        : '',
      'Include: why-them, an icebreaker, a coffee invite draft message, and (if a via mutual is given) an intro-request draft addressed to that mutual.',
    ]
      .filter(Boolean)
      .join(' '),
  },
  heuristicFallback: () => coffeeChatPlanHeuristic(ctx),
})

// ---------------------------------------------------------------------------
// eventGamePlan
// ---------------------------------------------------------------------------

const DEGREE_RANK: Record<Bridge['degree'], number> = { '2nd': 0, warm: 1, '1st': 2 }
const DEGREE_LABEL: Record<Bridge['degree'], string> = { '2nd': '2nd-degree', warm: 'warm path', '1st': 'already known' }
const FUNDRAISING_GOAL_RE = /(raise|fundrais|seed round|series [a-z]|investor)/i

function eventGamePlanHeuristic(ctx: EventGamePlanContext): string {
  const lines: string[] = [`Game plan for ${ctx.event.name}${ctx.event.venue ? ` at ${ctx.event.venue}` : ''}:`]

  if (ctx.bridges.length > 0) {
    const ranked = [...ctx.bridges].sort((a, b) => DEGREE_RANK[a.degree] - DEGREE_RANK[b.degree])
    lines.push('', 'Who to meet, ranked:')
    for (const b of ranked) lines.push(`- ${b.name} (${DEGREE_LABEL[b.degree]}): ${b.reason}`)
  } else if (ctx.event.featuredGuests.length > 0) {
    lines.push('', 'No bridges yet — featured guests worth introducing yourself to:')
    for (const g of ctx.event.featuredGuests) lines.push(`- ${g.name}`)
  } else {
    lines.push('', 'Paste the guest list to surface bridges and a ranked who-to-meet list.')
  }

  const investorTicket = ctx.event.ticketTypes.find((t) => /investor/i.test(t.name))
  if (investorTicket && FUNDRAISING_GOAL_RE.test(ctx.goal)) {
    lines.push(
      '',
      `This room has ${investorTicket.numGuests} Investor tickets — given your fundraising goal, prioritize conversations with investor-ticket holders.`,
    )
  }

  lines.push(
    '',
    `30-second pitch: lead with your goal${ctx.goal ? ` — "${ctx.goal}"` : ''} — and ask one specific question instead of a generic "what do you do".`,
  )

  return lines.join('\n')
}

export const eventGamePlan: AgentTask<EventGamePlanContext> = (ctx) => ({
  llmPrompt: {
    system: SYSTEM_PROMPT,
    user: [
      `Build a game plan for tonight's event: ${ctx.event.name}${ctx.event.venue ? ` at ${ctx.event.venue}` : ''}.`,
      ctx.goal ? `My goal: ${ctx.goal}.` : '',
      `Known bridges in the room: ${
        ctx.bridges.length > 0 ? ctx.bridges.map((b) => `${b.name} (${b.degree}, ${b.reason})`).join('; ') : 'none yet'
      }.`,
      `Ticket mix: ${ctx.event.ticketTypes.map((t) => `${t.numGuests} ${t.name}`).join(', ')}.`,
      'Include a ranked who-to-meet list, 2-3 opener lines, and a note on framing a 30-second pitch for this room.',
    ]
      .filter(Boolean)
      .join(' '),
  },
  heuristicFallback: () => eventGamePlanHeuristic(ctx),
})

// ---------------------------------------------------------------------------
// followUpDraft
// ---------------------------------------------------------------------------

function followUpDraftHeuristic(ctx: FollowUpDraftContext): string {
  const met = ctx.metEntry
  const first = firstName(met.guestName)
  const note = met.note.trim()

  if (!ctx.event) {
    const lines: string[] = [`Subject: Catching up, ${first}?`, '', `Hi ${first},`, '']
    lines.push(
      note
        ? `It's been a while since we last connected — I still think about ${note}. Would love to catch up properly.`
        : "It's been a while since we last connected and I'd love to catch up properly.",
    )
    lines.push('', "Let me know if you're up for grabbing coffee sometime!")
    return lines.join('\n')
  }

  const lines: string[] = [`Subject: Great meeting you, ${first}!`, '', `Hi ${first},`, '']

  if (note) {
    lines.push(`Great meeting you at ${ctx.event.name} — loved hearing about ${note}. Would love to stay in touch.`)
  } else {
    lines.push(`Great meeting you at ${ctx.event.name}! Would love to stay in touch.`)
  }

  lines.push('', "Let me know if you're up for grabbing coffee sometime!")
  return lines.join('\n')
}

export const followUpDraft: AgentTask<FollowUpDraftContext> = (ctx) => ({
  llmPrompt: {
    system: SYSTEM_PROMPT,
    user: [
      ctx.event
        ? `Draft a short follow-up message to ${ctx.metEntry.guestName} after meeting them at ${ctx.event.name}.`
        : `Draft a short reconnect message to ${ctx.metEntry.guestName}, a contact I haven't spoken to in a while. Do not claim we met at an event.`,
      ctx.metEntry.note ? `What we talked about: ${ctx.metEntry.note}.` : '',
      'Keep it under 80 words, warm, and specific to the conversation.',
    ]
      .filter(Boolean)
      .join(' '),
  },
  heuristicFallback: () => followUpDraftHeuristic(ctx),
})

// ---------------------------------------------------------------------------
// runTask — dispatches by task name (see tasks.test.ts)
// ---------------------------------------------------------------------------

const TASKS = {
  weeklyDigest,
  profileDiagnosis,
  coffeeChatPlan,
  eventGamePlan,
  followUpDraft,
} as const

export type TaskName = keyof typeof TASKS

type ContextFor<K extends TaskName> = (typeof TASKS)[K] extends AgentTask<infer TContext> ? TContext : never

/**
 * Runs a named agent task: tries the configured LLM provider, falls back to
 * the task's deterministic heuristic on any failure or when no key is
 * configured (zero-cost directive — every agent feature must degrade to
 * real, useful output with no key).
 */
export async function runTask<K extends TaskName>(
  settings: AgentSettings | null | undefined,
  taskName: K,
  context: ContextFor<K>,
): Promise<TaskResult> {
  const task = TASKS[taskName] as AgentTask<ContextFor<K>>
  const { llmPrompt, heuristicFallback } = task(context)

  if (!settings || settings.provider === 'none' || !settings.apiKey) {
    return { text: heuristicFallback(), usedLLM: false }
  }

  try {
    const text = await callLLM(settings, llmPrompt.system, llmPrompt.user)
    return { text, usedLLM: true }
  } catch {
    return { text: heuristicFallback(), usedLLM: false }
  }
}
