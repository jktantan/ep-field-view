import { describe, expect, it, vi } from 'vitest'
import { dateFormatter, dictFormatter, moneyFormatter, percentFormatter } from '../src/presets'
import type { DictSource } from '../src/presets'
import type { FieldViewFormatterContext } from '../src/types'

function context(overrides: Partial<FieldViewFormatterContext> = {}): FieldViewFormatterContext {
  return {
    value: undefined,
    options: [],
    separator: ';',
    ...overrides
  }
}

describe('moneyFormatter', () => {
  it('formats numbers with grouping, precision and the default symbol', () => {
    const format = moneyFormatter()
    expect(format(1234.5, context())).toBe('¥1,234.50')
    expect(format('¥1,234.5', context())).toBe('¥1,234.50')
    expect(format(0, context())).toBe('¥0.00')
  })

  it('supports currency codes, symbol position and trimmed zeros', () => {
    expect(moneyFormatter({ locale: 'en-US', currency: 'USD' })(1234.5, context())).toBe('$1,234.50')
    expect(moneyFormatter({ symbol: '元', symbolPosition: 'suffix' })(12, context())).toBe('12.00元')
    expect(moneyFormatter({ precision: 2, trimTrailingZeros: true })(12, context())).toBe('¥12')
  })

  it('joins arrays and falls back for empty or invalid values', () => {
    const format = moneyFormatter()
    expect(format([1, 2], context({ separator: '、' }))).toBe('¥1.00、¥2.00')
    expect(format(null, context())).toBeNull()
    expect(format('', context())).toBeNull()
    expect(format('not-a-number', context())).toBe('not-a-number')
  })
})

describe('percentFormatter', () => {
  it('turns ratios into percentages', () => {
    const format = percentFormatter()
    expect(format(0.125, context())).toBe('12.5%')
    expect(format(0.5, context())).toBe('50%')
    expect(format(1, context())).toBe('100%')
  })

  it('supports a custom multiplier and precision', () => {
    expect(percentFormatter({ multiplier: 1 })(25, context())).toBe('25%')
    expect(percentFormatter({ multiplier: 1, precision: 1, trimTrailingZeros: false })(25, context())).toBe('25.0%')
    expect(percentFormatter({ useGrouping: false })(1234.5, context())).toBe('123450%')
  })

  it('joins arrays and falls back for empty or invalid values', () => {
    const format = percentFormatter()
    expect(format([0.1, 0.25], context({ separator: '/' }))).toBe('10%/25%')
    expect(format(undefined, context())).toBeNull()
    expect(format('n/a', context())).toBe('n/a')
  })
})

describe('dateFormatter', () => {
  it('formats dates, timestamps and parseable strings', () => {
    const format = dateFormatter('YYYY-MM-DD')
    expect(format(new Date(2024, 4, 20), context())).toBe('2024-05-20')
    expect(format(new Date(2024, 4, 20).getTime(), context())).toBe('2024-05-20')
    expect(format('2024/05/20', context())).toBe('2024-05-20')
  })

  it('keeps invalid strings and joins arrays', () => {
    const format = dateFormatter('YYYY-MM-DD')
    expect(format('not-a-date', context())).toBe('not-a-date')
    expect(format([new Date(2024, 0, 1), new Date(2024, 0, 2)], context({ separator: '~' }))).toBe(
      '2024-01-01~2024-01-02'
    )
    expect(format(null, context())).toBeNull()
  })
})

describe('dictFormatter', () => {
  const dictionary = { active: '启用', disabled: '停用' }

  it('maps values from objects, maps and option arrays', () => {
    expect(dictFormatter(dictionary)('active', context())).toBe('启用')
    expect(dictFormatter(new Map([['active', '启用']]))('active', context())).toBe('启用')
    expect(
      dictFormatter(
        [
          { key: 'active', name: '启用' },
          { key: 'disabled', name: '停用' }
        ],
        { valueKey: 'key', labelKey: 'name' }
      )('disabled', context())
    ).toBe('停用')
  })

  it('supports fallbacks and multiple values', () => {
    expect(dictFormatter(dictionary)('unknown', context())).toBe('unknown')
    expect(dictFormatter(dictionary, { fallback: 'empty' })('unknown', context())).toBeNull()
    expect(dictFormatter(dictionary, { fallback: '未知' })('unknown', context())).toBe('未知')
    expect(dictFormatter(dictionary, { fallback: (value) => `#${String(value)}` })('unknown', context())).toBe(
      '#unknown'
    )
    expect(dictFormatter(dictionary)(['active', 'disabled'], context({ separator: '、' }))).toBe('启用、停用')
    expect(dictFormatter(dictionary)([], context())).toBeNull()
  })

  it('matches numeric and string values like option resolution', () => {
    const format = dictFormatter({ 1: '一级', 2: '二级' })
    expect(format('1', context())).toBe('一级')
    expect(format(2, context())).toBe('二级')
  })
})

describe('dictFormatter boundary semantics', () => {
  it('keeps the first inserted entry when normalized keys collide', () => {
    const numericFirst = dictFormatter(
      new Map<unknown, unknown>([
        [1, '数字一'],
        ['1', '字符串一']
      ])
    )
    expect(numericFirst(1, context())).toBe('数字一')
    expect(numericFirst('1', context())).toBe('数字一')

    const stringFirst = dictFormatter(
      new Map<unknown, unknown>([
        ['1', '字符串一'],
        [1, '数字一']
      ])
    )
    expect(stringFirst(1, context())).toBe('字符串一')
    expect(stringFirst('1', context())).toBe('字符串一')

    const shared = { id: 1 }
    const objectFirst = dictFormatter([
      { value: shared, label: '对象一' },
      { value: shared, label: '对象二' }
    ])
    expect(objectFirst(shared, context())).toBe('对象一')
  })

  it('matches values with isSameValue semantics across primitive boundaries', () => {
    const cases: { name: string; source: DictSource; input: unknown; expected: string | null }[] = [
      { name: '-0 entry matches 0', source: new Map<unknown, unknown>([[-0, '负零']]), input: 0, expected: '负零' },
      { name: '0 entry matches -0', source: new Map<unknown, unknown>([[0, '正零']]), input: -0, expected: '正零' },
      {
        name: 'bigint matches number',
        source: new Map<unknown, unknown>([[1n, '大整数']]),
        input: 1,
        expected: '大整数'
      },
      {
        name: 'bigint matches string',
        source: new Map<unknown, unknown>([[1n, '大整数']]),
        input: '1',
        expected: '大整数'
      },
      {
        name: 'NaN matches NaN string',
        source: new Map<unknown, unknown>([[NaN, '非数字']]),
        input: 'NaN',
        expected: '非数字'
      },
      {
        name: 'boolean matches string',
        source: new Map<unknown, unknown>([[true, '布尔']]),
        input: 'true',
        expected: '布尔'
      },
      {
        name: 'symbol matches its string representation',
        source: new Map<unknown, unknown>([[Symbol('s'), '符号']]),
        input: 'Symbol(s)',
        expected: '符号'
      },
      {
        name: 'symbol matches equal-description symbol',
        source: new Map<unknown, unknown>([[Symbol('s'), '符号']]),
        input: Symbol('s'),
        expected: '符号'
      },
      {
        name: 'null entry never matches string',
        source: new Map<unknown, unknown>([[null, '空值']]),
        input: 'null',
        expected: null
      },
      {
        name: 'undefined entry never matches string',
        source: new Map<unknown, unknown>([[undefined, '未定义']]),
        input: 'undefined',
        expected: null
      }
    ]
    for (const item of cases) {
      const format = dictFormatter(item.source, { fallback: 'empty' })
      expect(format(item.input, context()), item.name).toBe(item.expected)
    }
  })

  it('matches objects only by reference and keeps empty-value rules', () => {
    const key = { id: 1 }
    const dateKey = new Date(2024, 0, 1)
    const format = dictFormatter(
      new Map<unknown, unknown>([
        [key, '对象'],
        [dateKey, '日期'],
        [null, '空值'],
        [undefined, '未定义']
      ]),
      { fallback: '未命中' }
    )
    expect(format(key, context())).toBe('对象')
    expect(format({ id: 1 }, context())).toBe('未命中')
    expect(format(dateKey, context())).toBe('日期')
    expect(format(new Date(2024, 0, 1), context())).toBe('未命中')
    // 中文：空值不参与字典查找，与原实现一致返回 null。
    // English: Empty values skip dictionary lookup and return null, matching the original.
    expect(format(null, context())).toBeNull()
    expect(format(undefined, context())).toBeNull()
    expect(format('', context())).toBeNull()
    expect(format(NaN, context())).toBeNull()
    expect(format(new Date(NaN), context())).toBeNull()
    expect(format('null', context())).toBe('未命中')
    expect(format('undefined', context())).toBe('未命中')
  })

  it('matches functions by string representation like isSameValue', () => {
    const fn = () => 1
    const format = dictFormatter(new Map<unknown, unknown>([[fn, '函数']]), { fallback: 'empty' })
    expect(format(fn, context())).toBe('函数')
    expect(format(String(fn), context())).toBe('函数')
  })

  it('resolves multi-select arrays in order and drops empty entries', () => {
    const format = dictFormatter(
      new Map<unknown, unknown>([
        [1, '一'],
        [2, '二']
      ])
    )
    expect(format(['2', 1, 'unknown', null, undefined, 2], context({ separator: '|' }))).toBe('二|一|unknown|二')
    expect(format([null, undefined, '', NaN], context())).toBeNull()
    expect(format([], context())).toBeNull()
    expect(format([null, undefined], context({ separator: '|' }))).toBeNull()
  })

  it('preserves fallback and empty-value results', () => {
    const dictionary = { active: '启用' }
    expect(dictFormatter(dictionary, { fallback: () => null })('missing', context())).toBeNull()
    expect(dictFormatter(dictionary, { fallback: () => undefined })('missing', context())).toBeNull()
    expect(dictFormatter(dictionary, { fallback: () => '' })('missing', context())).toBe('')
    expect(dictFormatter(dictionary, { fallback: 'empty' })('', context())).toBeNull()
    expect(dictFormatter(dictionary, { fallback: 'empty' })(['missing'], context())).toBeNull()
  })

  it('resolves large dictionaries through an index instead of Array.prototype.find', () => {
    const source = new Map<string, string>()
    for (let index = 0; index < 10000; index += 1) source.set(`k${index}`, `标签${index}`)
    const format = dictFormatter(source)
    const findSpy = vi.spyOn(Array.prototype, 'find')
    try {
      const text = format(['k0', 'k9999', 'missing'], context({ separator: '|' }))
      expect(text).toBe('标签0|标签9999|missing')
      expect(findSpy).not.toHaveBeenCalled()
    } finally {
      findSpy.mockRestore()
    }
  })
})

// 中文：补充预设格式化器的未覆盖边界：非法 locale 回退、BigInt 与布尔/对象回退、日期分隔符与无效日期、字典非对象条目跳过。
// English: Cover uncovered preset boundaries: invalid locale fallback, BigInt and boolean/object fallback, date separators and invalid dates, and dictionary entries skipping non-objects.
describe('preset formatter boundaries', () => {
  it('falls back to the default locale for an invalid locale option', () => {
    // 中文：无效 locale 会触发 Intl 异常，createNumberFormat 应退回默认区域而不是中断渲染。
    // English: An invalid locale makes Intl throw; createNumberFormat should fall back to the default locale.
    expect(moneyFormatter({ locale: 'not a locale!' })(12, context())).toBe('¥12.00')
    expect(percentFormatter({ locale: 'not a locale!' })(0.5, context())).toBe('50%')
  })

  it('formats BigInt and falls back to text for booleans and objects', () => {
    // 中文：BigInt 走 Number(value) 转数值；布尔与对象无法转成数值时保留可读文本。
    // English: BigInt is converted via Number(value); booleans and objects fall back to readable text.
    expect(moneyFormatter()(12n, context())).toBe('¥12.00')
    expect(moneyFormatter()(true, context())).toBe('true')
    expect(moneyFormatter()({ label: '自定义' }, context())).toBe('自定义')
    expect(percentFormatter()(1n, context())).toBe('100%')
    expect(percentFormatter()(false, context())).toBe('false')
    expect(moneyFormatter()([true, null, 2], context({ separator: '|' }))).toBe('true|¥2.00')
    expect(percentFormatter()([false, undefined, 0.5], context({ separator: '|' }))).toBe('false|50%')
  })

  it('prefers the per-formatter date separator and filters empty date entries', () => {
    // 中文：formatter 选项中的 separator 优先于上下文分隔符，空值与非日期对象仍按原文本保留。
    // English: A formatter-level separator overrides the context separator; empty values and non-date objects keep their text.
    const format = dateFormatter('YYYY-MM-DD', { separator: ' - ' })
    expect(format([new Date(2024, 0, 1), null, '', new Date(2024, 0, 2)], context({ separator: '~' }))).toBe(
      '2024-01-01 - 2024-01-02'
    )
    // 中文：无效 Date 被 isEmptyValue 视作空值过滤，而不是输出 'Invalid Date'。
    // English: An invalid Date is treated as empty and filtered out instead of rendering 'Invalid Date'.
    expect(format(new Date(Number.NaN), context())).toBeNull()
    expect(format([new Date(Number.NaN), null, undefined], context())).toBeNull()
    expect(format(null, context())).toBeNull()
    expect(format([], context())).toBeNull()
  })

  it('skips falsy, non-object and nullish-label dictionary entries', () => {
    // 中文：数组字典中的 falsy/非对象条目被忽略，标签缺省时回退到值；对象字典跳过 null/undefined 标签。
    // English: Falsy and non-object array entries are ignored, missing labels fall back to value, and object dictionaries skip nullish labels.
    const fromArray = dictFormatter([
      null,
      0,
      '',
      'text',
      { value: 'a', label: 'A' },
      { value: 'b' },
      { value: 'c', label: undefined }
    ] as never)
    expect(fromArray('a', context())).toBe('A')
    expect(fromArray('b', context())).toBe('b')
    expect(fromArray('c', context())).toBe('c')

    const fromObject = dictFormatter({ a: 'A', b: null, c: undefined, d: 0 } as never)
    expect(fromObject('a', context())).toBe('A')
    expect(fromObject('b', context())).toBe('b')
    expect(fromObject('c', context())).toBe('c')
    expect(fromObject('d', context())).toBe('0')
  })

  it('trims or keeps fractional zeros and handles non-finite and empty number inputs', () => {
    // 中文：覆盖金额/百分比格式化器的补零开关、非有限数值回退与全空数组归空。
    // English: Cover zero trimming for money/percent, non-finite fallback text and all-empty arrays.
    expect(moneyFormatter({ locale: 'en-US', currency: 'USD', trimTrailingZeros: true })(12.5, context())).toBe('$12.5')
    expect(percentFormatter({ precision: 1, trimTrailingZeros: false })(0.25, context())).toBe('25.0%')
    expect(moneyFormatter()([null, '', Number.NaN], context())).toBeNull()
    expect(percentFormatter()([null, undefined], context())).toBeNull()
    expect(moneyFormatter()(Number.POSITIVE_INFINITY, context())).toBe('Infinity')
    expect(percentFormatter()(Number.NEGATIVE_INFINITY, context())).toBe('-Infinity')
  })
})
