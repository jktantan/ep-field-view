import type { VNode, VNodeChild } from 'vue'
import type { FieldViewOption } from '../types'
import { getNamedSlotText, getNamedSlotVNode, getVNodeProp } from '../utils/vnode'
import { extractOptions } from './options'
import { findOptionLabel, formatGeneric } from './shared'
import type { FormatContext } from './types'

/**
 * 中文：格式化 el-select / el-select-v2 / el-tree-select 的选中值文本。
 *
 * English: Format the selected value of `el-select`, `el-select-v2` and
 * `el-tree-select`.
 */
export function formatSelect(value: unknown, vnode: VNode, context: FormatContext): string {
  const { options, valueKey } = resolveSelectState(vnode, context)
  if (Array.isArray(value)) {
    return value
      .map((item, index) => formatSelectValue(item, index, vnode, options, context, valueKey))
      .join(context.separator)
  }
  return formatSelectValue(value, 0, vnode, options, context, valueKey)
}

/**
 * 中文：解析 el-select 的富内容选中显示（`#label` 插槽）。
 *
 * English: Resolve the rich selected display of `el-select` from its `#label`
 * slot. `el-option`'s label slot only affects the dropdown and is ignored.
 */
export function resolveSelectDisplay(value: unknown, vnode: VNode, context: FormatContext): VNodeChild | undefined {
  const { options, valueKey } = resolveSelectState(vnode, context)
  if (Array.isArray(value)) {
    const parts: VNodeChild[] = []
    value.forEach((item, index) => {
      const content = resolveSelectValueDisplay(item, index, vnode, options, context, valueKey)
      if (content === undefined) return
      if (parts.length > 0) parts.push(context.separator)
      parts.push(content)
    })
    return parts.length > 0 ? parts : undefined
  }
  return resolveSelectValueDisplay(value, 0, vnode, options, context, valueKey)
}

/**
 * 中文：准备 select 的选项来源与 `value-key`，优先复用上下文已解析的选项。
 *
 * English: Prepare the select option source and `value-key`, preferring
 * options already resolved in the context.
 */
function resolveSelectState(
  vnode: VNode,
  context: FormatContext
): { options: FieldViewOption[]; valueKey: string | undefined } {
  return {
    options: context.options ?? extractOptions(vnode, context.optionProps),
    valueKey: readValueKey(vnode)
  }
}

/**
 * 中文：解析单个选中值的显示文本。
 *
 * English: Resolve the display label for a single selected value.
 */
function resolveSelectLabel(
  value: unknown,
  options: FieldViewOption[],
  context: FormatContext,
  valueKey: string | undefined
): string {
  return findOptionLabel(options, value, valueKey) ?? formatGeneric(value, context)
}

function formatSelectValue(
  value: unknown,
  index: number,
  vnode: VNode,
  options: FieldViewOption[],
  context: FormatContext,
  valueKey: string | undefined
): string {
  const label = resolveSelectLabel(value, options, context, valueKey)
  // 中文：`#label` 插槽优先于 option label。
  // English: The `#label` slot wins over the option label.
  const custom = getNamedSlotText(vnode, 'label', { index, label, value, selected: true })
  return custom || label
}

function resolveSelectValueDisplay(
  value: unknown,
  index: number,
  vnode: VNode,
  options: FieldViewOption[],
  context: FormatContext,
  valueKey: string | undefined
): VNodeChild | undefined {
  const label = resolveSelectLabel(value, options, context, valueKey)
  return getNamedSlotVNode(vnode, 'label', { index, label, value, selected: true })
}

/**
 * 中文：读取 `el-select-v2` 的 `value-key`，用于对象值匹配。
 *
 * English: Read `el-select-v2`'s `value-key` for object value matching.
 */
function readValueKey(vnode: VNode): string | undefined {
  const valueKey = getVNodeProp(vnode, 'valueKey', 'value-key')
  return typeof valueKey === 'string' && valueKey ? valueKey : undefined
}
