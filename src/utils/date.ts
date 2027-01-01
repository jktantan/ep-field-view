import dayjs from 'dayjs'
import advancedFormat from 'dayjs/plugin/advancedFormat'
import quarterOfYear from 'dayjs/plugin/quarterOfYear'
import weekOfYear from 'dayjs/plugin/weekOfYear'
import weekYear from 'dayjs/plugin/weekYear'

/**
 * 中文：显式注册日期格式化插件。`quarter` 与 `week` 等格式依赖这些插件，
 * 不能依赖 Element Plus 内部是否已经加载过日期面板。
 *
 * English: Register the dayjs plugins explicitly. Formats such as `quarter`
 * and `week` depend on them; do not rely on Element Plus having loaded its
 * date panel as a side effect.
 */
dayjs.extend(advancedFormat)
dayjs.extend(weekOfYear)
dayjs.extend(weekYear)
dayjs.extend(quarterOfYear)

/**
 * 中文：当 `valueFormat` 为 `x`/`X` 时，把字符串时间戳转换为 `format` 指定的格式。
 * 其他 `valueFormat` 或无法转换为有限数值时返回 `null`，由调用方决定后续回退。
 *
 * English: Convert a string timestamp to `format` when `valueFormat` is `x`/`X`.
 * Returns `null` for other value formats or non-finite numbers so callers keep their own fallback.
 */
export function formatTimestampInput(value: string, valueFormat: string | undefined, format: string): string | null {
  if (valueFormat !== 'x' && valueFormat !== 'X') return null
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return null
  return dayjs(valueFormat === 'X' ? numeric * 1000 : numeric).format(format)
}

/**
 * 中文：使用已注册插件的 dayjs 按 `format` 格式化值；无效日期返回 `null`。
 *
 * English: Format a value with the plugin-extended dayjs instance using `format`; invalid dates return `null`.
 */
export function formatWithDayjs(value: string | number | Date, format: string): string | null {
  const parsed = dayjs(value)
  return parsed.isValid() ? parsed.format(format) : null
}

export default dayjs
