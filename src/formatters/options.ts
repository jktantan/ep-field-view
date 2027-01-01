import { Fragment } from 'vue'
import type { VNode } from 'vue'
import type { FieldViewOption, FieldViewOptionProps } from '../types'
import { isSameValue, toText } from '../utils/value'
import { flattenVNodes, getComponentName, getTextContent, getVNodeProp, resolveVNodeChildren } from '../utils/vnode'
import { readKey } from './shared'

/**
 * 中文：可作为单个选项的组件名。
 *
 * English: Components treated as one option.
 */
export const OPTION_COMPONENTS = new Set(['ElOption', 'ElRadio', 'ElRadioButton', 'ElCheckbox', 'ElCheckboxButton'])

/**
 * 中文：选项容器的组件名。
 *
 * English: Components that group options.
 */
export const OPTION_GROUP_COMPONENTS = new Set(['ElOptionGroup', 'ElRadioGroup', 'ElCheckboxGroup'])

/**
 * 中文：普通对象选项需要读取的字段映射；插槽 VNode 不读取 `optionProps`。
 *
 * English: Field mapping read for plain-object options; slot VNodes do not
 * read `optionProps`.
 */
type OptionFieldKeys = Pick<Required<FieldViewOptionProps>, 'label' | 'value' | 'children'>

/**
 * 中文：从组件的 `options` / `data` 属性或默认插槽中的选项组件收集选项。
 *
 * English: Collect options from the component's `options` / `data` props or
 * from option components in its default slot.
 */
export function extractOptions(
  vnode: VNode | null | undefined,
  optionProps: Required<FieldViewOptionProps>
): FieldViewOption[] {
  if (!vnode) return []

  const mapping = getVNodeProp(vnode, 'props')
  const keys: OptionFieldKeys = {
    label: readKey(mapping, 'label') ?? optionProps.label,
    value: readKey(mapping, 'value') ?? optionProps.value,
    children: readKey(mapping, 'children') ?? optionProps.children
  }

  const options = getVNodeProp(vnode, 'options')
  if (Array.isArray(options)) return normalizeOptionList(options, keys)

  const data = getVNodeProp(vnode, 'data')
  if (Array.isArray(data)) return flattenTreeOptions(data, keys)

  const result: FieldViewOption[] = []
  walkOptionVNodes(resolveVNodeChildren(vnode), (optionVNode) => {
    const option = normalizeOptionVNode(optionVNode)
    if (option) result.push(option)
  })
  return result
}

/**
 * 中文：在插槽选项中查找与值匹配的选项 VNode。
 *
 * English: Find the option VNode matching a value inside the slot tree.
 */
export function findOptionVNode(vnode: VNode, value: unknown): VNode | undefined {
  const options: VNode[] = []
  walkOptionVNodes(resolveVNodeChildren(vnode), (optionVNode) => {
    options.push(optionVNode)
  })
  return options.find((option) => isSameValue(getVNodeProp(option, 'value') ?? getVNodeProp(option, 'label'), value))
}

/**
 * 中文：按原始顺序遍历插槽中的选项 VNode，由访问器决定收集规范化选项还是原始 VNode。
 *
 * English: Walk option VNodes in their original order and let the visitor
 * collect normalized options or raw VNodes.
 */
function walkOptionVNodes(vnodes: VNode[], visit: (vnode: VNode) => void): void {
  for (const vnode of vnodes) {
    if (vnode.type === Fragment) {
      walkOptionVNodes(flattenVNodes(vnode.children), visit)
      continue
    }
    const name = getComponentName(vnode)
    if (name && OPTION_COMPONENTS.has(name)) {
      visit(vnode)
      continue
    }
    if (name && OPTION_GROUP_COMPONENTS.has(name)) {
      walkOptionVNodes(resolveVNodeChildren(vnode), visit)
      continue
    }
    const children = resolveVNodeChildren(vnode)
    if (children.length > 0) walkOptionVNodes(children, visit)
  }
}

function normalizeOptionVNode(vnode: VNode): FieldViewOption | undefined {
  const rawValue = getVNodeProp(vnode, 'value')
  const rawLabel = getVNodeProp(vnode, 'label')
  const text = getTextContent(vnode)
  const value = rawValue !== undefined ? rawValue : rawLabel
  if (value === undefined) return undefined
  const label = text || (rawLabel !== undefined ? toText(rawLabel) : toText(value))
  return { label, value }
}

function normalizeOptionList(list: unknown[], optionKeys: OptionFieldKeys): FieldViewOption[] {
  const result: FieldViewOption[] = []
  for (const item of list) {
    if (item === null || item === undefined) continue
    if (typeof item !== 'object') {
      result.push({ label: toText(item), value: item })
      continue
    }
    const record = item as Record<string, unknown>
    const value = record[optionKeys.value] ?? record.value
    // 中文：`el-select-v2` 的分组项只有 `label` + `options`，没有自身 value，
    // 需要展开为普通选项，否则分组内的 label 无法解析。
    // English: `el-select-v2` group entries only carry `label` + `options` and
    // no value of their own. Flatten them, otherwise inner labels never resolve.
    const grouped = record[optionKeys.children] ?? record.options
    if (value === undefined && Array.isArray(grouped)) {
      result.push(...normalizeOptionList(grouped, optionKeys))
      continue
    }
    const rawLabel = record[optionKeys.label] ?? record.label ?? record.name ?? value
    result.push({
      ...record,
      label: rawLabel === null || rawLabel === undefined ? undefined : toText(rawLabel),
      value
    })
  }
  return result
}

function flattenTreeOptions(list: unknown[], optionKeys: OptionFieldKeys): FieldViewOption[] {
  const result: FieldViewOption[] = []
  for (const item of list) {
    if (item === null || item === undefined) continue
    if (typeof item !== 'object') {
      result.push({ label: toText(item), value: item })
      continue
    }
    const record = item as Record<string, unknown>
    const value = record[optionKeys.value] ?? record.value
    const rawLabel = record[optionKeys.label] ?? record.label ?? value
    result.push({
      ...record,
      label: rawLabel === null || rawLabel === undefined ? undefined : toText(rawLabel),
      value
    })
    const children = record[optionKeys.children] ?? record.children
    if (Array.isArray(children)) result.push(...flattenTreeOptions(children, optionKeys))
  }
  return result
}
