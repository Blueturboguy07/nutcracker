// Nutcracker relationship-graph module — src/modules/graph/index.ts
// Barrel re-export of the module's public contract (see PLAN.md "Module
// contracts"): secondDegree, bridges, coffeeRadar. Also re-exports
// `GuestInput`/`EnrichedGuest` (a widening of `bridges`'s LAW `string[]`
// signature to optionally carry a guest's company — see bridges.ts) for
// callers that want the richer form.

export { secondDegree } from './secondDegree'
export { bridges, type EnrichedGuest, type GuestInput } from './bridges'
export { coffeeRadar } from './coffeeRadar'
