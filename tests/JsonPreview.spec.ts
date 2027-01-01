import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import JsonPreview from '../src/components/JsonPreview.vue'

function render(props: Record<string, unknown>) {
  return mount(JsonPreview, { props })
}

describe('JsonPreview', () => {
  it('renders objects with indentation', () => {
    const wrapper = render({ value: { name: 'Ada', tags: ['vue', 'ts'] } })
    const json = wrapper.find('.ep-field-view__json')
    expect(json.exists()).toBe(true)
    expect(json.text()).toContain('"name": "Ada"')
    expect(json.text()).toContain('\n')
    expect(wrapper.find('code').exists()).toBe(true)
  })

  it('supports compact output and a maximum height', () => {
    const wrapper = render({ value: { a: 1 }, space: 0, maxHeight: 120 })
    expect(wrapper.find('.ep-field-view__json').text()).toBe('{"a":1}')
    expect(wrapper.find('.ep-field-view__json').attributes('style')).toContain('max-height: 120px')
  })

  it('serializes dates, maps, sets and bigints', () => {
    const wrapper = render({
      value: {
        date: new Date(Date.UTC(2024, 4, 20)),
        map: new Map([['a', 1]]),
        set: new Set([1, 2]),
        big: BigInt(10)
      },
      space: 0
    })
    const text = wrapper.find('.ep-field-view__json').text()
    expect(text).toContain('"2024-05-20T00:00:00.000Z"')
    expect(text).toContain('"map":{"a":1}')
    expect(text).toContain('"set":[1,2]')
    expect(text).toContain('"big":"10"')
  })

  it('replaces circular references', () => {
    const value: Record<string, unknown> = { name: 'Ada' }
    value.self = value
    const wrapper = render({ value, space: 0 })
    expect(wrapper.find('.ep-field-view__json').text()).toBe('{"name":"Ada","self":"[Circular]"}')
  })

  it('replaces circular references in arrays, maps and sets', () => {
    const array: unknown[] = []
    array.push(array)
    const map = new Map<string, unknown>()
    map.set('self', map)
    const set = new Set<unknown>()
    set.add(set)

    expect(render({ value: array, space: 0 }).find('.ep-field-view__json').text()).toBe('["[Circular]"]')
    expect(render({ value: map, space: 0 }).find('.ep-field-view__json').text()).toBe('{"self":"[Circular]"}')
    expect(render({ value: set, space: 0 }).find('.ep-field-view__json').text()).toBe('["[Circular]"]')
  })

  it('replaces nested cycles inside containers without crashing', () => {
    const root: Record<string, unknown> = { id: 1 }
    const items: unknown[] = [root]
    root.items = items
    expect(render({ value: root, space: 0 }).find('.ep-field-view__json').text()).toBe(
      '{"id":1,"items":["[Circular]"]}'
    )

    const map = new Map<string, unknown>()
    const holder = { map }
    map.set('holder', holder)
    expect(render({ value: holder, space: 0 }).find('.ep-field-view__json').text()).toBe(
      '{"map":{"holder":"[Circular]"}}'
    )

    const set = new Set<unknown>()
    set.add({ set })
    expect(render({ value: set, space: 0 }).find('.ep-field-view__json').text()).toBe('[{"set":"[Circular]"}]')
  })

  it('keeps shared non-circular references expanded', () => {
    const shared = { a: 1 }
    const sharedArray = [2]
    const value = { x: shared, y: shared, list: [sharedArray, sharedArray] }
    expect(render({ value, space: 0 }).find('.ep-field-view__json').text()).toBe(
      '{"x":{"a":1},"y":{"a":1},"list":[[2],[2]]}'
    )
  })

  it('stringifies map keys with String(key)', () => {
    const value = new Map<unknown, unknown>([
      [1, 'number'],
      [true, 'boolean'],
      [{ id: 1 }, 'object']
    ])
    expect(render({ value, space: 0 }).find('.ep-field-view__json').text()).toBe(
      '{"1":"number","true":"boolean","[object Object]":"object"}'
    )
  })

  it('serializes nested invalid dates, functions and symbols as strings', () => {
    const wrapper = render({
      value: { date: new Date('invalid'), fn: function demo() {}, sym: Symbol('x') },
      space: 0
    })
    const text = wrapper.find('.ep-field-view__json').text()
    expect(text).toContain('"date":"Invalid Date"')
    expect(text).toContain('"fn":"function demo() {}"')
    expect(text).toContain('"sym":"Symbol(x)"')
  })

  it('shows emptyText for empty values', () => {
    expect(render({ value: null }).find('.ep-field-view__json-empty').text()).toBe('-')
    expect(render({ value: [], emptyText: '暂无数据' }).find('.ep-field-view__json-empty').text()).toBe('暂无数据')
  })

  it('renders an empty object instead of emptyText', () => {
    expect(render({ value: {}, space: 0 }).find('.ep-field-view__json').text()).toBe('{}')
  })
})

// 中文：补充 JsonPreview 的样式边界与顶层特殊值序列化回归。
// English: Cover JsonPreview style boundaries and top-level special value serialization.
describe('JsonPreview boundaries', () => {
  it('accepts string and zero maxHeight values and renders an element for each', () => {
    const stringHeight = render({ value: { a: 1 }, maxHeight: '12rem' })
    const pre = stringHeight.find('.ep-field-view__json')
    expect(pre.exists()).toBe(true)
    expect(pre.attributes('style')).toContain('max-height: 12rem')

    const zeroHeight = render({ value: { a: 1 }, maxHeight: 0 })
    expect(zeroHeight.find('.ep-field-view__json').attributes('style')).toContain('max-height: 0px')

    const noHeight = render({ value: { a: 1 } })
    expect(noHeight.find('.ep-field-view__json').exists()).toBe(true)
    expect(noHeight.find('.ep-field-view__json').attributes('style')).toBeUndefined()
  })

  it('supports a string indentation unit and top-level special values', () => {
    // 中文：字符串 space 作为缩进单元；顶层 BigInt/函数/Symbol/日期都应落在 code 元素内。
    // English: A string space is used as the indentation unit; top-level BigInt, function, symbol and Date render inside code.
    const indented = render({ value: { a: 1 }, space: '\t' })
    expect(indented.find('code').exists()).toBe(true)
    expect(indented.find('.ep-field-view__json').text()).toContain('\t"a": 1')

    const big = render({ value: 42n, space: 0 })
    expect(big.find('code').text()).toBe('"42"')
    const fn = render({ value: function demo() {}, space: 0 })
    expect(fn.find('code').text()).toBe('"function demo() {}"')
    const sym = render({ value: Symbol('top'), space: 0 })
    expect(sym.find('code').text()).toBe('"Symbol(top)"')
    const date = render({ value: new Date(Date.UTC(2024, 0, 1)), space: 0 })
    expect(date.find('code').text()).toBe('"2024-01-01T00:00:00.000Z"')
  })

  it('serializes cycles that cross array, map and object containers', () => {
    // 中文：跨容器环（数组 -> 对象 -> Map -> 数组）应输出占位文本且保留外部字段。
    // English: A cross-container cycle (array -> object -> Map -> array) renders placeholders and keeps outer fields.
    const items: unknown[] = []
    const holder = { items }
    const map = new Map<string, unknown>([['holder', holder]])
    items.push(map)
    const wrapper = render({ value: { root: map }, space: 0 })
    expect(wrapper.find('.ep-field-view__json').text()).toBe('{"root":{"holder":{"items":["[Circular]"]}}}')
  })

  it('treats undefined and an empty Map as empty values', () => {
    expect(render({ value: undefined }).find('.ep-field-view__json-empty').exists()).toBe(true)
    expect(render({ value: new Map() }).find('.ep-field-view__json-empty').text()).toBe('-')
    expect(render({ value: new Set() }).find('.ep-field-view__json-empty').text()).toBe('-')
  })
})
