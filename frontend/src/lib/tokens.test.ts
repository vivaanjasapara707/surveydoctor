import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COLORS, HEAT_NEGATIVE, HEAT_POSITIVE, heatColor } from './tokens'

// Tests run from the frontend folder.
const css = readFileSync(resolve(process.cwd(), 'src/styles/global.css'), 'utf8')

describe('chart colours', () => {
  it.each(Object.entries(COLORS))('%s matches the token in global.css', (name, hex) => {
    const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6});`).exec(css)
    expect(match?.[1].toLowerCase()).toBe(hex)
  })
})

describe('heatColor', () => {
  it('leaves small loadings unshaded and shades larger ones more darkly', () => {
    expect(heatColor(0.05)).toBeUndefined()
    expect(heatColor(null)).toBeUndefined()
    expect(heatColor(0.15)).toBe(HEAT_POSITIVE[0])
    expect(heatColor(0.5)).toBe(HEAT_POSITIVE[3])
    expect(heatColor(0.9)).toBe(HEAT_POSITIVE[5])
    expect(heatColor(-0.2)).toBe(HEAT_NEGATIVE[0])
    expect(heatColor(-0.8)).toBe(HEAT_NEGATIVE[2])
  })

  it('matches the shades measured in design.md §11', () => {
    expect(HEAT_POSITIVE).toEqual([
      '#edf2f7',
      '#dbe5ef',
      '#c9d9e7',
      '#b7ccde',
      '#a5bfd6',
      '#93b2ce',
    ])
    expect(HEAT_NEGATIVE).toEqual(['#f8ebe4', '#f0d7c9', '#e9c3ae'])
  })
})
