import { describe, expect, it } from 'vitest'
import { niceTicks, percentAlong } from './axis'

describe('niceTicks', () => {
  it('uses round steps', () => {
    expect(niceTicks(0.5, 1)).toEqual([0.5, 0.6, 0.7, 0.8, 0.9, 1])
    expect(niceTicks(-0.6, 0.1, 5)).toEqual([-0.6, -0.4, -0.2, 0])
  })
})

describe('percentAlong', () => {
  it('places values on the axis and clamps outside values', () => {
    expect(percentAlong(0.75, 0.5, 1)).toBe(50)
    expect(percentAlong(2, 0, 1)).toBe(100)
    expect(percentAlong(-1, 0, 1)).toBe(0)
  })
})
