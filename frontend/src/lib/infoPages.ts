/** Pages that sit outside the five steps. Each has its own address (#help, #privacy, …), so
 *  it can be linked to, and opening one keeps the upload and results underneath it. */
export const INFO_PAGES = {
  help: 'How to read your results',
  privacy: 'Privacy',
  terms: 'Terms of use',
  credits: 'Credits',
} as const

export type InfoPageId = keyof typeof INFO_PAGES

/** The date the Privacy and Terms pages last changed. */
export const POLICY_DATE = '7 December 2026'

export const REPOSITORY = 'https://github.com/vivaanjasapara707/surveydoctor'

/** The page a URL hash names ("#privacy" → privacy), or null for any other hash. */
export function infoPageFromHash(hash: string): InfoPageId | null {
  const id = hash.replace(/^#\/?/, '')
  return Object.hasOwn(INFO_PAGES, id) ? (id as InfoPageId) : null
}
