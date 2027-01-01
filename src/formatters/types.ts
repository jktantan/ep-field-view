import type { VNode, VNodeChild } from 'vue'
import type { EpFieldViewConfig, FieldViewOption, FieldViewOptionProps } from '../types'

/**
 * 中文：`FormatContext` 中与 `EpFieldViewConfig` 同名的扁平兼容别名键。
 *
 * English: Flat compatibility alias keys in `FormatContext` that share names
 * with `EpFieldViewConfig`.
 */
type FormatConfigAliasKey =
  | 'separator'
  | 'rangeSeparator'
  | 'dateFormat'
  | 'timeFormat'
  | 'includeAffixes'
  | 'rateMode'
  | 'inputTagMode'
  | 'imageMode'

/**
 * 中文：格式化器运行时上下文。`config` 是合并后的完整配置；其余与配置同名的
 * 扁平字段保留为兼容别名（通过 `Pick` 与 `EpFieldViewConfig` 保持同步）。
 * `optionProps` 仍为补齐默认键后的完整映射。
 *
 * English: Runtime context for formatters. `config` is the fully merged
 * configuration; the other flat config-named fields are kept as compatibility
 * aliases (kept in sync with `EpFieldViewConfig` via `Pick`). `optionProps`
 * remains the complete mapping with default keys filled.
 */
export interface FormatContext extends Pick<EpFieldViewConfig, FormatConfigAliasKey> {
  config: EpFieldViewConfig
  optionProps: Required<FieldViewOptionProps>
  /**
   * 中文：调用方已解析的选项，格式化器应优先复用，避免再次遍历插槽。
   *
   * English: Options already resolved by the caller. Formatters prefer them
   * instead of walking the slot again.
   */
  options?: FieldViewOption[]
}

type ExpectTrue<T extends true> = T

/**
 * 中文：编译期约束：`FormatContext` 的扁平别名字段必须与
 * `EpFieldViewConfig` 同名键兼容。
 *
 * English: Compile-time constraint: flat alias fields on `FormatContext` must
 * stay compatible with the same-named `EpFieldViewConfig` keys.
 */
export type FormatContextAliasConstraint = ExpectTrue<
  Omit<FormatContext, 'config' | 'options'> extends Pick<
    EpFieldViewConfig,
    keyof Omit<FormatContext, 'config' | 'options'>
  >
    ? true
    : false
>

/**
 * 中文：将组件值格式化为文本。
 *
 * English: Format a component value as plain text.
 */
export type TextFormatter = (value: unknown, vnode: VNode, context: FormatContext) => string

/**
 * 中文：将组件自身的选中显示解析为 VNode；返回 undefined 时回退到文本。
 *
 * English: Resolve the component's own selected display as VNodes. Returning
 * `undefined` falls back to the formatted text.
 */
export type CustomDisplayResolver = (value: unknown, vnode: VNode, context: FormatContext) => VNodeChild | undefined
