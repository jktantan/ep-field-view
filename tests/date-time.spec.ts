import { h } from 'vue'
import type { VNode } from 'vue'
import { describe, expect, it } from 'vitest'
import { formatDatePicker, formatTimePicker } from '../src/formatters/date-time'
import type { FormatContext } from '../src/formatters/types'
import { dateFormatter } from '../src/presets'
import type { FieldViewFormatterContext } from '../src/types'
import dayjs, { formatTimestampInput, formatWithDayjs } from '../src/utils/date'

const emptyConfig = {} as FormatContext['config']

/**
 * 中文：构造日期/时间格式化测试所需的最小上下文。
 *
 * English: Build the minimal context needed by date/time formatter tests.
 */
function formatContext(overrides: Partial<FormatContext> = {}): FormatContext {
  return {
    config: emptyConfig,
    separator: ';',
    rangeSeparator: '~',
    dateFormat: '',
    timeFormat: '',
    optionProps: { label: 'label', value: 'value', children: 'children', disabled: 'disabled' },
    includeAffixes: false,
    rateMode: 'text',
    inputTagMode: 'text',
    imageMode: 'text',
    ...overrides
  }
}

/**
 * 中文：构造预设格式化器测试所需的最小字段上下文。
 *
 * English: Build the minimal field context needed by preset formatter tests.
 */
function presetContext(overrides: Partial<FieldViewFormatterContext> = {}): FieldViewFormatterContext {
  return {
    value: undefined,
    options: [],
    separator: ';',
    ...overrides
  }
}

/**
 * 中文：构造只携带 props 的占位 VNode，供 `getVNodeProp` 读取属性。
 *
 * English: Build a placeholder VNode carrying only props for `getVNodeProp`.
 */
function vnode(props: Record<string, unknown> = {}): VNode {
  return h('div', props)
}

describe('formatDatePicker', () => {
  it('formats date values across formats, value formats and fallbacks', () => {
    const localTimestamp = new Date(2024, 4, 20, 9, 15, 0).getTime()
    const dateCases: {
      name: string
      value: unknown
      vnodeProps?: Record<string, unknown>
      context?: Partial<FormatContext>
      expected: string
    }[] = [
      { name: 'Date with default format', value: new Date(2024, 4, 20), expected: '2024-05-20' },
      { name: 'number timestamp', value: new Date(2024, 4, 20).getTime(), expected: '2024-05-20' },
      { name: 'parseable string', value: '2024/05/20', expected: '2024-05-20' },
      { name: 'invalid string kept', value: 'not-a-date', expected: 'not-a-date' },
      { name: 'empty string kept', value: '', expected: '' },
      { name: 'null stringified', value: null, expected: 'null' },
      { name: 'undefined stringified', value: undefined, expected: 'undefined' },
      { name: 'boolean stringified', value: true, expected: 'true' },
      { name: 'bigint stringified', value: 10n, expected: '10' },
      { name: 'symbol stringified', value: Symbol('s'), expected: 'Symbol(s)' },
      { name: 'invalid Date', value: new Date(NaN), expected: 'Invalid Date' },
      { name: 'NaN number', value: Number.NaN, expected: 'Invalid Date' },
      { name: 'Infinity number', value: Infinity, expected: 'Invalid Date' },
      {
        name: 'context dateFormat wins over vnode format',
        value: new Date(2024, 4, 20),
        vnodeProps: { format: 'YYYY' },
        context: { dateFormat: 'YYYY/MM/DD' },
        expected: '2024/05/20'
      },
      {
        name: 'vnode format fallback',
        value: new Date(2024, 4, 20),
        vnodeProps: { format: 'YYYY-MM' },
        expected: '2024-05'
      },
      {
        name: 'type-specific default format',
        value: new Date(2024, 4, 20, 13, 5, 6),
        vnodeProps: { type: 'datetime' },
        expected: '2024-05-20 13:05:06'
      },
      {
        name: 'unknown type uses default date format',
        value: new Date(2024, 4, 20),
        vnodeProps: { type: 'unknown' },
        expected: '2024-05-20'
      },
      {
        name: 'valueFormat x ms string',
        value: String(localTimestamp),
        vnodeProps: { valueFormat: 'x' },
        expected: '2024-05-20'
      },
      {
        name: 'valueFormat X seconds string',
        value: String(Math.floor(localTimestamp / 1000)),
        vnodeProps: { valueFormat: 'X' },
        expected: '2024-05-20'
      },
      {
        name: 'valueFormat x ignores empty string',
        value: '',
        vnodeProps: { valueFormat: 'x' },
        expected: ''
      },
      {
        name: 'valueFormat x falls back to parsing non-numeric strings',
        value: '2024/05/20',
        vnodeProps: { valueFormat: 'x' },
        expected: '2024-05-20'
      },
      {
        name: 'valueFormat equal to format keeps raw string',
        value: '2024/05/20',
        vnodeProps: { valueFormat: 'YYYY-MM-DD' },
        expected: '2024/05/20'
      },
      {
        name: 'valueFormat x equal to format formats numeric string',
        value: '0',
        vnodeProps: { valueFormat: 'x', format: 'x' },
        expected: '0'
      },
      {
        name: 'valueFormat x equal to format keeps invalid string',
        value: 'abc',
        vnodeProps: { valueFormat: 'x', format: 'x' },
        expected: 'abc'
      },
      {
        name: 'array range uses rangeSeparator',
        value: [new Date(2024, 4, 1), new Date(2024, 4, 20)],
        vnodeProps: { type: 'daterange' },
        expected: '2024-05-01~2024-05-20'
      },
      {
        name: 'array non-range uses separator',
        value: [new Date(2024, 4, 1), new Date(2024, 4, 20)],
        vnodeProps: { type: 'dates' },
        context: { separator: ',' },
        expected: '2024-05-01,2024-05-20'
      },
      {
        name: 'array keeps invalid items',
        value: [new Date(2024, 4, 1), 'bad'],
        vnodeProps: { type: 'daterange' },
        expected: '2024-05-01~bad'
      },
      {
        name: 'kebab-case value-format prop',
        value: String(localTimestamp),
        vnodeProps: { 'value-format': 'x' },
        expected: '2024-05-20'
      }
    ]
    for (const item of dateCases) {
      expect(formatDatePicker(item.value, vnode(item.vnodeProps), formatContext(item.context)), item.name).toBe(
        item.expected
      )
    }
  })
})

describe('formatTimePicker', () => {
  it('formats time values while keeping HH:mm shortcuts and value formats', () => {
    const localTimestamp = new Date(2024, 4, 20, 9, 15, 0).getTime()
    const timeCases: {
      name: string
      value: unknown
      vnodeProps?: Record<string, unknown>
      context?: Partial<FormatContext>
      expected: string
    }[] = [
      { name: 'HH:mm string kept', value: '09:15', expected: '09:15' },
      { name: 'H:mm:ss string kept', value: '9:15:00', expected: '9:15:00' },
      { name: 'out-of-range clock string kept', value: '99:99', expected: '99:99' },
      {
        name: 'HH:mm shortcut runs before valueFormat x',
        value: '09:15',
        vnodeProps: { valueFormat: 'x' },
        expected: '09:15'
      },
      { name: 'Date value', value: new Date(2024, 4, 20, 9, 15, 0), expected: '09:15:00' },
      { name: 'number timestamp', value: localTimestamp, expected: '09:15:00' },
      { name: 'parseable datetime string', value: '2024-05-20 09:15:00', expected: '09:15:00' },
      { name: 'invalid string kept', value: 'abc', expected: 'abc' },
      { name: 'empty string kept', value: '', expected: '' },
      {
        name: 'valueFormat x ms string with custom format',
        value: String(localTimestamp),
        vnodeProps: { valueFormat: 'x', format: 'HH:mm' },
        expected: '09:15'
      },
      {
        name: 'valueFormat X seconds string with custom format',
        value: String(Math.floor(localTimestamp / 1000)),
        vnodeProps: { valueFormat: 'X', format: 'HH:mm' },
        expected: '09:15'
      },
      {
        name: 'valueFormat x falls back to parsing non-numeric strings',
        value: '2024/05/20 09:15:00',
        vnodeProps: { valueFormat: 'x' },
        expected: '09:15:00'
      },
      {
        name: 'empty string with valueFormat x converts epoch',
        value: '',
        vnodeProps: { valueFormat: 'x' },
        expected: dayjs(0).format('HH:mm:ss')
      },
      {
        name: 'valueFormat equal to format still formats raw string',
        value: '2024/05/20',
        vnodeProps: { valueFormat: 'YYYY-MM-DD', format: 'YYYY-MM-DD' },
        expected: '2024-05-20'
      },
      {
        name: 'context timeFormat wins over vnode format',
        value: new Date(2024, 4, 20, 9, 15, 0),
        vnodeProps: { format: 'HH:mm' },
        context: { timeFormat: 'HH:mm:ss' },
        expected: '09:15:00'
      },
      {
        name: 'vnode format fallback',
        value: new Date(2024, 4, 20, 9, 15, 0),
        vnodeProps: { format: 'HH:mm' },
        expected: '09:15'
      },
      { name: 'invalid Date', value: new Date(NaN), expected: 'Invalid Date' },
      { name: 'NaN number', value: Number.NaN, expected: 'Invalid Date' },
      { name: 'null stringified', value: null, expected: 'null' },
      { name: 'boolean stringified', value: true, expected: 'true' },
      {
        name: 'array items joined with rangeSeparator',
        value: ['09:15', new Date(2024, 4, 20, 10, 30, 0)],
        context: { rangeSeparator: '~' },
        expected: '09:15~10:30:00'
      },
      {
        name: 'array ignores separator for rangeSeparator',
        value: ['09:15', '10:30'],
        context: { separator: ',', rangeSeparator: ' - ' },
        expected: '09:15 - 10:30'
      }
    ]
    for (const item of timeCases) {
      expect(formatTimePicker(item.value, vnode(item.vnodeProps), formatContext(item.context)), item.name).toBe(
        item.expected
      )
    }
  })
})

describe('dateFormatter boundaries', () => {
  const format = dateFormatter('YYYY-MM-DD')

  it('keeps invalid strings, formats valid values and returns null for empty input', () => {
    expect(format('not-a-date', presetContext())).toBe('not-a-date')
    expect(format('', presetContext())).toBeNull()
    expect(format(null, presetContext())).toBeNull()
    expect(format(undefined, presetContext())).toBeNull()
    expect(format(Number.NaN, presetContext())).toBeNull()
    expect(format(new Date(NaN), presetContext())).toBeNull()
    expect(format([], presetContext())).toBeNull()
    expect(format(new Date(2024, 4, 20), presetContext())).toBe('2024-05-20')
    expect(format(new Date(2024, 4, 20).getTime(), presetContext())).toBe('2024-05-20')
    expect(format('2024/05/20', presetContext())).toBe('2024-05-20')
  })

  it('filters empty array items and joins with options or context separator', () => {
    const items = [
      null,
      undefined,
      '',
      Number.NaN,
      new Date(NaN),
      new Date(2024, 0, 1),
      'not-a-date',
      new Date(2024, 0, 2)
    ]
    expect(format(items, presetContext({ separator: ' | ' }))).toBe('2024-01-01 | not-a-date | 2024-01-02')
    const custom = dateFormatter('YYYY-MM-DD', { separator: '~' })
    expect(custom([new Date(2024, 0, 1), new Date(2024, 0, 2)], presetContext({ separator: ',' }))).toBe(
      '2024-01-01~2024-01-02'
    )
    expect(format([null, undefined, '', Number.NaN], presetContext())).toBeNull()
    expect(format(['not-a-date', 'nope'], presetContext())).toBe('not-a-date;nope')
  })

  it('falls back to toText for unparseable non-string values', () => {
    expect(format({ label: '对象' }, presetContext())).toBe('对象')
    expect(format({ id: 1 }, presetContext())).toBe('{"id":1}')
  })
})

describe('date/time shared helpers', () => {
  it('formats x/X string timestamps and returns null for other inputs', () => {
    const localTimestamp = new Date(2024, 4, 20, 9, 15, 0).getTime()
    const timestampCases: {
      name: string
      value: string
      valueFormat: string | undefined
      format: string
      expected: string | null
    }[] = [
      {
        name: 'x milliseconds',
        value: String(localTimestamp),
        valueFormat: 'x',
        format: 'YYYY-MM-DD HH:mm',
        expected: '2024-05-20 09:15'
      },
      {
        name: 'X seconds',
        value: String(Math.floor(localTimestamp / 1000)),
        valueFormat: 'X',
        format: 'YYYY-MM-DD HH:mm',
        expected: '2024-05-20 09:15'
      },
      {
        name: 'empty string converts like number zero',
        value: '',
        valueFormat: 'x',
        format: 'HH:mm:ss',
        expected: dayjs(0).format('HH:mm:ss')
      },
      {
        name: 'negative milliseconds',
        value: '-1',
        valueFormat: 'x',
        format: 'x',
        expected: '-1'
      },
      { name: 'non-numeric string', value: 'abc', valueFormat: 'x', format: 'YYYY-MM-DD', expected: null },
      { name: 'infinite string', value: 'Infinity', valueFormat: 'X', format: 'YYYY-MM-DD', expected: null },
      { name: 'blank string with X', value: '   ', valueFormat: 'X', format: 'x', expected: '0' },
      { name: 'ignored non-x format', value: '1716167700000', valueFormat: 'YYYY', format: 'YYYY', expected: null },
      { name: 'ignored empty format', value: '1716167700000', valueFormat: '', format: 'YYYY', expected: null },
      { name: 'ignored missing format', value: '1716167700000', valueFormat: undefined, format: 'YYYY', expected: null }
    ]
    for (const item of timestampCases) {
      expect(formatTimestampInput(item.value, item.valueFormat, item.format), item.name).toBe(item.expected)
    }
  })

  it('formats valid values with dayjs and returns null for invalid ones', () => {
    const localTimestamp = new Date(2024, 4, 20, 9, 15, 0).getTime()
    const valueCases: { name: string; value: string | number | Date; format: string; expected: string | null }[] = [
      { name: 'Date', value: new Date(2024, 4, 20), format: 'YYYY-MM-DD', expected: '2024-05-20' },
      { name: 'timestamp', value: localTimestamp, format: 'YYYY-MM-DD HH:mm', expected: '2024-05-20 09:15' },
      { name: 'parseable string', value: '2024/05/20', format: 'YYYY-MM-DD', expected: '2024-05-20' },
      { name: 'invalid string', value: 'not-a-date', format: 'YYYY-MM-DD', expected: null },
      { name: 'empty string', value: '', format: 'YYYY-MM-DD', expected: null },
      { name: 'invalid Date', value: new Date(NaN), format: 'YYYY-MM-DD', expected: null },
      { name: 'NaN number', value: Number.NaN, format: 'YYYY-MM-DD', expected: null },
      { name: 'Infinity number', value: Infinity, format: 'YYYY-MM-DD', expected: null }
    ]
    for (const item of valueCases) {
      expect(formatWithDayjs(item.value, item.format), item.name).toBe(item.expected)
    }
  })
})
