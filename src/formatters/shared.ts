import { DEFAULT_DATE_FORMAT } from '../constants'
import type { FieldViewOption } from '../types'
import dayjs from '../utils/date'
import { CIRCULAR_PLACEHOLDER, safeStringify } from '../utils/serialization'
import { getObjectLabel, isSameValue, toText } from '../utils/value'
import type { FormatContext } from './types'

/**
 * 中文：通用值格式化。未识别组件、数组、布尔、日期与对象的兜底处理；
 * 对象保留 JSON 快速路径，循环引用、BigInt 与无效 Date 安全回退。
 *
 * English: Generic value formatting used as a fallback for unknown components,
 * arrays, booleans, dates and objects. Objects keep the JSON fast path, while
 * cycles, BigInt and invalid dates fall back safely.
 */
export function formatGeneric(value: unknown, context: FormatContext): string {
  return formatGenericValue(value, context, new WeakSet())
}

/**
 * 中文：递归格式化通用值，使用祖先集合防止数组环无限递归。
 *
 * English: Recursively format a generic value, using an ancestor set to guard
 * against infinite recursion on cyclic arrays.
 */
function formatGenericValue(value: unknown, context: FormatContext, seen: WeakSet<object>): string {
  if (Array.isArray(value)) {
    if (seen.has(value)) return CIRCULAR_PLACEHOLDER
    seen.add(value)
    try {
      return value.map((item) => formatGenericValue(item, context, seen)).join(context.separator)
    } finally {
      seen.delete(value)
    }
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? String(value)
      : dayjs(value).format(context.dateFormat || DEFAULT_DATE_FORMAT)
  }
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'object' && value !== null) {
    return getObjectLabel(value) ?? safeStringify(value)
  }
  return toText(value)
}

/**
 * 中文：按值查找选项的展示文本。
 *
 * English: Find the display label of an option by value.
 */
export function findOptionLabel(options: FieldViewOption[], value: unknown, valueKey?: string): string | undefined {
  const option = options.find((item) => isSameOptionValue(item.value, value, valueKey))
  if (!option) return undefined
  return option.label === null || option.label === undefined ? toText(option.value) : toText(option.label)
}

/**
 * 中文：比较选项值与字段值。`value-key` 用于对象值（如 `{ id: 2 }`），
 * 因为 model 中的对象与选项对象通常不是同一引用。
 *
 * English: Compare an option value with a field value. `value-key` handles
 * object values (`{ id: 2 }`), whose model and option references usually differ.
 */
function isSameOptionValue(left: unknown, right: unknown, valueKey?: string): boolean {
  if (isSameValue(left, right)) return true
  if (!valueKey) return false
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) return false
  return isSameValue((left as Record<string, unknown>)[valueKey], (right as Record<string, unknown>)[valueKey])
}

/**
 * 中文：从组件的 `props` 映射对象中读取字符串键。
 *
 * English: Read a string key from a component's `props` mapping object.
 */
export function readKey(mapping: unknown, key: string): string | undefined {
  if (!mapping || typeof mapping !== 'object') return undefined
  const value = (mapping as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : undefined
}

/**
 * 中文：读取布尔映射值。
 *
 * English: Read a boolean value from a props mapping object.
 */
export function readBoolean(mapping: unknown, key: string): boolean {
  if (!mapping || typeof mapping !== 'object') return false
  return Boolean((mapping as Record<string, unknown>)[key])
}
