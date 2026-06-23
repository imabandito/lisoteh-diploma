import { describe, expect, it } from 'vitest'
import { cn } from './utils'

describe('cn', () => {
  it('joins simple class names with a space', () => {
    expect(cn('foo', 'bar')).toBe('foo bar')
  })

  it('drops falsy values', () => {
    expect(cn('foo', false, null, undefined, '', 'bar')).toBe('foo bar')
  })

  it('supports object syntax via clsx', () => {
    expect(cn('foo', { bar: true, baz: false })).toBe('foo bar')
  })

  it('flattens nested arrays', () => {
    expect(cn(['foo', ['bar', { baz: true }]])).toBe('foo bar baz')
  })

  it('merges conflicting tailwind utilities (last wins)', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4')
    expect(cn('text-red-500', 'text-blue-500')).toBe('text-blue-500')
  })

  it('keeps non-conflicting tailwind utilities side by side', () => {
    expect(cn('p-2 text-sm', 'font-bold')).toBe('p-2 text-sm font-bold')
  })
})
