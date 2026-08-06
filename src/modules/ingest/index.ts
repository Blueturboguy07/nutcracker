// Nutcracker CSV ingest module — src/modules/ingest/index.ts
// Barrel re-export of the module's public contract (see PLAN.md "Module
// contracts"): parseLinkedInCsv, parseGoogleCsv, importContacts.

export { parseLinkedInCsv } from './parseLinkedInCsv'
export { parseGoogleCsv } from './parseGoogleCsv'
export { importContacts } from './importContacts'
// Header-sniffing wrapper over the two parsers above, so the import UIs can
// accept either export without asking the user which one they picked.
export { detectCsvSource, parseContactsCsv, type CsvSource, type DetectedParseResult } from './parseAnyCsv'
