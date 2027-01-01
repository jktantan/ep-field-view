import type { EpFieldViewConfig, FieldViewOptionProps, TextFormItemProps } from './types'

/**
 * 中文：可由 `TextFormItem` prop 覆盖的配置键；新增此类配置时只需补充
 * 本清单与 `DEFAULT_CONFIG`，`mergedConfig` 与 `formatContext` 会自动派生。
 *
 * English: Config keys that `TextFormItem` props can override. Adding such a
 * config key only requires this list and `DEFAULT_CONFIG`; `mergedConfig` and
 * `formatContext` derive the rest.
 */
export const PROP_OVERRIDABLE_CONFIG_KEYS = [
  'emptyText',
  'separator',
  'rangeSeparator',
  'dateFormat',
  'timeFormat',
  'theme',
  'skipValidation',
  'includeAffixes',
  'rateMode',
  'inputTagMode',
  'imageMode',
  'optionProps'
] as const satisfies readonly (keyof EpFieldViewConfig)[]

/**
 * 中文：`PROP_OVERRIDABLE_CONFIG_KEYS` 中键的联合类型。
 *
 * English: Union of keys in `PROP_OVERRIDABLE_CONFIG_KEYS`.
 */
export type PropOverridableConfigKey = (typeof PROP_OVERRIDABLE_CONFIG_KEYS)[number]

/**
 * 中文：只能通过全局配置覆盖的键；prop 覆盖清单与全局清单必须互不重叠。
 *
 * English: Keys overridable only through the global config; the prop and
 * global lists must not overlap.
 */
export const GLOBAL_ONLY_CONFIG_KEYS = [
  'activeText',
  'inactiveText',
  'nowrapInTable'
] as const satisfies readonly Exclude<keyof EpFieldViewConfig, PropOverridableConfigKey>[]

/**
 * 中文：`GLOBAL_ONLY_CONFIG_KEYS` 中键的联合类型。
 *
 * English: Union of keys in `GLOBAL_ONLY_CONFIG_KEYS`.
 */
export type GlobalOnlyConfigKey = (typeof GLOBAL_ONLY_CONFIG_KEYS)[number]

/**
 * 中文：默认的选项字段映射。
 *
 * English: Default option key mapping.
 */
export const DEFAULT_OPTION_PROPS: Required<FieldViewOptionProps> = {
  label: 'label',
  value: 'value',
  children: 'children',
  disabled: 'disabled'
}

/**
 * 中文：组件默认配置。多值分隔符默认 `;`，评分默认显示分数。
 *
 * English: Default component configuration. Multiple values use `;` and rates
 * show the score by default.
 */
export const DEFAULT_CONFIG: EpFieldViewConfig = {
  emptyText: '-',
  separator: ';',
  rangeSeparator: '~',
  dateFormat: '',
  timeFormat: '',
  activeText: '开',
  inactiveText: '关',
  theme: '',
  skipValidation: true,
  nowrapInTable: true,
  optionProps: { ...DEFAULT_OPTION_PROPS },
  includeAffixes: true,
  rateMode: 'text',
  inputTagMode: 'text',
  imageMode: 'text'
}

/**
 * 中文：父链查找使用的 `ElForm` 组件名集合。
 *
 * English: `ElForm` component name set used for parent-chain lookup.
 */
export const EL_FORM_COMPONENT_NAMES: ReadonlySet<string> = new Set(['ElForm'])

/**
 * 中文：判断表单项是否位于表格内时使用的组件名集合。
 *
 * English: Component name set used to detect whether an item is inside a table.
 */
export const TABLE_COMPONENT_NAMES: ReadonlySet<string> = new Set(['ElTable', 'ElTableBody', 'ElTableRow'])

type ExpectTrue<T extends true> = T

/**
 * 中文：编译期约束：`TextFormItemProps` 的配置 prop 必须与
 * `EpFieldViewConfig` 同名键双向一致，避免公开类型漂移。
 *
 * English: Compile-time constraint: config props on `TextFormItemProps` must
 * match the same-named `EpFieldViewConfig` keys in both directions.
 */
export type TextFormItemConfigPropsConstraint = ExpectTrue<
  {
    [K in PropOverridableConfigKey]-?: Exclude<TextFormItemProps[K], undefined>
  } extends {
    [K in PropOverridableConfigKey]-?: EpFieldViewConfig[K]
  }
    ? {
        [K in PropOverridableConfigKey]-?: EpFieldViewConfig[K]
      } extends {
        [K in PropOverridableConfigKey]-?: Exclude<TextFormItemProps[K], undefined>
      }
      ? true
      : false
    : false
>

/**
 * 中文：编译期约束：两份配置键清单必须覆盖 `EpFieldViewConfig` 的全部键。
 *
 * English: Compile-time constraint: the two key lists must cover every
 * `EpFieldViewConfig` key.
 */
export type EpFieldViewConfigKeysConstraint = ExpectTrue<
  Exclude<keyof EpFieldViewConfig, PropOverridableConfigKey | GlobalOnlyConfigKey> extends never ? true : false
>

/**
 * 中文：渲染范围的日期选择器类型。
 *
 * English: Date picker types that render a range.
 */
export const RANGE_DATE_TYPES = new Set(['daterange', 'datetimerange', 'monthrange', 'yearrange', 'quarterrange'])

/**
 * 中文：内置日期格式，与 Element Plus 保持一致。
 *
 * English: Built-in date formats, mirroring Element Plus defaults.
 */
export const DEFAULT_DATE_FORMATS: Record<string, string> = {
  date: 'YYYY-MM-DD',
  dates: 'YYYY-MM-DD',
  week: 'gggg[w]ww',
  year: 'YYYY',
  years: 'YYYY',
  month: 'YYYY-MM',
  months: 'YYYY-MM',
  quarter: 'YYYY-[Q]Q',
  quarters: 'YYYY-[Q]Q',
  datetime: 'YYYY-MM-DD HH:mm:ss',
  monthrange: 'YYYY-MM',
  yearrange: 'YYYY',
  quarterrange: 'YYYY-[Q]Q',
  daterange: 'YYYY-MM-DD',
  datetimerange: 'YYYY-MM-DD HH:mm:ss'
}

/**
 * 中文：默认日期格式。
 *
 * English: Default date format.
 */
export const DEFAULT_DATE_FORMAT = 'YYYY-MM-DD'

/**
 * 中文：默认时间格式。
 *
 * English: Default time format.
 */
export const DEFAULT_TIME_FORMAT = 'HH:mm:ss'
