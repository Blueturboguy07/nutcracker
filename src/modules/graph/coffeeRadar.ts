// Nutcracker graph module — coffeeRadar.ts
// "Who to coffee-chat this week": the union of dormant strong 1st-degree
// ties and goal-relevant 2nd-degree candidates. Deterministic, no LLM.
// Pure, no React/Dexie.

import type { Contact, RadarItem } from '../../lib/types'
import { isDormant, strengthScore } from '../../lib/strength'
import { secondDegree } from './secondDegree'

/** How many dormant ties to surface, at most (before unioning with 2nd-degree candidates). */
const RADAR_DORMANT_LIMIT = 5
/** How many 2nd-degree candidates to surface, at most (before unioning with dormant ties). */
const RADAR_SECOND_DEGREE_LIMIT = 5

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'with', 'to', 'of', 'in', 'at', 'on', 'is', 'are',
  'my', 'me', 'i', 'be', 'as', 'into', 'about', 'from', 'this', 'that', 'who', 'want', 'looking', 'someone',
])

/** Lowercased, accent-stripped, deduped, stopword-filtered word tokens (length >= 3). */
function tokenize(text: string): string[] {
  if (!text) return []

  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .match(/[a-z0-9]+/g)

  if (!words) return []

  return Array.from(new Set(words)).filter((word) => word.length >= 3 && !STOPWORDS.has(word))
}

/** Keyword-overlap score between the goal and a candidate's position+company: +1 exact token, +0.5 substring. */
function goalOverlapScore(goalKeywords: string[], contact: Contact): number {
  if (goalKeywords.length === 0) return 0

  const target = `${contact.position} ${contact.company}`.toLowerCase()
  const targetKeywords = new Set(tokenize(target))

  let score = 0
  for (const keyword of goalKeywords) {
    if (targetKeywords.has(keyword)) score += 1
    else if (target.includes(keyword)) score += 0.5
  }
  return score
}

function daysSince(dateStr: string | undefined, now: Date): number | null {
  if (!dateStr) return null
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return null
  return Math.round((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000))
}

function dormantReason(contact: Contact, now: Date): string {
  const gap = daysSince(contact.lastTouch || contact.connectedOn, now)
  const gapText = gap === null ? 'a while' : `${gap} days`
  return `${contact.fullName} is a strong tie you haven't touched in ${gapText} — worth reviving.`
}

function secondDegreeReason(goal: string, contact: Contact, score: number): string {
  const role = contact.position || 'their role'
  const company = contact.company || 'their company'
  if (score <= 0 || !goal.trim()) {
    return `${contact.fullName} (${role} at ${company}) is a 2nd-degree reach worth exploring.`
  }
  return `${contact.fullName}'s ${role} at ${company} lines up with your goal ("${goal}").`
}

/**
 * Ranked "who to coffee-chat this week": the union of the top dormant
 * strong 1st-degree ties (via `lib/strength`'s `isDormant`/`strengthScore`)
 * and the top 2nd-degree candidates (via `secondDegree`), scored by keyword
 * overlap between `goal` and each candidate's position + company. The
 * union is sorted by score, descending. Fully deterministic — no LLM
 * involved, safe to call with no API key configured.
 */
export function coffeeRadar(mine: Contact[], pooled: Contact[], goal: string): RadarItem[] {
  const now = new Date()

  const dormantItems: RadarItem[] = mine
    .filter((contact) => isDormant(contact, now))
    .map((contact) => ({
      kind: 'dormant' as const,
      contact,
      score: strengthScore(contact),
      reason: dormantReason(contact, now),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, RADAR_DORMANT_LIMIT)

  const goalKeywords = tokenize(goal)
  const secondDegreeItems: RadarItem[] = secondDegree(mine, pooled)
    .map((candidate) => {
      const score = goalOverlapScore(goalKeywords, candidate.contact)
      return {
        kind: 'second-degree' as const,
        contact: candidate.contact,
        via: candidate.via,
        score,
        reason: secondDegreeReason(goal, candidate.contact, score),
      }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, RADAR_SECOND_DEGREE_LIMIT)

  return [...dormantItems, ...secondDegreeItems].sort((a, b) => b.score - a.score)
}
