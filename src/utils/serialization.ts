/**
 * 中文：循环引用的占位文本，JsonPreview 与文本回退保持一致。
 *
 * English: Placeholder text for circular references, shared by JsonPreview and
 * text fallbacks.
 */
export const CIRCULAR_PLACEHOLDER = '[Circular]'

/**
 * 中文：将任意值转换为可 JSON 序列化的结构。统一处理 BigInt、函数、Symbol、
 * Date、Map、Set、数组与普通对象，并在所有容器分支之前用祖先集合检测环；
 * 共享的非环引用仍完整展开，Map 键保持 `String(key)` 语义。
 *
 * English: Convert any value into a JSON-serializable structure. Handles
 * BigInt, functions, symbols, Date, Map, Set, arrays and plain objects, and
 * detects cycles with an ancestor set before every container branch. Shared
 * non-cyclic references still expand fully and Map keys keep `String(key)`.
 */
export function toSerializable(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'function' || typeof value === 'symbol') return String(value)
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? String(value) : value.toISOString()
  if (typeof value !== 'object') return value

  // 中文：只记录祖先节点，重复引用仍完整展示，只有真正的环被替换；
  // 使用 try/finally 保证异常时清理 seen，避免残留脏状态。
  // English: Only ancestors are tracked, so shared references serialize fully
  // and only actual cycles become a placeholder; try/finally clears seen on
  // errors to avoid stale state.
  if (seen.has(value)) return CIRCULAR_PLACEHOLDER
  seen.add(value)
  try {
    if (value instanceof Map) {
      return Object.fromEntries(
        [...value.entries()].map(([key, item]) => [String(key), toSerializable(item, seen)] as const)
      )
    }
    if (value instanceof Set) return [...value.values()].map((item) => toSerializable(item, seen))
    if (Array.isArray(value)) return value.map((item) => toSerializable(item, seen))
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      result[key] = toSerializable(item, seen)
    }
    return result
  } finally {
    seen.delete(value)
  }
}

/**
 * 中文：安全 JSON 字符串化。普通对象先走 `JSON.stringify` 快速路径，保持
 * `toJSON` 等既有输出；遇到循环引用或 BigInt 抛错时回退到 `toSerializable`，
 * 保证返回字符串。
 *
 * English: Safe JSON stringification. Regular objects keep the
 * `JSON.stringify` fast path (preserving `toJSON` and other existing output);
 * cycles or BigInt errors fall back to `toSerializable` and always return a
 * string.
 */
export function safeStringify(value: unknown): string {
  try {
    const text = JSON.stringify(value)
    if (text !== undefined) return text
  } catch {
    // 中文：循环引用或 BigInt 等导致 JSON.stringify 失败时回退到安全序列化。
    // English: Fall back to safe serialization when JSON.stringify fails on cycles or BigInts.
  }
  const serialized = toSerializable(value)
  return JSON.stringify(serialized) ?? String(serialized)
}
