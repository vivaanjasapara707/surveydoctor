import { describe, expect, it } from 'vitest'
import { infoPageFromHash } from './infoPages'

describe('infoPageFromHash', () => {
  it('reads the page from the address', () => {
    expect(infoPageFromHash('#privacy')).toBe('privacy')
    expect(infoPageFromHash('#/help')).toBe('help')
  })

  it('ignores other hashes', () => {
    expect(infoPageFromHash('')).toBeNull()
    expect(infoPageFromHash('#main')).toBeNull()
    expect(infoPageFromHash('#toString')).toBeNull()
  })
})
