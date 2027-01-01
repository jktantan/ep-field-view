import { describe, expect, it } from 'vitest'
import { Fragment, h } from 'vue'
import { ElOption, ElRadio, ElRadioGroup, ElSegmented, ElSelect } from 'element-plus'
import { resolveConfig } from '../src/config'
import { DEFAULT_OPTION_PROPS } from '../src/constants'
import { formatFieldValue } from '../src/formatters'
import { extractOptions, findOptionVNode } from '../src/formatters/options'
import type { FormatContext } from '../src/formatters/types'
import type { FieldViewOption } from '../src/types'

describe('option extraction', () => {
  const Option = { name: 'ElOption', render: () => null }
  const OptionGroup = { name: 'ElOptionGroup', render: () => null }
  const Select = { name: 'ElSelect', render: () => null }
  const TreeSelect = { name: 'ElTreeSelect', render: () => null }

  it('walks fragments, option groups and custom containers in order and filters empty options', () => {
    const optionA = h(Option, { label: 'A', value: 'a' })
    const optionB = h(Option, { label: 'B', value: 'b' })
    const optionC = h(Option, { label: 'C', value: 'c' })
    const optionD = h(Option, { label: 'D', value: 'd' })
    const optionText = h(Option, { value: 'text' }, { default: () => '文本选项' })
    const optionEmpty = h(Option)
    const tree = h(
      Select,
      { modelValue: 'a' },
      {
        default: () => [
          h(Fragment, null, [optionA, h(Fragment, null, [optionB])]),
          h(OptionGroup, { label: '分组' }, { default: () => [optionC] }),
          optionEmpty,
          optionText,
          h('div', null, [h(Fragment, null, [optionD])])
        ]
      }
    )

    expect(extractOptions(tree, DEFAULT_OPTION_PROPS)).toEqual([
      { label: 'A', value: 'a' },
      { label: 'B', value: 'b' },
      { label: 'C', value: 'c' },
      { label: '文本选项', value: 'text' },
      { label: 'D', value: 'd' }
    ])
    expect(findOptionVNode(tree, 'a')).toBe(optionA)
    expect(findOptionVNode(tree, 'b')).toBe(optionB)
    expect(findOptionVNode(tree, 'c')).toBe(optionC)
    expect(findOptionVNode(tree, 'text')).toBe(optionText)
    expect(findOptionVNode(tree, 'd')).toBe(optionD)
    expect(findOptionVNode(tree, 'missing')).toBeUndefined()
  })

  it('flattens grouped options with optionProps mapping', () => {
    const tree = h(Select, {
      options: [
        { name: '分组', children: [{ id: 'a', name: '甲' }] },
        { id: 'b', name: '乙', disabled: true },
        'raw',
        null,
        { id: 'c' }
      ]
    })
    const optionProps = { label: 'name', value: 'id', children: 'children', disabled: 'disabled' }

    expect(extractOptions(tree, optionProps)).toEqual([
      { id: 'a', name: '甲', label: '甲', value: 'a' },
      { id: 'b', name: '乙', disabled: true, label: '乙', value: 'b' },
      { label: 'raw', value: 'raw' },
      { id: 'c', label: 'c', value: 'c' }
    ])
  })

  it('flattens tree data while preserving extra fields', () => {
    const tree = h(TreeSelect, {
      props: { label: 'name', value: 'id', children: 'nodes' },
      data: [
        { id: 'p', name: '父', extra: 'keep', nodes: [{ id: 'c', name: '子', disabled: true }] },
        null,
        'raw',
        { id: 'missing-label' }
      ]
    })

    expect(extractOptions(tree, DEFAULT_OPTION_PROPS)).toEqual([
      {
        id: 'p',
        name: '父',
        extra: 'keep',
        nodes: [{ id: 'c', name: '子', disabled: true }],
        label: '父',
        value: 'p'
      },
      { id: 'c', name: '子', disabled: true, label: '子', value: 'c' },
      { label: 'raw', value: 'raw' },
      { id: 'missing-label', label: 'missing-label', value: 'missing-label' }
    ])
  })

  it('matches option vnodes by label when value is absent', () => {
    const labelOnly = h(Option, { label: '上海' })
    const tree = h(Select, null, { default: () => [labelOnly] })
    expect(findOptionVNode(tree, '上海')).toBe(labelOnly)
  })
})

describe('formatter option context', () => {
  const baseContext: FormatContext = {
    config: resolveConfig(),
    separator: ';',
    rangeSeparator: '~',
    dateFormat: '',
    timeFormat: '',
    optionProps: DEFAULT_OPTION_PROPS,
    includeAffixes: true,
    rateMode: 'text',
    inputTagMode: 'text',
    imageMode: 'text'
  }
  const selectVNode = h(
    ElSelect,
    { modelValue: 'bj' },
    {
      default: () => [h(ElOption, { label: '北京', value: 'bj' })]
    }
  )

  it('extracts slot options when context.options is omitted', () => {
    expect(formatFieldValue('bj', selectVNode, baseContext)).toBe('北京')
  })

  it('prefers context.options for select, choice and segmented formatters', () => {
    const options: FieldViewOption[] = [{ label: '显式北京', value: 'bj' }]
    const context: FormatContext = { ...baseContext, options }
    expect(formatFieldValue('bj', selectVNode, context)).toBe('显式北京')
    expect(formatFieldValue('bj', selectVNode, { ...baseContext, options: [] })).toBe('bj')

    const radioGroup = h(
      ElRadioGroup,
      { modelValue: 'a' },
      {
        default: () => [h(ElRadio, { value: 'a' }, () => '插槽 A')]
      }
    )
    expect(formatFieldValue('a', radioGroup, { ...baseContext, options: [{ label: '显式 A', value: 'a' }] })).toBe(
      '显式 A'
    )
    expect(formatFieldValue('a', radioGroup, baseContext)).toBe('插槽 A')

    const segmented = h(ElSegmented, { modelValue: 'list', options: [{ label: '插槽列表', value: 'list' }] })
    expect(
      formatFieldValue('list', segmented, { ...baseContext, options: [{ label: '显式列表', value: 'list' }] })
    ).toBe('显式列表')
    expect(formatFieldValue('list', segmented, baseContext)).toBe('插槽列表')
  })
})
