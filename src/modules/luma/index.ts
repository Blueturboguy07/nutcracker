// Nutcracker Luma integration module — src/modules/luma/index.ts
// Barrel re-export of the module's public contract (see PLAN.md "Module
// contracts"): fetchEvent, parseEventHtmlPaste, parseGuestPaste. Also
// re-exports `extractSlug`/`mapLumaData`, the shared mapping core both
// fetchEvent and parseEventHtmlPaste funnel through.

export { fetchEvent } from './fetchEvent'
export { parseEventHtmlPaste } from './parseEventHtmlPaste'
export { parseGuestPaste } from './parseGuestPaste'
export { extractSlug, mapLumaData } from './mapLumaEvent'
