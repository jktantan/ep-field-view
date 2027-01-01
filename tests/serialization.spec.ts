import { describe, expect, it } from 'vitest'
import { CIRCULAR_PLACEHOLDER, safeStringify, toSerializable } from '../src/utils/serialization'

describe('toSerializable', () => {
  it('keeps scalar, date, function and symbol semantics', () => {
    expect(toSerializable(null)).toBeNull()
    expect(toSerializable(undefined)).toBeUndefined()
    expect(toSerializable(1n)).toBe('1')
    expect(toSerializable(new Date(Date.UTC(2024, 4, 20)))).toBe('2024-05-20T00:00:00.000Z')
    expect(toSerializable(new Date('invalid'))).toBe('Invalid Date')
    expect(toSerializable(Symbol('x'))).toBe('Symbol(x)')
    expect(toSerializable(function demo() {})).toBe('function demo() {}')
  })

  it('serializes maps with string keys, sets, arrays and objects', () => {
    expect(
      toSerializable(
        new Map<unknown, unknown>([
          [1, 'number'],
          [{ id: 1 }, 'object']
        ])
      )
    ).toEqual({ 1: 'number', '[object Object]': 'object' })
    expect(toSerializable(new Set([1, 2]))).toEqual([1, 2])
    expect(toSerializable({ list: [1, { a: true }] })).toEqual({ list: [1, { a: true }] })
  })

  it('replaces cycles in every container while keeping shared references', () => {
    const object: Record<string, unknown> = { id: 1 }
    object.self = object
    const array: unknown[] = [1]
    array.push(array)
    const map = new Map<string, unknown>()
    map.set('self', map)
    const set = new Set<unknown>()
    set.add(set)

    expect(toSerializable(object)).toEqual({ id: 1, self: '[Circular]' })
    expect(toSerializable(array)).toEqual([1, '[Circular]'])
    expect(toSerializable(map)).toEqual({ self: '[Circular]' })
    expect(toSerializable(set)).toEqual(['[Circular]'])

    const shared = { a: 1 }
    expect(toSerializable({ x: shared, y: shared })).toEqual({ x: { a: 1 }, y: { a: 1 } })
  })

  it('removes ancestors from seen when serialization throws', () => {
    const seen = new WeakSet<object>()
    const broken: Record<string, unknown> = {}
    Object.defineProperty(broken, 'boom', {
      enumerable: true,
      get() {
        throw new Error('boom')
      }
    })
    expect(() => toSerializable(broken, seen)).toThrow('boom')
    expect(seen.has(broken)).toBe(false)
  })
})

describe('safeStringify', () => {
  it('uses JSON.stringify for regular objects', () => {
    expect(safeStringify({ id: 1 })).toBe('{"id":1}')
    expect(safeStringify({ toJSON: () => ({ a: 1 }) })).toBe('{"a":1}')
    expect(typeof safeStringify({ toJSON: () => undefined })).toBe('string')
  })

  it('falls back for bigints and circular references', () => {
    expect(safeStringify({ a: 1n })).toBe('{"a":"1"}')
    const cycle: Record<string, unknown> = { id: 1 }
    cycle.self = cycle
    expect(safeStringify(cycle)).toBe('{"id":1,"self":"[Circular]"}')
    const shared = { a: 1 }
    expect(safeStringify({ x: shared, y: shared })).toBe('{"x":{"a":1},"y":{"a":1}}')
    expect(CIRCULAR_PLACEHOLDER).toBe('[Circular]')
  })
})

// 中文：补充共享序列化工具的原始值直通与顶层不可序列化值回退边界。
// English: Cover primitive pass-through and top-level unserializable fallbacks in the shared serializer.
describe('serialization boundaries', () => {
  it('passes primitive values other than bigint through unchanged', () => {
    expect(toSerializable(42)).toBe(42)
    expect(toSerializable('text')).toBe('text')
    expect(toSerializable(true)).toBe(true)
    expect(toSerializable(Number.NaN)).toBeNaN()
  })

  it('returns a string for values JSON.stringify cannot serialize at the top level', () => {
    expect(safeStringify(undefined)).toBe('undefined')
    expect(safeStringify(42n)).toBe('"42"')
    expect(safeStringify(function demo() {})).toBe('"function demo() {}"')
    expect(safeStringify(Symbol('top'))).toBe('"Symbol(top)"')
  })
})
