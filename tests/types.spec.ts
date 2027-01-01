import { describe, expectTypeOf, it } from 'vitest'
import type { ComponentCustomProps, GlobalComponents } from 'vue'
import type { JsonPreview, TextFormItem, TextFormItemProps } from '../src'
import type {
  GLOBAL_ONLY_CONFIG_KEYS,
  PROP_OVERRIDABLE_CONFIG_KEYS,
  EpFieldViewConfigKeysConstraint,
  GlobalOnlyConfigKey,
  PropOverridableConfigKey,
  TextFormItemConfigPropsConstraint
} from '../src/constants'
import type { FormatContext, FormatContextAliasConstraint } from '../src/formatters/types'
import type { EpFieldViewConfig, FieldViewOption, FieldViewOptionProps } from '../src/types'

/**
 * 中文：`app.use(EpFieldView)` 会全局注册组件，主入口必须同时增强
 * `GlobalComponents`，否则 Volar / vue-tsc 会把模板里的 `<TextFormItem>`
 * 当成未知标签。该测试由 `vue-tsc --noEmit` 执行，运行时为空断言。
 *
 * English: `app.use(EpFieldView)` registers the components globally, so the
 * main entry must also augment `GlobalComponents`. Otherwise Volar / vue-tsc
 * reports `<TextFormItem>` in templates as an unknown tag. This test is
 * enforced by `vue-tsc --noEmit`; the runtime assertions are no-ops.
 */
describe('global component types', () => {
  it('declares TextFormItem and JsonPreview for template type checking', () => {
    expectTypeOf<GlobalComponents['TextFormItem']>().toEqualTypeOf<typeof TextFormItem>()
    expectTypeOf<GlobalComponents['JsonPreview']>().toEqualTypeOf<typeof JsonPreview>()
  })
})

/**
 * 中文：`el-form` 的 `text` 是本项目的扩展属性，Element Plus 并未声明它。
 * 主入口通过 `ComponentCustomProps` 补充类型声明，模板里的 `<el-form
 * :text>` 才能获得提示与检查。该测试由 `vue-tsc --noEmit` 执行，运行时为
 * 空断言。
 *
 * English: `text` on `el-form` is this package's extension attribute and is not
 * declared by Element Plus. The main entry declares it through
 * `ComponentCustomProps` so `<el-form :text>` gets completion and type
 * checking. This test is enforced by `vue-tsc --noEmit`; the runtime assertion
 * is a no-op.
 */
describe('el-form text attribute', () => {
  it('declares text for template type checking', () => {
    expectTypeOf<ComponentCustomProps['text']>().toEqualTypeOf<boolean | 'true' | 'false' | undefined>()
  })
})

/**
 * 中文：`TextFormItem` 转发 `ElFormItem` 的属性，类型上必须同样可见，
 * 否则开启 `strictTemplates` 后 `<TextFormItem label="…">` 会报未知属性。
 *
 * English: `TextFormItem` forwards `ElFormItem` props, so the types must
 * expose them too. Otherwise `<TextFormItem label="...">` fails with
 * `strictTemplates`.
 */
describe('TextFormItem props', () => {
  it('includes forwarded el-form-item props', () => {
    expectTypeOf<TextFormItemProps['prop']>().toEqualTypeOf<string | string[] | undefined>()
    expectTypeOf<TextFormItemProps['label']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<TextFormItemProps['labelWidth']>().toEqualTypeOf<string | number | undefined>()
    expectTypeOf<TextFormItemProps['required']>().toEqualTypeOf<boolean | undefined>()
    expectTypeOf<TextFormItemProps['showMessage']>().toEqualTypeOf<boolean | undefined>()
    expectTypeOf<TextFormItemProps['size']>().toEqualTypeOf<'default' | 'large' | 'small' | '' | undefined>()
  })
})

/**
 * 中文：配置键清单必须覆盖 `EpFieldViewConfig` 的全部键，prop 覆盖清单与
 * 全局清单互不重叠；`TextFormItemProps` 的配置 prop 与配置字段双向一致。
 * 这些断言由 `vue-tsc --noEmit` 强制执行，运行时为空断言。
 *
 * English: The config key lists must cover every `EpFieldViewConfig` key with
 * disjoint prop and global lists; config props on `TextFormItemProps` must
 * match the config fields in both directions. These assertions are enforced by
 * `vue-tsc --noEmit`; the runtime assertions are no-ops.
 */
describe('config key lists', () => {
  it('covers EpFieldViewConfig with disjoint prop and global lists', () => {
    expectTypeOf<EpFieldViewConfigKeysConstraint>().toEqualTypeOf<true>()
    expectTypeOf<TextFormItemConfigPropsConstraint>().toEqualTypeOf<true>()
    expectTypeOf<
      Exclude<keyof EpFieldViewConfig, PropOverridableConfigKey | GlobalOnlyConfigKey>
    >().toEqualTypeOf<never>()
    expectTypeOf<Extract<PropOverridableConfigKey, GlobalOnlyConfigKey>>().toEqualTypeOf<never>()
    expectTypeOf<(typeof PROP_OVERRIDABLE_CONFIG_KEYS)[number]>().toEqualTypeOf<PropOverridableConfigKey>()
    expectTypeOf<(typeof GLOBAL_ONLY_CONFIG_KEYS)[number]>().toEqualTypeOf<GlobalOnlyConfigKey>()
    expectTypeOf<PropOverridableConfigKey>().toEqualTypeOf<
      | 'emptyText'
      | 'separator'
      | 'rangeSeparator'
      | 'dateFormat'
      | 'timeFormat'
      | 'theme'
      | 'skipValidation'
      | 'includeAffixes'
      | 'rateMode'
      | 'inputTagMode'
      | 'imageMode'
      | 'optionProps'
    >()
    expectTypeOf<GlobalOnlyConfigKey>().toEqualTypeOf<'activeText' | 'inactiveText' | 'nowrapInTable'>()
  })

  it('keeps TextFormItem config props aligned with EpFieldViewConfig', () => {
    expectTypeOf<Pick<TextFormItemProps, PropOverridableConfigKey>>().toEqualTypeOf<
      Partial<Pick<EpFieldViewConfig, PropOverridableConfigKey>>
    >()
  })
})

/**
 * 中文：`FormatContext` 的扁平配置字段保留为兼容别名，并与
 * `EpFieldViewConfig` 同名键保持同步；`optionProps` 保持补齐后的完整映射。
 * 该断言由 `vue-tsc --noEmit` 强制执行，运行时为空断言。
 *
 * English: Flat config fields on `FormatContext` stay as compatibility aliases
 * in sync with the same-named `EpFieldViewConfig` keys; `optionProps` keeps the
 * complete mapping with defaults filled. This assertion is enforced by
 * `vue-tsc --noEmit`; the runtime assertion is a no-op.
 */
describe('FormatContext compatibility', () => {
  it('keeps flat config aliases and optionProps constraints', () => {
    expectTypeOf<FormatContextAliasConstraint>().toEqualTypeOf<true>()
    expectTypeOf<FormatContext['config']>().toEqualTypeOf<EpFieldViewConfig>()
    expectTypeOf<FormatContext['options']>().toEqualTypeOf<FieldViewOption[] | undefined>()
    expectTypeOf<FormatContext['optionProps']>().toEqualTypeOf<Required<FieldViewOptionProps>>()
    type AliasKey = Exclude<keyof FormatContext, 'config' | 'options'>
    expectTypeOf<AliasKey>().toEqualTypeOf<
      | 'separator'
      | 'rangeSeparator'
      | 'dateFormat'
      | 'timeFormat'
      | 'optionProps'
      | 'includeAffixes'
      | 'rateMode'
      | 'inputTagMode'
      | 'imageMode'
    >()
    expectTypeOf<Pick<FormatContext, Exclude<AliasKey, 'optionProps'>>>().toEqualTypeOf<
      Pick<EpFieldViewConfig, Exclude<AliasKey, 'optionProps'>>
    >()
  })
})
