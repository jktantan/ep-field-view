import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createCommentVNode, createTextVNode, Fragment, h, isVNode } from 'vue'
import type { Component, VNode, VNodeChild } from 'vue'
import {
  ElCascader,
  ElCheckbox,
  ElCheckboxButton,
  ElImage,
  ElInput,
  ElInputNumber,
  ElInputTag,
  ElOption,
  ElRadio,
  ElRadioButton,
  ElRadioGroup,
  ElRate,
  ElSelect,
  ElTransfer,
  ElTreeSelect,
  ElUpload
} from 'element-plus'
import { resolveConfig } from '../src/config'
import { DEFAULT_OPTION_PROPS } from '../src/constants'
import {
  formatCheckbox,
  formatOptionGroup,
  resolveOptionGroupDisplay,
  resolveSingleChoiceDisplay
} from '../src/formatters/choice'
import { formatCascader } from '../src/formatters/cascader'
import { formatImage, resolveImageDisplay } from '../src/formatters/image'
import {
  CAPTURED_COMPONENTS,
  formatFieldValue,
  resolveComponentFallbackValue,
  resolveCustomDisplay
} from '../src/formatters'
import { formatInput, formatInputNumber } from '../src/formatters/input'
import { resolveInputTagDisplay } from '../src/formatters/input-tag'
import { extractOptions, findOptionVNode } from '../src/formatters/options'
import { resolveRateDisplay } from '../src/formatters/rate'
import { formatTransfer } from '../src/formatters/transfer'
import { formatUpload } from '../src/formatters/upload'
import type { FormatContext } from '../src/formatters/types'

function makeContext(overrides: Partial<FormatContext> = {}): FormatContext {
  const config = resolveConfig()
  return {
    config,
    optionProps: { ...DEFAULT_OPTION_PROPS, ...config.optionProps },
    separator: config.separator,
    rangeSeparator: config.rangeSeparator,
    dateFormat: config.dateFormat,
    timeFormat: config.timeFormat,
    includeAffixes: config.includeAffixes,
    rateMode: config.rateMode,
    inputTagMode: config.inputTagMode,
    imageMode: config.imageMode,
    ...overrides
  }
}

describe('image formatter boundaries', () => {
  it('uses the vnode src fallback and falls back to generic text without sources', () => {
    expect(formatImage(undefined, h(ElImage, { src: 'fallback.png' }), makeContext())).toBe('fallback.png')
    expect(formatImage('', h(ElImage), makeContext())).toBe('')
    expect(formatImage(null, h(ElImage), makeContext())).toBe('')
    expect(formatImage([null], h(ElImage), makeContext())).toBe('')
  })

  it('normalizes mixed arrays, numbers and objects into image sources', () => {
    const mixed = [
      null,
      undefined,
      '',
      'a.png',
      42,
      { src: 'b.png' },
      { src: '', url: 'c.png' },
      { name: 'd.png' },
      { custom: 'x' }
    ]
    expect(formatImage(mixed, h(ElImage), makeContext({ separator: '|' }))).toBe(
      'a.png|42|b.png|c.png|d.png|{"custom":"x"}'
    )
    expect(formatImage(7, h(ElImage), makeContext())).toBe('7')
  })

  it('returns undefined when image mode has no usable sources or is disabled', () => {
    const context = makeContext({ imageMode: 'image' })
    expect(resolveImageDisplay('a.png', h(ElImage), makeContext())).toBeUndefined()
    expect(resolveImageDisplay(null, h(ElImage), context)).toBeUndefined()
    expect(resolveImageDisplay('', h(ElImage, { src: '' }), context)).toBeUndefined()
    const fallback = resolveImageDisplay(undefined, h(ElImage, { src: 'vnode.png' }), context) as VNode
    const fallbackImage = (fallback.children as VNode[])[0].props as Record<string, unknown>
    expect(fallbackImage.src).toBe('vnode.png')
  })

  it('copies fit, lazy, preview and zIndex props from the vnode', () => {
    const context = makeContext({ imageMode: 'image' })
    const display = resolveImageDisplay(
      ['a.png', 'b.png'],
      h(ElImage, {
        fit: 'cover',
        lazy: true,
        previewTeleported: false,
        zIndex: 3000,
        previewSrcList: ['p1.png']
      }),
      context
    ) as VNode
    expect(display.type).toBe('span')
    expect((display.props as Record<string, unknown>).class).toBe('ep-field-view__images')
    const images = display.children as VNode[]
    expect(images).toHaveLength(2)
    const first = images[0].props as Record<string, unknown>
    expect(first).toMatchObject({
      src: 'a.png',
      alt: 'a.png',
      lazy: true,
      fit: 'cover',
      zIndex: 3000,
      previewSrcList: ['p1.png'],
      initialIndex: 0,
      previewTeleported: false,
      class: 'ep-field-view__image'
    })
    expect((images[1].props as Record<string, unknown>).initialIndex).toBe(1)

    const fallback = resolveImageDisplay('single.png', h(ElImage, { previewSrcList: [] }), context) as VNode
    const fallbackProps = (fallback.children as VNode[])[0].props as Record<string, unknown>
    expect(fallbackProps.previewSrcList).toEqual(['single.png'])
    expect(fallbackProps.fit).toBeUndefined()
    expect(fallbackProps.zIndex).toBeUndefined()
    expect(fallbackProps.previewTeleported).toBe(true)
    expect(fallbackProps.lazy).toBe(false)
  })
})

describe('upload formatter boundaries', () => {
  it('formats mixed file lists and keeps nullish entries as empty segments', () => {
    const files = [
      { name: 'a.txt', url: 'ignored.txt' },
      { name: '', url: 'url.txt' },
      { raw: { name: 'raw.txt' } },
      { custom: true },
      'solo.txt',
      42
    ]
    expect(formatUpload(files, h(ElUpload), makeContext({ separator: '|' }))).toBe(
      'a.txt|url.txt|raw.txt|{"custom":true}|solo.txt|42'
    )
    expect(formatUpload([null, undefined, { url: 'u.txt' }], h(ElUpload), makeContext())).toBe(';;u.txt')
    expect(formatUpload([42, true], h(ElUpload), makeContext())).toBe('42;true')
  })

  it('normalizes scalar values and object records', () => {
    expect(formatUpload('solo.txt', h(ElUpload), makeContext())).toBe('solo.txt')
    expect(formatUpload({ name: 'object.txt' }, h(ElUpload), makeContext())).toBe('object.txt')
    expect(formatUpload({ raw: { name: 'raw-only.txt' } }, h(ElUpload), makeContext())).toBe('raw-only.txt')
    expect(formatUpload({ name: '', url: 'url-only.txt' }, h(ElUpload), makeContext())).toBe('url-only.txt')
    expect(formatUpload({ raw: { name: 123 } }, h(ElUpload), makeContext())).toBe('{"raw":{"name":123}}')
    expect(formatUpload(42, h(ElUpload), makeContext())).toBe('42')
  })

  it('falls back to the vnode file-list or generic text', () => {
    expect(formatUpload([], h(ElUpload, { fileList: [{ name: 'fallback.txt' }] }), makeContext())).toBe('fallback.txt')
    expect(formatUpload(undefined, h(ElUpload, { fileList: ['via-prop.txt'] as never }), makeContext())).toBe(
      'via-prop.txt'
    )
    expect(formatUpload('', h(ElUpload), makeContext())).toBe('')
    expect(formatUpload([], h(ElUpload), makeContext())).toBe('')
    expect(formatUpload(null, h(ElUpload), makeContext())).toBe('')
  })
})

describe('choice formatter boundaries', () => {
  const context = makeContext()

  it('formats standalone checkboxes without labels through the generic fallback', () => {
    expect(formatCheckbox(true, h(ElCheckbox), context)).toBe('是')
    expect(formatCheckbox(false, h(ElCheckbox), context)).toBe('否')
    expect(formatCheckbox('a', h(ElCheckbox), makeContext({ options: [{ label: '甲', value: 'a' }] }))).toBe('甲')
  })

  it('handles partial boolean labels and defaults', () => {
    expect(formatCheckbox(true, h(ElCheckbox, { trueLabel: '开', falseLabel: '关' }), context)).toBe('开')
    expect(formatCheckbox(false, h(ElCheckbox, { trueLabel: '开', falseLabel: '关' }), context)).toBe('关')
    expect(formatCheckbox(true, h(ElCheckbox, { trueLabel: '开' }), context)).toBe('开')
    expect(formatCheckbox(false, h(ElCheckbox, { trueLabel: '开' }), context)).toBe('否')
    expect(formatCheckbox(true, h(ElCheckbox, { falseLabel: '关' }), context)).toBe('是')
    expect(formatCheckbox(false, h(ElCheckbox, { falseLabel: '关' }), context)).toBe('关')
  })

  it('formats option groups with label lookups and missing-value fallbacks', () => {
    const options = [{ label: '甲', value: 'a' }]
    const groupContext = makeContext({ options, separator: '|' })
    expect(formatOptionGroup(['a', 'missing', { custom: 1 }], h(ElRadioGroup), groupContext)).toBe(
      '甲|missing|{"custom":1}'
    )
    expect(formatOptionGroup('missing', h(ElRadioGroup), groupContext)).toBe('missing')
  })

  it('resolves rich group content with separators and skips plain content', () => {
    const plain = h(ElRadio, { value: 'plain' }, { default: () => 'Plain' })
    const rich = h(ElRadio, { value: 'rich' }, { default: () => h('strong', { class: 'rich-item' }, 'Rich') })
    const second = h(ElRadio, { value: 'second' }, { default: () => h('em', { class: 'rich-second' }, 'Second') })
    const vnode = h(ElRadioGroup, {}, { default: () => [plain, rich, second] })
    const result = resolveOptionGroupDisplay(
      ['plain', 'rich', 'second'],
      vnode,
      makeContext({ separator: ' / ' })
    ) as VNodeChild[]
    expect(result).toHaveLength(3)
    expect(result[1]).toBe(' / ')
    expect(isVNode(result[0]) && result[0].type === 'strong').toBe(true)
    expect(isVNode(result[2]) && result[2].type === 'em').toBe(true)
    expect(resolveOptionGroupDisplay(['plain'], vnode, makeContext())).toBeUndefined()
    const single = resolveOptionGroupDisplay('rich', vnode, makeContext())
    expect(isVNode(single) && single.type === 'strong').toBe(true)
    // 中文：富内容不能只检查 VNode 结构，还要挂载后断言真实元素存在。
    // English: Rich content must assert the real element exists after mounting, not just inspect the VNode.
    const wrapper = mount({ render: () => result })
    expect(wrapper.find('.rich-item').exists()).toBe(true)
    expect(wrapper.find('.rich-second').exists()).toBe(true)
    wrapper.unmount()
  })

  it('filters text, comment and fragment wrappers when detecting rich content', () => {
    const textAndComment = h(
      ElRadio,
      { value: 'text' },
      { default: () => [createTextVNode('Plain'), createCommentVNode('hidden')] }
    )
    const fragmentRich = h(
      ElRadio,
      { value: 'fragment' },
      { default: () => h(Fragment, null, [createTextVNode('Label'), h('mark', { class: 'fragment-rich' }, 'Rich')]) }
    )
    const fragmentPlain = h(
      ElRadio,
      { value: 'fragment-plain' },
      { default: () => h(Fragment, null, [createTextVNode('Only'), createCommentVNode('c')]) }
    )
    const arrayRich = h(
      ElRadio,
      { value: 'array' },
      { default: () => [createTextVNode('Label '), h('mark', { class: 'array-rich' }, 'Rich')] }
    )
    const vnode = h(
      ElRadioGroup,
      {},
      {
        default: () => [textAndComment, fragmentRich, fragmentPlain, arrayRich]
      }
    )
    expect(resolveOptionGroupDisplay(['text', 'fragment-plain'], vnode, context)).toBeUndefined()
    const fragment = resolveOptionGroupDisplay('fragment', vnode, context)
    expect(isVNode(fragment) && fragment.type === Fragment).toBe(true)
    const array = resolveOptionGroupDisplay('array', vnode, context)
    expect(Array.isArray(array)).toBe(true)
    if (Array.isArray(array)) {
      expect(isVNode(array[1]) && array[1].type === 'mark').toBe(true)
    }
  })

  it('resolves rich content for every standalone choice component', () => {
    const components: Component[] = [ElRadio, ElRadioButton, ElCheckboxButton, ElCheckbox]
    for (const component of components) {
      const vnode = h(component, { value: 'a' }, { default: () => h('span', { class: 'choice-rich' }, 'Rich') })
      const display = resolveCustomDisplay('a', vnode, context)
      expect(isVNode(display)).toBe(true)
      if (isVNode(display)) {
        expect(display.type).toBe('span')
        expect((display.props as Record<string, unknown> | null)?.class).toBe('choice-rich')
        const wrapper = mount({ render: () => display })
        expect(wrapper.find('.choice-rich').exists()).toBe(true)
        wrapper.unmount()
      }
    }
    expect(resolveSingleChoiceDisplay(h(ElRadio, { value: 'a' }))).toBeUndefined()
    expect(CAPTURED_COMPONENTS.has('ElRadioButton')).toBe(true)
    expect(CAPTURED_COMPONENTS.has('ElCheckboxButton')).toBe(true)
  })
})

describe('option lookup boundaries', () => {
  it('returns no options for empty containers and ignores childless elements', () => {
    expect(extractOptions(h(ElSelect), DEFAULT_OPTION_PROPS)).toEqual([])
    expect(findOptionVNode(h(ElSelect), 'missing')).toBeUndefined()
    expect(extractOptions(h(ElSelect, {}, { default: () => [h('span')] }), DEFAULT_OPTION_PROPS)).toEqual([])
  })

  it('derives labels from text, raw labels or values and matches label-only options', () => {
    const valueOnly = h(ElOption, { value: 'only' })
    const textOnly = h(ElOption, { value: 'text' }, { default: () => '显示' })
    const numericLabel = h(ElOption, { label: 123, value: 'numeric' })
    const labelOnly = h(ElOption, { label: '仅标签' } as never)
    const vnode = h(ElSelect, {}, { default: () => [valueOnly, textOnly, numericLabel, labelOnly] })

    expect(extractOptions(vnode, DEFAULT_OPTION_PROPS)).toEqual([
      { label: 'only', value: 'only' },
      { label: '显示', value: 'text' },
      { label: '123', value: 'numeric' },
      { label: '仅标签', value: '仅标签' }
    ])
    expect(findOptionVNode(vnode, 'only')).toBe(valueOnly)
    expect(findOptionVNode(vnode, 'numeric')).toBe(numericLabel)
    expect(findOptionVNode(vnode, '仅标签')).toBe(labelOnly)
  })

  it('flattens tree data with null and missing labels', () => {
    const child = { value: 'd', label: 'D' }
    const vnode = h(ElTreeSelect, {
      data: [
        { value: 'a', label: 'A' },
        { value: 'b', label: null },
        { label: null },
        { value: 'c', label: 'C', children: [child] }
      ]
    })
    expect(extractOptions(vnode, DEFAULT_OPTION_PROPS)).toEqual([
      { value: 'a', label: 'A' },
      { value: 'b', label: 'b' },
      { value: undefined, label: undefined },
      { value: 'c', label: 'C', children: [child] },
      { value: 'd', label: 'D' }
    ])
  })
})

describe('formatter registry boundaries', () => {
  it('falls back to generic formatting for empty, missing, unknown and fragment vnodes', () => {
    const context = makeContext()
    expect(formatFieldValue('', null, context)).toBe('-')
    expect(formatFieldValue('value', null, context)).toBe('value')
    expect(formatFieldValue('value', h('div'), context)).toBe('value')
    expect(formatFieldValue('value', h(Fragment, null, ['x']), context)).toBe('value')
    expect(formatFieldValue('value', h(ElInput, { modelValue: 'value' }), context)).toBe('value')
  })

  it('returns undefined custom display for missing, unknown or empty values', () => {
    const context = makeContext()
    expect(resolveCustomDisplay('value', null, context)).toBeUndefined()
    expect(resolveCustomDisplay('value', h('div'), context)).toBeUndefined()
    expect(resolveCustomDisplay('value', h(Fragment, null, ['x']), context)).toBeUndefined()
    expect(resolveCustomDisplay('value', h(ElInput), context)).toBeUndefined()
    expect(resolveCustomDisplay(null, h(ElRate), context)).toBeUndefined()
  })

  it('reads component fallback values for upload and image and ignores others', () => {
    const fileList = [{ name: 'report.pdf' }]
    expect(resolveComponentFallbackValue(h(ElUpload, { fileList }))).toEqual(fileList)
    expect(resolveComponentFallbackValue(h(ElImage, { src: 'cover.png' }))).toBe('cover.png')
    expect(resolveComponentFallbackValue(h('div'))).toBeUndefined()
    expect(resolveComponentFallbackValue(h(Fragment, null, ['x']))).toBeUndefined()
    expect(resolveComponentFallbackValue(null)).toBeUndefined()
  })
})

describe('rate formatter boundaries', () => {
  it('copies display props while replacing modelValue, disabled and event handlers', () => {
    const icon = { name: 'CustomIcon', render: () => null }
    const icons = [icon]
    const voidIcon = { name: 'VoidIcon', render: () => null }
    const vnode = h(ElRate, {
      modelValue: 2,
      disabled: false,
      max: 5,
      icons,
      voidIcon,
      colors: ['#ff0000', '#00ff00'],
      'onUpdate:ModelValue': () => undefined,
      onChange: () => undefined
    })
    const display = resolveRateDisplay(3.5, vnode, makeContext({ rateMode: 'rate' }))
    expect(isVNode(display)).toBe(true)
    if (isVNode(display)) {
      const props = display.props as Record<string, unknown>
      expect(props.modelValue).toBe(3.5)
      expect(props.disabled).toBe(true)
      expect(props.max).toBe(5)
      expect(props.icons).toBe(icons)
      expect(props.voidIcon).toBe(voidIcon)
      expect(props.colors).toEqual(['#ff0000', '#00ff00'])
      expect(props.class).toBe('ep-field-view__rate')
      expect(props['aria-hidden']).toBe('true')
      expect(props.tabindex).toBe(-1)
      expect(Object.keys(props).some((key) => key.startsWith('on'))).toBe(false)
    }
  })

  it('returns undefined outside rate mode or for non-finite values and handles bare vnodes', () => {
    expect(resolveRateDisplay(3, h(ElRate), makeContext())).toBeUndefined()
    expect(resolveRateDisplay('not-a-number', h(ElRate), makeContext({ rateMode: 'rate' }))).toBeUndefined()
    const bare = resolveRateDisplay(3, h(ElRate), makeContext({ rateMode: 'rate' }))
    expect(isVNode(bare)).toBe(true)
    if (isVNode(bare)) {
      const props = bare.props as Record<string, unknown>
      expect(props.modelValue).toBe(3)
      expect(props.disabled).toBe(true)
    }
  })
})

describe('input-tag formatter boundaries', () => {
  it('renders scalar values as tags, skips empty arrays and ignores other modes', () => {
    const context = makeContext({ inputTagMode: 'tag' })
    const vnode = h(ElInputTag, { tagType: 'success', tagEffect: 'dark' })
    const display = resolveInputTagDisplay('solo', vnode, context)
    expect(isVNode(display)).toBe(true)
    if (isVNode(display)) {
      expect((display.props as Record<string, unknown>).class).toBe('ep-field-view__tags')
      const tags = display.children as VNode[]
      expect(tags).toHaveLength(1)
      const tagProps = tags[0].props as Record<string, unknown>
      expect(tagProps.type).toBe('success')
      expect(tagProps.effect).toBe('dark')
      expect(tagProps.disableTransitions).toBe(true)
    }
    expect(resolveInputTagDisplay([], vnode, context)).toBeUndefined()
    expect(resolveInputTagDisplay(['a'], vnode, makeContext())).toBeUndefined()
  })
})

describe('transfer formatter boundaries', () => {
  it('skips non-object data entries, maps custom keys and falls back to raw values', () => {
    const data = [null, 'raw', 42, { id: 'b', title: '乙' }] as never
    const mapped = h(ElTransfer, { data, props: { key: 'id', label: 'title' } })
    expect(formatTransfer(['b', 'missing'], mapped, makeContext({ separator: '|' }))).toBe('乙|missing')
    const simple = h(ElTransfer, { data: [{ key: 'a', label: '甲' }] })
    expect(formatTransfer('a', simple, makeContext())).toBe('甲')
    expect(formatTransfer('a', h(ElTransfer, { data: null as never }), makeContext())).toBe('a')
  })
})

describe('input formatter boundaries', () => {
  it('joins array input values and affix slots in order when enabled', () => {
    const vnode = h(
      ElInput,
      { modelValue: '1' },
      {
        prefix: () => h('span', { class: 'affix-prefix' }, '¥'),
        prepend: () => 'P',
        append: () => h('span', { class: 'affix-append' }, 'A'),
        suffix: () => 'S'
      }
    )
    expect(formatInput([1, 2], vnode, makeContext({ separator: '|' }))).toBe('¥P1|2AS')
    expect(formatInput([1, 2], vnode, makeContext({ separator: '|', includeAffixes: false }))).toBe('1|2')
    expect(formatInput('plain', vnode, makeContext({ includeAffixes: false }))).toBe('plain')
  })

  it('uses the input-number formatter only when it returns a non-empty result', () => {
    const context = makeContext()
    expect(formatInputNumber(1234.5, h(ElInputNumber, { formatter: 'bad' } as never), context)).toBe('1234.5')
    expect(formatInputNumber(1234.5, h(ElInputNumber, { formatter: () => null } as never), context)).toBe('1234.5')
    expect(formatInputNumber(1234.5, h(ElInputNumber, { formatter: () => undefined } as never), context)).toBe('1234.5')
    expect(formatInputNumber(1234.5, h(ElInputNumber, { formatter: () => '' } as never), context)).toBe('1234.5')
    expect(formatInputNumber(1234.5, h(ElInputNumber, { formatter: () => '1,234.50' }), context)).toBe('1,234.50')
    expect(formatInputNumber(12, h(ElInputNumber, { formatter: () => 0 } as never), context)).toBe('0')
    expect(
      formatInputNumber(
        1234.5,
        h(ElInputNumber, {
          formatter: () => {
            throw new Error('boom')
          }
        } as never),
        context
      )
    ).toBe('1234.5')
  })
})

describe('cascader formatter boundaries', () => {
  const context = makeContext()

  it('skips non-object options and resolves nested path segments', () => {
    const options = [
      null,
      'raw',
      42,
      {
        value: 'a',
        label: '甲',
        children: [
          { value: 'b', label: '乙' },
          { value: 'c', label: '丙' }
        ]
      }
    ]
    const vnode = h(ElCascader, { options: options as never })
    expect(formatCascader(['a', 'b'], vnode, context)).toBe('甲/乙')
    expect(formatCascader(['a', 'missing'], vnode, context)).toBe('missing')
    expect(formatCascader(['missing'], vnode, context)).toBe('missing')
    expect(formatCascader('unknown', vnode, context)).toBe('unknown')
  })

  it('looks up object, null and undefined values in the index', () => {
    const objectValue = { id: 1 }
    const cyclic: Record<string, unknown> = { tag: 'loop' }
    cyclic.self = cyclic
    const options = [
      { value: null, label: '空' },
      { value: undefined, label: '未定义' },
      { value: objectValue, label: '对象' },
      { value: cyclic, label: '循环' }
    ]
    const vnode = h(ElCascader, { options: options as never })
    expect(formatCascader(null, vnode, context)).toBe('空')
    expect(formatCascader(undefined, vnode, context)).toBe('未定义')
    expect(formatCascader(objectValue, vnode, context)).toBe('对象')
    expect(formatCascader(cyclic, vnode, context)).toBe('循环')
  })

  it('falls back to reference lookup when the indexed key changes between calls', () => {
    let calls = 0
    const dynamicValue = {
      toJSON: () => ({ id: ++calls })
    }
    const vnode = h(ElCascader, { options: [{ value: dynamicValue, label: '动态' }] })
    expect(formatCascader(dynamicValue, vnode, context)).toBe('动态')
  })

  it('supports emitPath false, multiple arrays and custom separators', () => {
    const nested = [{ value: 'p', label: '父', children: [{ value: 'c', label: '子' }] }]
    const vnode = h(ElCascader, {
      options: nested,
      separator: ' > ',
      props: { multiple: true, emitPath: false }
    })
    expect(formatCascader(['c', 'missing', 'c'], vnode, context)).toBe('父 > 子;missing')
    expect(formatCascader('c', vnode, context)).toBe('父 > 子')
  })

  it('keeps the first label when duplicate option values are indexed', () => {
    // 中文：重复 value 只索引首个选项，保证级联菜单与文本展示一致。
    // English: Duplicate values keep the first option in the index, matching cascader menu labels.
    const vnode = h(ElCascader, {
      options: [
        { value: 'dup', label: '首个' },
        { value: 'dup', label: '后续' }
      ]
    })
    expect(formatCascader('dup', vnode, context)).toBe('首个')
  })
})
