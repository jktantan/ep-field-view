# ep-field-view 代码优化与简化审查报告

> 审查日期：2027-01-01  
> 审查基线：分支 `main`，`HEAD` `86c95b2`（`chore: release v0.5.2`）  
> 审查范围：`src/components/TextFormItem.vue`、`src/components/JsonPreview.vue`、`src/formatters/`、`src/utils/`、`src/presets.ts`、`src/config.ts`、`src/constants.ts`、`src/types.ts`、`src/index.ts`、`src/nuxt.ts`、`src/nuxt-styles.ts`、构建/发布/包配置，以及 `tests/` 与当前覆盖率报告。  
> 约束：本报告为唯一新增文件；未修改任何产品源码、测试、构建配置或现有文件。
>
> 实施更新（2027-01-01）：F1–F6、F8–F12 已由后续任务实施并通过独立验证，F7 保持原“已解决”说明。下文保留审查当时的基线、发现、证据、风险与验证建议；新增的实施状态、任务/测试证据与残余风险分别见第 2 节“实施状态速览”、各 F 条目的“实施状态”块与第 9 节。

## 1. 基线与审查方法

- **工作树状态（审查开始与结束时复核）**：`HEAD` 为 `86c95b2`；已有未提交改动仅 `.gitignore`、`developer/README.md`、`package.json`、`pnpm-lock.yaml`，另有未跟踪的 `.agent-teams/`。`src/`、`tests/` 与构建配置相对 `HEAD` 无改动；`package.json` 的既有改动为依赖版本升级（含 `dayjs` 升至 `^1.11.23`），不是本次审查产生的修改。
- **静态分析**：逐文件阅读上述源码与测试；用 codegraph 核对调用关系（索引状态：52 个文件、318 个符号、1185 条边、`stale_file_count: 0`）。
- **动态验证**：运行 `pnpm test:coverage -- --reporter=dot`，现有 6 个单测文件、119 个用例全部通过；据此生成新的 v8 覆盖率（`coverage/coverage-final.json`，时间戳 2027-01-01 17:50）。
- **运行时探针**：在 Node `v24.15` 下用 jsdom + `@vue/test-utils` 挂载仓库现有 `dist/index.mjs`（2026-10-31 构建，`0.5.2`）；对涉及行逐段核对源码，确认所引位置的算法与源码一致。另以 Node 直接导入 `src/utils/value.ts` 复现通用文本转换问题。
- **打包检查**：`npm pack --dry-run --json`（包 `ep-field-view@0.5.2`，tarball 44,262 B，解包 142,045 B，39 个文件）。
- **未执行项**：未运行 `pnpm build`（会重写 `dist/`，且本次为只读审查）；发布/构建类建议的最终验证由对应实施任务执行。

基线覆盖率（v8；Statements / Branches）：全仓库 89.95% / 83.67%；`src/` 82.81% / 81.10%。后文的覆盖率盲区均取自本次 `coverage-final.json` 的未覆盖语句与分支。

## 2. 结论速览

| 编号 | 优先级 | 主题                                                                                             | 关键位置                                                                                                  | 是否建议实施                    |
| ---- | ------ | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------- |
| F1   | P1     | 显式 `options` 与内置格式化器脱节，且重复解析选项                                                | `src/components/TextFormItem.vue:4,318-350,360-364`；`src/formatters/select.ts:14-45`                     | 建议                            |
| F2   | P1     | `JsonPreview` 对数组 / Map / Set 循环引用栈溢出                                                  | `src/components/JsonPreview.vue:67-92`                                                                    | 建议                            |
| F3   | P1     | `toText` / `formatGeneric` 对 BigInt、循环引用对象、无效 Date 抛错                               | `src/utils/value.ts:78-87`；`src/formatters/shared.ts:13-25`                                              | 建议                            |
| F4   | P2     | 选项收集两套递归重复；`optionProps`、`disabled` 读取为无效代码                                   | `src/formatters/options.ts:34-40,49,64-107,109-117`                                                       | 建议                            |
| F5   | P2     | 配置字段在 6 处重复维护（11 个 setting、mergedConfig、FormatContext、Props 类型等）              | `src/components/TextFormItem.vue:162-217,322-333`；`src/types.ts:98-341`；`src/formatters/types.ts:10-21` | 建议，分阶段                    |
| F6   | P2     | 字典格式化每次线性查找，数组值退化为 O(n×m)                                                      | `src/presets.ts:363-402`                                                                                  | 建议（有大型字典/多字段时优先） |
| F7   | P2     | 发布时同一套 check/build/docs 被 `before:init` 与 `prepublishOnly` 执行两遍，`typecheck` 达 4 遍 | `.release-it.json:18-20`；`package.json:67,81,87`                                                         | 建议与发布流程改造协同          |
| F8   | P2     | 覆盖盲区：`src/nuxt.ts` 运行时 0%；多个格式化器边界与可视化性能基准未执行                        | `src/nuxt.ts:74-143`；`tests/visual/long-form.spec.ts:10-12` 等                                           | 建议                            |
| F9   | P3     | 父组件查找 / 命名插槽辅助函数重复，`findParentComponentName` 无生产调用者                        | `src/components/TextFormItem.vue:219-228,256-267`；`src/utils/vnode.ts:93-148,213-225`                    | 可选清理                        |
| F10  | P3     | 日期 / 时间格式化逻辑多处重复                                                                    | `src/formatters/date-time.ts:32-78`；`src/presets.ts:269-282`                                             | 可选简化                        |
| F11  | P3     | select 文本格式化与富内容解析重复准备和查找 label                                                | `src/formatters/select.ts:14-72`                                                                          | 可选简化                        |
| F12  | P3     | 构建/打包小项：Nuxt 入口多余 external；`copyDtsFiles` 带入发布无用的 `dist/env.d.ts`             | `vite.nuxt.config.ts:26`；`vite.config.ts:9-14`                                                           | 可选清理                        |

### 实施状态速览（2027-01-01 更新）

| 编号 | 实施任务                           | 实施状态                                    | 主要测试 / 验证证据                                                                                                                                                                                      | 残余风险 / 观察                                                                                                                                                                            |
| ---- | ---------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1   | t7                                 | 已实施，独立验证 PASS                       | `tests/options.spec.ts` 6 例并扩充 `tests/TextFormItem.spec.ts`；最终 11 文件 240 例通过；t14 探针确认 select / radioGroup / segmented 的显式 options、插槽回退与 `[]` 优先级                            | `cascader.ts` / `transfer.ts` 仍不读取显式 `options`（保留原边界）                                                                                                                         |
| F2   | t8                                 | 已实施，独立验证 PASS                       | `src/utils/serialization.ts` 共享 `toSerializable`；`tests/JsonPreview.spec.ts`、`tests/serialization.spec.ts`；t14 环 / 共享引用探针                                                                    | 共享非环引用仍完整展开（既有语义，不改）                                                                                                                                                   |
| F3   | t8                                 | 已实施，独立验证 PASS                       | 共享 `safeStringify` 保留 `JSON.stringify` 快速路径与异常回退；`toText` / `formatGeneric` 统一处理 BigInt、循环对象与无效 Date；serialization / utils / TextFormItem 用例与 t14 探针                     | 仅修正此前抛错输入；正常输出保持不变                                                                                                                                                       |
| F4   | t7                                 | 已实施，独立验证 PASS                       | `walkOptionVNodes` 单一遍历；删除 `optionProps` 死参数与 `disabled` 读取；`tests/options.spec.ts` 与 TextFormItem 用例                                                                                   | `normalizeOptionList` / `flattenTreeOptions` 的分组与树展开差异保留，未强行合并                                                                                                            |
| F5   | t9                                 | 已实施，独立验证 PASS                       | `constants.ts` 配置键清单 + `as const satisfies`；`mergedConfig` 按清单派生；`FormatContext` 用 `Pick` 约束；表驱动三层配置与响应性测试                                                                  | `TextFormItemProps` 仍手写配置 prop；`FormatContext` 扁平兼容字段保留（分阶段兼容）                                                                                                        |
| F6   | t10                                | 已实施，独立验证 PASS                       | `presets.ts` 预建 `DictionaryIndex`（`stringLabels` / `identityLabels`）；首匹配语义等价；t14 探针 1 万条查找零次 `Array.prototype.find`；`tests/presets.spec.ts`                                        | 索引内存随字典条目数线性增长                                                                                                                                                               |
| F7   | 发布流程改造（t1/t2/t5），本次未改 | 已解决（原说明与基线保留）                  | t14 复核 `node --test scripts/release-gates.test.mjs` 17/17；workflow / scripts / docs 保持                                                                                                              | `before:init` 与 CI 发布 job 各运行一次 check / build，仍有 2 次 `vue-tsc` 的轻度重复（低优先非阻塞）                                                                                      |
| F8   | t12、t13                           | 已实施，独立验证 PASS（性能基准为显式命令） | `test:visual:perf` 通过：中位数 58.3 / 59.1ms；`tests/nuxt-runtime.spec.ts` 6 例、`tests/formatters-boundaries.spec.ts` 30 例；覆盖率 99.59 / 99.27 / 100 / 99.74；`performance-benchmark.md`            | 默认 `test:visual` 的 3 个既有快照对比在本机共享工作区因渲染高度差异失败（2432 vs 2943），与 F8 无关且未更新快照；性能基准未接入 CI 默认门禁；本机以已有 Chromium headless shell 1247 实测 |
| F9   | t9                                 | 已实施，独立验证 PASS                       | `vnode.ts` 提取 `findParentComponent` / `resolveNamedSlot`，保留 `findParentComponentName` 导出；TextFormItem 复用并将表格 / 表单组件名 Set 提升为模块常量；匿名 `__name`、命名插槽抛错、表格内行为测试  | `findParentComponentName` 保留为兼容导出但无生产调用者；两个 helper 的异常回退差异（`undefined` vs `''`）保留                                                                              |
| F10  | t10                                | 已实施，独立验证 PASS                       | `utils/date.ts` 提取 `formatTimestampInput` / `formatWithDayjs`；`date-time.ts` 与 `presets.ts` 复用；`tests/date-time.spec.ts` 与 presets 边界用例；t14 矩阵探针                                        | 各入口规则差异（time 的 `HH:mm` 短路、`dateFormatter` 的空值过滤与数组拼接）保留为薄封装                                                                                                   |
| F11  | t7                                 | 已实施，独立验证 PASS                       | `select.ts` 抽取 `resolveSelectState` / `resolveSelectLabel`；`tests/options.spec.ts` 与 TextFormItem 用例；t14 探针确认 select 优先级                                                                   | 文本路径 `custom` 回退与富内容路径直接返回插槽的差异保留；`#label` 的 `index` 保持原数组下标                                                                                               |
| F12  | t11                                | 已实施，独立验证 PASS                       | `external` 精简为 `['@nuxt/kit']`；`copyDtsFiles: false`；build 通过；`dist/env.d.ts` 不存在，`index.d.ts` / `nuxt.d.ts` / `.vue.d.ts` 完整；pack entryCount=39（35 个 dist 产物）且不含 `dist/env.d.ts` | `./dist/*` 深层导入若依赖 `dist/env.d.ts` 将不再提供（仅声明引用）；未来 `src/` 新增需发布的 `.d.ts` 须重新调整配置；未单独建立消费端 TypeScript smoke 项目                                |

说明：`npm pack --dry-run --json` 的 entryCount 在 t11 完成时为 38；后续 t8 新增 `src/utils/serialization.ts` 的声明产物后，t14 最终验证为 39（LICENSE / NOTICE / README / package.json + 35 个 dist 产物），仍不含 `dist/env.d.ts`。

## 3. P1 发现（建议优先修复）

### F1 TextFormItem 的显式 `options` 未进入内置格式化器，且同一渲染路径重复解析选项

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t7 实施（与 F4 / F11 同批）。`FormatContext` 新增可选 `options?: FieldViewOption[]`；`TextFormItem` 的 `formatContext` 与自定义 formatter 上下文均携带 `options: resolvedOptions.value`，内置 select / choice / segmented 统一使用 `context.options ?? extractOptions(vnode, context.optionProps)`；`extractOptions` 公开签名不变。新增 `tests/options.spec.ts`（6 例）并扩充 `tests/TextFormItem.spec.ts`，覆盖显式 `options`、显式空数组优先、插槽回退、text 插槽 / 自定义 formatter / 内置显示一致性；t14 独立探针验证 select / radioGroup / segmented 的插槽、显式 `options` 与 `[]` 优先级，最终全量 11 文件 240 例通过。**残余风险**：`cascader.ts` / `transfer.ts` 仍只读取 VNode 自身结构，显式 `options` 不对其生效（保留原建议第 4 条的边界，需另行设计）；`options` 为可选字段，外部直接调用 `formatFieldValue` 不传时保持原路径。

- **文件与行号**：`src/components/TextFormItem.vue:4,318-320,322-333,335-350,360-364`；`src/formatters/select.ts:14-23,31-45`；`src/formatters/choice.ts:14-16,23-31`；`src/formatters/segmented.ts:11-13`；`src/formatters/index.ts:105-111`；`src/formatters/options.ts:28-51`。
- **现状与证据**：
  - `TextFormItem.vue:318-320` 的 `resolvedOptions` 计算为 `props.options ? props.options : extractOptions(formVNode.value, optionProps.value)`；它只被模板第 4 行的 `text` 插槽作用域、自定义 `formatter` 上下文（340-347 行）和 `defineExpose`（443-449 行）使用。
  - 无自定义 `formatter` 时，`displayText`（335-350 行）调用 `formatFieldValue(value, formVNode, formatContext)`；`formatContext`（322-333 行）没有 `options` 字段，`formatSelect`（14-23 行）和 `resolveSelectDisplay`（31-45 行）再次调用 `extractOptions(vnode, context.optionProps)`。`formatOptionGroup`、`formatCheckbox`、`formatSegmented` 同样直接读 `vnode` 上的选项。结果是：**显式 `options` prop 对 text 插槽和自定义 formatter 生效，对内置格式化结果不生效**。
  - 文档明确承诺该用法：`docs/guide/value-resolution.md:182-196` 示例为 `<TextFormItem prop="ownerId" :options="users" :option-props="{ label: 'name', value: 'id' }" />` 并内嵌 `el-select`；`docs/components/text-form-item.md:34` 将 `options` 描述为“显式选项，绕过插槽解析”。
  - **运行时复现**（挂载现有 `dist/index.mjs`，源码逻辑一致）：`text: true, value: 1, options: [{ label: '甲', value: 1 }]`，默认插槽为 `h(ElSelect, { modelValue: 1 })`（无自身 options、无 `el-option`），`.ep-field-view__content` 文本为 `1` 而不是 `甲`；同一场景把 `options: [{ label: '乙', value: 1 }]` 放到 `ElSelect` 自身，文本为 `乙`。
  - **重复解析证据**：codegraph 显示 `extractOptions`（`src/formatters/options.ts:28`）有 6 个生产调用点：`TextFormItem.vue:319`、`choice.ts:15`、`choice.ts:29`、`segmented.ts:12`、`select.ts:15`、`select.ts:32`。在 `TextFormItem` 文本模式下，`resolvedOptions` 已提取一次；模板第 4 行每次渲染都会求值该插槽作用域表达式。随后 `displayText` 或 `customContent` 中的内置格式化器/富内容解析器会再次 `extractOptions`。对 `el-select` 文本/富内容路径，同一次渲染可发生 2～3 次选项收集与 VNode 树遍历。
  - **测试缺口**：`tests/TextFormItem.spec.ts` 没有任何直接向 `TextFormItem` 传 `options` prop 的测试；唯一相关的 `formatter` 测试（约 761 行）断言 `context.options` 长度为 0（走插槽提取），未覆盖显式 `options`。覆盖率中 `TextFormItem.vue:319` 的 `props.options` 真分支也未覆盖。
- **建议**：
  1. 让选项来源单一化：在内部 `FormatContext` 增加可选 `options?: FieldViewOption[]`（或给 `formatFieldValue` 增加可选 options 参数）；`TextFormItem` 构造 `formatContext` 时带上 `options: resolvedOptions.value`。
  2. select / choice / segmented 等依赖 `extractOptions` 的内置格式化器统一改为 `context.options ?? extractOptions(vnode, context.optionProps)` 获取选项；`extractOptions` 的公开签名保持不变，未传 `context.options` 的公共调用者（含外部直接调用 `formatFieldValue`）继续走原路径。
  3. `resolvedOptions` 已依赖 `props.options`、`formVNode`（含 `revision`）和 `optionProps`；把 `formatContext` 改为依赖 `resolvedOptions.value` 即可保持响应性，不需要额外缓存或手工失效。
  4. 明确级联选择器 / 穿梭框的边界：`cascader.ts`、`transfer.ts` 读取的是 VNode 自身的 `options`/`data` 结构，不经过 `extractOptions`；本次最小修复不应擅自覆盖它们的私有数据结构，若产品要求显式 `options` 对它们也生效，应另行设计并补文档。
  5. 补充测试：显式 `options` 不带插槽选项时应显示选项 label；显式 `options` 与插槽内组件自身选项同时存在时的优先级；`text` 插槽、自定义 `formatter`、内置显示三者的 `options` 一致；`valueKey` 对象值场景不回归。
- **收益**：修复文档化 API 的实际行为缺陷；消除 TextFormItem 渲染链路中对同一 VNode 选项树的重复提取；让内置显示、text 插槽、自定义 formatter 与 `expose.options` 语义一致。
- **风险 / 兼容性**：`FormatContext` 新增字段是可选扩展，不传时行为不变；不要改动 `extractOptions` 的参数与导出；`resolvedOptions` 可能是用户传入的数组引用，内置格式化器只应读取，不能假设其类型与 VNode 解析结果完全一致；注意 `ElSelect` 的 `valueKey` 与对象值仍由 `findOptionLabel` 处理；`TextFormItem` 当前 `options` prop 的优先级高于组件自身选项，应与文档保持一致。
- **建议优先级**：P1。
- **验证方式**：新增上述单测并使现有 `el-select` 行为测试保持通过；将第 2 节的显式 options 探针改为断言 `甲`（或直接新增 Vitest 用例）；运行 `pnpm test -- tests/TextFormItem.spec.ts tests/utils.spec.ts` 与 `pnpm test:coverage`，确认 `TextFormItem.vue:319` 真分支与 `select.ts` 等调用路径覆盖；最后确认 `formatFieldValue` 在无 `context.options` 时的现有调用测试不变。

### F2 JsonPreview 对数组 / Map / Set 循环引用会栈溢出

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t8 实施。`toSerializable` 抽取到 `src/utils/serialization.ts`，在 Array / Map / Set / 普通对象分支前统一用祖先 `WeakSet<object>` 检测环并返回 `[Circular]`，递归置于 `try` / `finally` 中清理祖先集合，保留 Map 键 `String(key)` 与共享非环引用完整展开语义；`JsonPreview.vue` 改为复用该 helper。`tests/serialization.spec.ts`、`tests/JsonPreview.spec.ts` 与 `tests/formatters-boundaries.spec.ts` 覆盖数组 / Map / Set / 嵌套环与共享引用；t14 独立探针与源码核对一致。**残余风险**：共享非环引用仍完整展开（既有语义，未改为引用去重）；该 helper 现为 `./dist/*` 深层可见产物，行为由测试固定。

- **文件与行号**：`src/components/JsonPreview.vue:55-58,60-65,67-92`；测试 `tests/JsonPreview.spec.ts`。
- **现状与证据**：`toSerializable` 在 67-92 行实现循环检测，但顺序有缺陷：第 72-76 行 `Map`、第 77 行 `Set`、第 78 行 `Array` 三个分支在到达第 84 行 `seen.has(value)` 之前就直接递归；`seen.has/add/delete`（84-90 行）只对普通对象执行。因此普通对象环被替换为 `[Circular]`，而数组自引用、Map 值自引用、Set 自引用不会命中检测。
  - 运行时探针（挂载现有 `dist/index.mjs` 的 `JsonPreview`，`space: 0`）：普通对象环输出 `{"name":"Ada","self":"[Circular]"}`；`const a = []; a.push(a)`、`const m = new Map(); m.set('self', m)`、`const s = new Set(); s.add(s)` 均抛出 `RangeError: Maximum call stack size exceeded`。共享引用但非环的 `{ x: same, y: same }` 正常完整输出 `{"x":{"a":1},"y":{"a":1}}`。
  - 源码第 81-83 行注释明确声明“只记录祖先节点，重复引用仍完整展示，只有真正的环被替换”，当前实现对集合容器不成立。
  - 测试 `tests/JsonPreview.spec.ts` 仅覆盖普通对象循环引用；覆盖率显示 `JsonPreview.vue` 未覆盖语句/分支包括 `toSerializable` 的 null/undefined 返回、function/symbol、无效 Date、字符串 `maxHeight` 以及第 57 行 `?? toText` 回退。
- **建议**：把循环检测提升到所有容器分支之前。可将对象/数组/Map/Set 的统一入口写成：先处理 null、BigInt、function/symbol、Date、非对象标量；对 `Array` / `Map` / `Set` / 普通对象，先执行 `if (seen.has(value)) return '[Circular]'`，`seen.add(value)`，在 `try` 中递归转换，`finally` 中 `seen.delete(value)`。保留共享非环引用完整输出、Map 键 `String(key)` 的现有语义，不顺带改变键碰撞行为。
- **收益**：避免合法但有环的集合值导致组件渲染崩溃；实现与注释、测试意图一致。
- **风险 / 兼容性**：仅改变当前会抛错的输入；正常对象、数组、Map、Set、Date、BigInt 的输出保持不变。`WeakSet<object>` 可接受数组/Map/Set（都是对象）；需注意递归中若出现异常，`finally` 清理 `seen` 以避免脏状态，不过当前转换本身不应抛错。共享引用仍会重复展开，这是既有语义，不要改成引用去重。
- **建议优先级**：P1（渲染崩溃）。
- **验证方式**：在 `tests/JsonPreview.spec.ts` 增加数组环、Map 环、Set 环、嵌套对象内的数组环、共享非环数组/对象用例；用 Vitest 断言输出 `[Circular]` 且不抛错；另运行 `pnpm test tests/JsonPreview.spec.ts` 与全量 `pnpm test`。

### F3 `toText` 与 `formatGeneric` 对 BigInt、循环引用对象（及无效 Date）缺乏保护

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t8 实施。共享 `safeStringify` 保留 `JSON.stringify` 快速路径，仅在抛错时回退到 `toSerializable`（`[Circular]` / BigInt 字符串等）；`toText` 与 `formatGeneric` 的对象分支改为 `getObjectLabel(value) ?? safeStringify(value)`，无效 Date 统一返回 `String(value)`（`Number.isNaN(value.getTime())`）。`tests/utils.spec.ts`、`tests/serialization.spec.ts`、`tests/formatters-boundaries.spec.ts` 覆盖 BigInt、循环对象、无效 Date、普通 / 带 label 对象与 `formatGeneric` 回退；t14 独立探针证实新旧正常输出一致。**残余风险**：仅改变此前抛错的输入；带 `label` / `name` / `title` / `text` 的对象仍优先取标签，普通对象仍为 JSON 字符串；共享引用语义不变。

- **文件与行号**：`src/utils/value.ts:78-87`（`toText`，尤其 81、84、85 行）；`src/formatters/shared.ts:13-25`（`formatGeneric`，尤其 22 行）。
- **现状与证据**：
  - `toText` 对对象走 `getObjectLabel(value) ?? JSON.stringify(value)`（85 行）。`JSON.stringify` 遇到循环引用对象会抛 `TypeError`，遇到对象内部的 `BigInt` 会抛 `TypeError: Do not know how to serialize a BigInt`；第 84 行对 `Date` 直接 `toISOString()`，无效 Date 会抛 `RangeError`，未复用 `JsonPreview` 已有的有效性判断。
  - 运行时复现（Node `v24.15` 直接导入 `src/utils/value.ts`）：`toText({ x: 1, self: <cycle> })` 抛 `TypeError: Converting circular structure to JSON`；`toText({ a: 1n })` 抛 `TypeError: Do not know how to serialize a BigInt`。正常对象无 `label/name/title/text` 时按 JSON 字符串输出。
  - `formatGeneric` 第 22 行使用同样的 `getObjectLabel(value) ?? JSON.stringify(value) ?? toText(value)`，对象值同样会在上述输入下抛错；codegraph 显示 `formatGeneric` 有 15 个调用点（包括 `cascader.ts:27`、`choice.ts:31,69`、`image.ts:18`、`index.ts:107`、`input.ts:14,44`、`segmented.ts:12`、`select.ts:55,70`、`switch.ts:20`、`transfer.ts:15`、`upload.ts:16`）。`toText` 有 21 个调用点（含 `JsonPreview.vue:57`、`presets.ts:277,360,370,399`、`upload.ts:41` 等）。
  - 影响面：表单模型中出现循环对象或 `BigInt` 字段时，`TextFormItem` 的显示或相关 formatter 会在渲染阶段抛错；`JsonPreview` 自己已通过 `toSerializable` 处理了 BigInt/环，但通用文本路径没有。
  - 覆盖率中 `utils/value.ts:86`（最终 `return String(value)`）、`shared.ts:22` 部分分支及多个 NaN/symbol/Date 分支未覆盖。
- **建议**：引入共享的安全序列化 helper（可把 `JsonPreview.vue` 的 `toSerializable` 抽取为内部工具，或提供 `safeStringify`）：对 `toText` / `formatGeneric` 的对象分支先保留快速路径 `JSON.stringify(value)`；捕获异常后回退到带循环占位 `[Circular]`、BigInt 转字符串的安全序列化，保证返回 `string`。Date 分支先判断 `Number.isNaN(value.getTime())`，无效时返回 `String(value)`（与 `JsonPreview.vue:71` 一致）。不要把普通对象的快速路径无条件替换为转换器，以免改变函数/`toJSON` 等既有输出。
- **收益**：消除表单显示链路的运行时崩溃；`toText`、`formatGeneric`、`JsonPreview` 对特殊值的表示保持一致；正常输入零行为变化。
- **风险 / 兼容性**：此前抛错的输入属于行为修正，可接受；此前不抛错的输入应保持原字符串（特别是带 `label/name/title/text` 的对象仍优先取标签，普通对象仍为 `JSON.stringify` 结果）；`toText` 与 `formatGeneric` 并未在 `src/index.ts:27` 作为包根 API 导出，但被多处内部代码与 `./dist/*` 深层导入可能引用，保持函数签名与正常输出兼容；循环检测使用祖先集合，共享非环引用保持完整输出。
- **建议优先级**：P1（渲染崩溃、输入合法）。
- **验证方式**：在 `tests/utils.spec.ts` 增加 `toText({ a: 1n })`、`toText(cycleObj)`、`toText(new Date('invalid'))`、普通对象/带 label 对象的基线断言；在 `tests/TextFormItem.spec.ts` 增加含 BigInt/循环对象的显示用例（`ElSelect` 或通用输入/formatter）；运行 `pnpm test tests/utils.spec.ts tests/TextFormItem.spec.ts` 与全量 `pnpm test`。实施时注意补充 `shared.ts:22` 对应 `formatGeneric` 用例。

## 4. P2 发现（建议排期）

### F4 选项收集存在两套几乎相同的递归实现，并带死参数与未使用字段

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t7 实施。`options.ts` 两套 VNode 递归合并为单一 `walkOptionVNodes(vnodes, visit)`；删除 `collectOptionVNodes` / `collectOptionVNodeList` 的 `optionProps` 死参数以及 `extractOptions` 对 `keys.disabled` 的冗余读取；`extractOptions`、`findOptionVNode` 导出签名保持不变。`tests/options.spec.ts` 与扩充后的 `tests/TextFormItem.spec.ts` 覆盖 Fragment、`el-option-group`、自定义容器、分组 `options` 与树形 `data` 的输出一致性。**残余风险 / 观察**：`normalizeOptionList` 与 `flattenTreeOptions` 的分组 / 树展开差异按原分析保留，未强行合并为一个小 helper；`record` 中的 `disabled` 等额外字段输出不变。

- **文件与行号**：`src/formatters/options.ts:34-40,49,64-107,109-117,119-168`。
- **现状与证据**：
  - `collectOptionVNodes`（64-87 行）与 `collectOptionVNodeList`（89-107 行）都按相同顺序处理 Fragment（`flattenVNodes` 递归）、`OPTION_COMPONENTS`、`OPTION_GROUP_COMPONENTS`（`resolveVNodeChildren` 递归）以及其它带 children 的节点；唯一差异是命中 option 时前者调用 `normalizeOptionVNode` 后 push 规范化结果，后者直接 push 原始 VNode。
  - `collectOptionVNodes` 的 `optionProps: Required<FieldViewOptionProps>` 参数（66 行）一路传递到递归调用与 `normalizeOptionVNode(vnode)`（109-117 行）却从未读取；它只影响 `normalizeOptionList` / `flattenTreeOptions` 的 `options` / `data` 普通对象数组解析。`extractOptions` 第 49 行传入原始 `optionProps` 是死参数，容易让维护者误以为它影响插槽 VNode 解析。
  - `extractOptions` 第 39 行读取 `keys.disabled` 并写入 `keys`，但后续规范化与格式化结果中从未使用 `disabled` 信息；这属于冗余读取（或未完成的设计）。
  - `normalizeOptionList`（119-146 行）与 `flattenTreeOptions`（148-168 行）重复了 null/undefined 跳过、原始值转 `{ label, value }`、记录字段映射（`props.value`/`props.label` 回退 `value`/`label`）等逻辑；两者分组差异是真实需求：前者对无 value 且有 `grouped` 的项展开为组，后者递归 `children` 并 `...record` 保留额外字段，因此不能简单合成一个函数。
  - 覆盖率显示 `options.ts` 未覆盖语句集中在两套递归的 Fragment 分支（71-72、92-93）和 group/其它 children 分支（100-102、104-105），以及规范化边界（122、151）；即当前测试并未保护重复实现的行为一致性。
- **建议**：提取单一 `walkOptionVNodes(vnodes, visit)` 访问器（或给收集函数加 `normalize: boolean` 模式），同时保留 `normalizeOptionVNode` 只在需要选项对象时调用；删除 `collectOptionVNodes` / `collectOptionVNodeList` 的 `optionProps` 参数；移除未使用的 `disabled` 读取，或在有明确需求时将它真正纳入选项模型并补文档/测试（默认建议先删除死代码）。`normalizeOptionList` 与 `flattenTreeOptions` 可抽共享的 `normalizeOptionRecord` 小 helper，同时保留各自分组/树展开差异。
- **收益**：消除约 20-40 行重复递归分支；把“插槽 VNode 不受 `optionProps` 字段映射影响”的隐含事实变成显式接口；降低 F1 改造时漏改两条遍历路径的风险。
- **风险 / 兼容性**：必须保持节点遍历顺序、原始 VNode 返回类型及 `normalizeOptionVNode` 的过滤规则（无 value 的 option 跳过）不变；`flattenTreeOptions` 以 `...record` 保留字段（含 `disabled` 等）是现有输出，不要因删除 `keys.disabled` 而删掉 `record` 字段；删除死参数是内部函数改动，但 `extractOptions`、`findOptionVNode` 导出签名保持不变；分组与树展开的差异需由测试固定。
- **建议优先级**：P2（与 F1 同批实施最划算）。
- **验证方式**：先为现有行为补特征测试（模板中 Fragment/`v-for`、`el-option-group` 嵌套、自定义容器组件、`options` 数组带分组、`data` 树），再重构并确认输出完全一致；运行 `pnpm test tests/utils.spec.ts tests/TextFormItem.spec.ts`，检查 coverage 中 `options.ts:71-72,92-93,100-105` 转为已覆盖。

### F5 配置字段在运行时与类型层多处重复维护

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t9 实施。`constants.ts` 新增 `PROP_OVERRIDABLE_CONFIG_KEYS`（12 项）与 `GLOBAL_ONLY_CONFIG_KEYS`（3 项），以 `as const satisfies` 及类型断言约束键集合；`TextFormItem.vue` 删除 `setting` 与 11 个配置 `computed`，`mergedConfig` 按清单派生并保留 explicit undefined / global / default 三级语义与响应性；`formatContext` 已基于 `mergedConfig`；`FormatContext` 的扁平兼容字段通过 `Pick<EpFieldViewConfig, FormatConfigAliasKey>` 约束，`TextFormItemProps` 形状未变。新增表驱动配置分层、响应性回归测试。**残余风险**：按原分阶段建议，`TextFormItemProps` 仍手写配置 prop、`FormatContext` 仍保留扁平兼容别名（未改为仅嵌套 `config`，避免公开 / 深层类型破坏性变更）；`src/types.ts` 类型层仍需与配置键清单同步维护（由 `satisfies` 与类型断言在编译期保护）。

- **文件与行号**：`src/components/TextFormItem.vue:162-180,202-217,322-333`；`src/formatters/types.ts:10-21`；`src/types.ts:98-192,210-341`；`src/config.ts:19-28`；`src/constants.ts:21-37`。
- **现状与证据**：
  - `TextFormItem.vue:162-168` 的 `setting(key, override)` 统一计算 11 个配置项；170-180 行逐个声明 11 个 `computed`；202-217 行的 `mergedConfig` 在展开 `DEFAULT_CONFIG`/`globalConfig` 后又把同一批字段逐个写回；322-333 行的 `formatContext` 再把其中 9 项与 `config` 一起打包。新增一个表单配置项至少需要同步修改：`DEFAULT_CONFIG`（constants）、`EpFieldViewConfig`（types）、`TextFormItemProps`（types）、11 个 setting、`mergedConfig` 写回列表、`formatContext` 以及实际 formatter。
  - `src/formatters/types.ts:10-21` 的 `FormatContext` 同时含 `config: EpFieldViewConfig` 与 `separator`、`rangeSeparator`、`dateFormat`、`timeFormat`、`optionProps`、`includeAffixes`、`rateMode`、`inputTagMode`、`imageMode` 9 个重复字段；`src/types.ts:210-341` 的 `TextFormItemProps` 又重复声明 `emptyText`、`separator`、`rangeSeparator`、`dateFormat`、`timeFormat`、`includeAffixes`、`rateMode`、`inputTagMode`、`imageMode`、`theme` 等配置 prop。
  - 这是结构性维护风险，不是单点 bug；`types.ts` 与 constants 无运行时测试可发现遗漏，只有类型检查与 formatter 单测间接保护。
- **建议**（分阶段，不建议一次破坏公开类型）：
  1. 先做运行时去重：在 `types.ts` 或 `constants.ts` 定义 `as const satisfies readonly (keyof EpFieldViewConfig)[]` 的配置键清单（区分 11 个可由 prop 覆盖的键与 `activeText`/`inactiveText` 等仅全局键）；用该清单生成/驱动 `mergedConfig` 的 prop 覆盖，避免手写 11 个 setting 与写回列表；`formatContext` 改为基于已合并的 `mergedConfig` 派生，减少复制。
  2. 类型层保留 `FormatContext` 现有字段作为兼容别名（或让 `FormatContext` 的重复字段通过一个 `Pick<EpFieldViewConfig, ...>` 类型别名约束），先加 `satisfies` 断言保证键清单与 `EpFieldViewConfig` 同步；`TextFormItemProps` 可评估使用 `Partial<Pick<EpFieldViewConfig, ...>>` 交叉类型，但注意它当前是 `interface` 且被公开导出，改成 type alias 可能影响声明合并，建议等到主版本或仅加静态约束。
  3. 若要长期去掉 `FormatContext` 重复字段，新增访问器/兼容 getter 或保留过渡期字段并标注 deprecated，避免直接删除破坏内部与深层导入使用者。
- **收益**：新增配置项只需改类型/默认值与消费 formatter，减少漏同步；消除 setting 与 mergedConfig 的重复逻辑；运行时读取集中，便于审计默认值回退（包括显式 `undefined` 的覆盖语义）。
- **风险 / 兼容性**：`setting` 当前语义是 `override !== undefined` 才用 prop，否则 `globalConfig[key] ?? DEFAULT_CONFIG[key]`；用清单循环时必须保留“显式 `undefined` 不使用”的语义，不能简单用 `??` 把 prop 优先级改变；`props` 上的配置与 `globalConfig` 都是响应式来源，循环读取键必须发生在 `computed` 内以保持依赖收集；`FormatContext` 与 `TextFormItemProps` 属于公开/深层可见类型，第一阶段不要改变字段名与可选性。
- **建议优先级**：P2。
- **验证方式**：为 11 个配置项逐个增加/保留 prop 覆盖、全局配置覆盖、默认值三层测试（或表驱动用例），验证 `explicit undefined` 回退到全局值/默认值；运行 `pnpm typecheck`；对 `src/types.ts` 的 `satisfies` 冲突做编译期负向检查（临时删除字段验证能报错）；覆盖 `TextFormItem.vue:167` 未覆盖分支。

### F6 字典格式化每次线性查找，数组值退化为 O(n×m)

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t10 实施。`src/presets.ts` 在字典格式化工厂中预建 `DictionaryIndex`：非对象值以 `String(value)` 写入 `stringLabels`（先插入者优先，不覆盖已有键），对象与 `null` / `undefined` 以身份写入 `identityLabels`；`resolveDictionaryText` 按输入类型 O(1) 查找，保持与 `entries.find` 相同的首匹配、跨类型字符串匹配（`1` 与 `'1'`）与对象引用语义。`tests/presets.spec.ts` 新增重复键优先级、跨类型、对象身份、nullish 与数组多选断言；t14 独立探针在 1 万条字典上确认零次 `Array.prototype.find` 且结果与旧行为一致。**残余风险**：索引内存随字典条目数线性增长，当前无性能回归证据。

- **文件与行号**：`src/presets.ts:303-317,363-402`。
- **现状与证据**：`dictFormatter` 在工厂创建时调用 `normalizeDictionary` 生成 `entries: { value, label }[]`（363-391 行）；每次调用返回的 formatter，`resolveDictionaryText`（393-402 行）都对单个值执行 `entries.find((item) => isSameValue(item.value, value))`（395 行）。若传入数组，`dictFormatter` 对每个元素调用一次（303-317 行），整体为 O(数组长度 × 字典条目数)；表单中多处字段共用大字典或值为多选数组时会放大。
  - `isSameValue`（`src/utils/value.ts:52-57`）语义需保留：`Object.is` 相等；任一为 `null`/`undefined` 则仅严格相等；任一为对象则仅同引用；其余按 `String(left) === String(right)` 比较（因此 `1` 与 `'1'` 匹配）。普通 `Map` 直接查找不能完整保留跨类型字符串匹配与对象引用语义。
  - 当前测试 `tests/presets.spec.ts` 覆盖了数组、fallback 与数字字符串匹配等常规路径，但未针对大字典做性能断言。
- **建议**：在 `normalizeDictionary` 返回结构中预建查找索引：对非 nullish 的原始值条目构建 `Map<string, entry>`（以 `String(entry.value)` 为键，**先插入者优先，不覆盖已有键**），对对象/null/undefined 条目用身份 `Map`（对象同引用、`null`/`undefined` 各自键）保存；解析时按输入类型选择 string 索引或身份索引，保持与 `find` 相同的“第一个匹配项”顺序。保留 `entries` 仅用于需要的地方或直接移除。也可以先将 `entries` 保留并仅加速常用原始值路径，但必须确保命中结果与当前 `find` 一致。
- **收益**：单值查找从 O(n) 降为 O(1)，数组值从 O(n×m) 降为 O(m)；对大型字典/多选字段收益明显，同时保持 API 不变。
- **风险 / 兼容性**：重点防止索引改变匹配优先级：现有 `find` 按 `entries` 顺序返回首个匹配，若同一字典同时含 `1` 与 `'1'`，结果取决于插入顺序；构建索引时不能覆盖已存在键。对象值只能按引用匹配，不能错误地 JSON 字符串化后匹配；`NaN`、`-0/+0`、Symbol、BigInt 等 `isSameValue` 边界建议用表驱动测试锁定。
- **建议优先级**：P2；若实际使用中字典很小可排在 P3，但代码复杂度低，建议与 preset 测试一起完成。
- **验证方式**：在 `tests/presets.spec.ts` 增加重复字符串键/数字键优先级、`1` 与 `'1'`、对象同引用与非同引用、`null`/`undefined`、数组多选值的断言；可用同输入对比新旧 `resolveDictionaryText` 结果；如关注性能，再补一个 1 万条字典的基准（非阻塞单测）。

### F7 发布门禁重复执行：`before:init` 与 `prepublishOnly` 跑同一套检查（已通过发布流程改造解决，当前不再成立）

> **当前状态（已通过发布流程改造解决，当前不再成立）**：本次发布流程改造后，`.release-it.json:17-19` 已为 `npm.publish: false`，本地 `pnpm release` 不再调用 `npm publish`，只创建 GitHub Release；`package.json:87` 的 `prepublishOnly` 已改为 `node scripts/refuse-local-publish.mjs`，本地或 `release-it` 直接执行 `npm publish` 会被该守卫以退出码 1 拒绝。npmjs 发布仅由正式 GitHub Release（`published` 且非 draft/prerelease，tag 引用，`.github/workflows/npm-publish.yml:5-7,20-25`）触发，工作流依次执行 `pnpm check`、`pnpm build`、`pnpm docs:build`（83-90 行），最后以 `npm publish --access public --provenance --ignore-scripts` 发布（102 行），使用 `NPM_TOKEN` 认证与 provenance，不会触发 `prepublishOnly`。因此原“`before:init` 与 `prepublishOnly` 重复执行 check/build/docs、`vue-tsc` 共 4 遍”的现状已不存在；以下原发现（含现状与证据、建议、收益、风险与验证方式）仅作为改造前基线保留，不应视为当前待办。
>
> **残余观察**：当前本地 `.release-it.json:20-22` 的 `before:init` 与 CI 发布 job 都仍先后运行 `pnpm check` 和 `pnpm build`，而两者各包含一次 `typecheck`（`package.json:67,81`），因此仍有 2 次 `vue-tsc` 的轻度重复；这与原 F7 的 `prepublishOnly` 双跑不是同一问题，属低优先优化，不影响发布正确性。

- **文件与行号**：`.release-it.json:15-20`；`package.json:67,81,87-88`；`vite.config.ts:31-47`。
- **现状与证据**：`.release-it.json:18-20` 的 `hooks.before:init` 依次执行 `pnpm check`、`pnpm build`、`pnpm docs:build`；`npm.publish: true`（15-17 行）在 `release-it` 执行 `npm publish` 时会触发 `package.json:87` 的 `prepublishOnly`，再次执行完全相同的 `pnpm run check && pnpm run build && pnpm run docs:build`。此外 `check`（81 行）已包含 `typecheck`，`build`（67 行）又以 `pnpm run typecheck` 开头，因此一次发布中 `vue-tsc` 至少运行 4 遍，格式/ESLint/stylelint/单测各 2 遍，Vite 双入口构建与文档构建各 2 遍。
  - 另注意 `build` 的 `emptyOutDir: true`（`vite.config.ts` 第 30 行）使主构建会清空 `dist/` 后重建，然后 Nuxt 构建写入 `nuxt.mjs`；重复两轮会重复清空/重建，增加发布耗时与失败窗口，而 `.release-it.json` 的 `requireCleanWorkingDir: true` 与门禁本身已提供提交前验证。
- **建议**：与负责发布流程改造的任务协同处理，而不是在本审查中修改：
  1. 若保持本地 `release-it` 发布：把“完整验证/构建”保留在一个时点，评估从 `before:init` 或 `prepublishOnly` 去掉重复项；但需确保 `npm publish` 时 `dist/` 已构建且 tarball 完整。
  2. 若改为仅正式 release 触发的 CI 发布（团队目标方向）：在 CI 的发布 job 中一次性执行 `pnpm check && pnpm build && pnpm docs:build`，随后发布时避免再次触发 `prepublishOnly`（例如评估 `npm publish --ignore-scripts` 或拆分校验脚本并在 CI 配置中显式控制）；`pnpm build` 内已含 `typecheck`，CI 中也不必在 `check` 后再单独 `vue-tsc`。
  3. 不要把“删除门禁”当作简化目标：仓库要求提交/发布前至少运行 `pnpm check && pnpm build && pnpm docs:build`；优化的是重复执行，而不是减少验证内容。
- **收益**：release 耗时显著下降（按命令组成估算，至少省掉一遍 check + 一遍 build + 一遍 docs:build）；降低构建中二次清空 `dist` 造成的不确定性；CI 日志更清晰。
- **风险 / 兼容性**：`prepublishOnly` 是手工 `npm publish` 的最后防线，移除前需确认 CI/发布脚本覆盖同等门禁；`npm publish --ignore-scripts` 会跳过所有生命周期脚本，需确认包内无其它必要脚本；`release-it` 的顺序是 `before:init`（版本 bump 前）→ bump/commit/tag → npm publish，若将唯一构建放在 bump 前，需确认产物体内不依赖版本号（当前 bundle 未见版本注入，但实施任务须验证 `npm pack --dry-run` 与 tarball 内容）；与 npmjs 发布流程任务的 `workflow_dispatch`/正式 release 触发条件一起评审。
- **建议优先级**：P2（与发布任务协同；如果发布任务只增加 CI 而保留现有本地流程，可作为后续优化）。
- **验证方式**：在发布流程任务中记录 dry-run 耗时与命令调用次数；确认 `pnpm check`、`pnpm build`、`pnpm docs:build` 各自只执行一次且构建发生在 `npm pack` 前；检查 `npm pack --dry-run --json` 的 tarball 文件列表、`dist/index.mjs`/`nuxt.mjs` 存在且版本正确；在仅正式 release 触发的条件下验证非正式事件不会发布到 npmjs。

### F8 测试覆盖盲区与性能基准触发条件

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS；性能基准为显式命令）**：任务 t12（基准实现）、t13（测试补齐）实施。默认 `pnpm test:visual` 保留视觉回归并显式 `test.skip` 基准（带原因）；新增 `pnpm test:visual:perf`（`scripts/run-visual-perf.mjs`）自动执行 `build:playground` → 4173 `--strictPort` preview → 就绪探测 → 运行基准 → 成功 / 失败 / 中断均清理进程；基准先双向预热，再各采样 5 次取中位数并保留 `<100ms` 断言，说明见 `developer/development/performance-benchmark.md`（不进 VitePress）。新增 `tests/nuxt-runtime.spec.ts`（6 例，mock `@nuxt/kit` 直接执行 `src/nuxt.ts` setup）与 `tests/formatters-boundaries.spec.ts`（30 例），并扩充 JsonPreview / TextFormItem / presets / serialization / utils 用例；覆盖率由基线 89.95 / 83.67 / 95.81 / 93.19 提升至 99.59 / 99.27 / 100 / 99.74（Stmts / Branch / Funcs / Lines），11 文件 240 例全部通过。t14 复测 `pnpm test:visual:perf` 通过：edit→text 中位数 58.3ms（60.4 / 61.4 / 57.4 / 57.7 / 58.3），text→edit 中位数 59.1ms（72.4 / 68.1 / 55.6 / 57.9 / 59.1），结束后 4173 已释放；t12 另有 70.6 / 72.5ms 与 66.6 / 61.8ms 两次通过。**残余风险 / 观察**：(1) 默认 `pnpm test:visual` 中 3 个既有截图对比在本机共享工作区因渲染高度与基线不同（2432 vs 2943）失败，与 F8 改动无关且未更新快照；t14 未将默认视觉回归纳入验证项，需在干净环境复核 / 更新基线。(2) 性能基准目前是显式命令 / 环境变量触发，不是 CI 默认门禁。(3) 本机 Playwright 1.66.1 所需 Chromium 1260 下载停滞，t12 / t14 使用本机已有 Chromium headless shell 1247 实测，属跨版本回退组合，建议在可正常下载环境复测。(4) 默认测试开发端口改为 5180（`PLAYWRIGHT_DEV_PORT` 可覆盖，`playwright.config.ts:16`），因本机 5173 被占用且 Vite 自动换端口会导致 Playwright 超时；`pnpm dev` 的 5173 行为不变。

- **文件与行号**：`src/nuxt.ts:74-143`；`src/formatters/image.ts` 等（见下表）；`tests/nuxt-styles.spec.ts`；`tests/visual/long-form.spec.ts:10-12`；`playwright.config.ts`；`tests/JsonPreview.spec.ts`；`tests/TextFormItem.spec.ts`。
- **现状与证据**：本次运行 `pnpm test:coverage -- --reporter=dot`：119 个测试全部通过；全仓库 Statements 89.95%、Branches 83.67%，但局部风险集中：`src/nuxt.ts` 运行时覆盖率 0%（`tests/nuxt-styles.spec.ts` 只测试 `src/nuxt-styles.ts` 的组件列表、路径转换与预计算同步，没有任何用例执行 Nuxt module 的 `setup`）；富内容/图像/上传/选项收集等边界分支大量未覆盖。主要数据如下（S/B 为百分比，未覆盖行来自 `coverage-final.json`）：

| 文件                                   | S / B                    | 主要未覆盖语句 / 分支                                                                                                                                                                                   | 建议补充的测试                                                                                                                   |
| -------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/nuxt.ts`                          | 0 / 0                    | `setup` 全部逻辑（77-135 行）：`elementPlusStyles` 开关、样式去重 push、transpile 去重、`addComponent`、`addTypeTemplate`、`addPluginTemplate`、`pluginOptions` 传递                                    | 用 mock `@nuxt/kit` 或提取纯函数测试两条开关路径、重复项去重、模板字符串注入内容；至少保证 `setup` 被直接执行一次                |
| `src/formatters/image.ts`              | 65 / 46.34               | 18、33、58、59、75、80-85、88 行：无源回退、空源判断、`fit`/`zIndex` 透传、`normalizeImageSources` 的 null/数字/对象 `src`/`url`/`name`/`toText` 回退                                                   | 增加纯文本/非 image 模式回退、数字与对象来源、空字符串过滤、`fit`/`zIndex`/懒加载属性断言；富内容断言 `ElImage` props 与元素存在 |
| `src/formatters/upload.ts`             | 60 / 60                  | 16、32-35、39-41、52 行：无文件回退 `formatGeneric`、非数组值（字符串/对象/不支持类型）、`uploadFileText` 的 nullish/string/非对象/无 name+url 回退                                                     | 覆盖 `formatUpload` 与 `uploadFileText` 的各输入形态；数值/布尔文件项、空数组、仅有 `raw.name`、无名称对象                       |
| `src/formatters/choice.ts`             | 70 / 69.77               | 29-31、49-50、76、84、86、87 行：`formatCheckbox` 的 `options` 分支、选项组富内容分隔符与空结果、无匹配 option VNode、`containsElementVNode` 的 Fragment/Text/Comment 分支                              | checkbox 的 options/boolean 标签；选项组富内容元素与纯文本混合；Fragment/Text/Comment 子节点的富内容过滤                         |
| `src/formatters/options.ts`            | 86.36 / 76.92            | 71-72、92-93、100-102、104-105、122、151 行：两套递归的 Fragment/group/其它 children 分支，以及 options/data 分组与树展开边界                                                                           | 模板 `v-for` 生成 Fragment 选项、option-group、嵌套组件、带分组 `options`、树形 `data` 与 `optionProps` 字段映射                 |
| `src/formatters/index.ts`              | 88.89 / 86.36            | 70-72 行：`ElRadio` / `ElRadioButton` / `ElCheckboxButton` 的 `resolveSingleChoiceDisplay` 入口未被直接触发；109-110、126 分支                                                                          | 为 Radio、RadioButton、CheckboxButton 的富内容显示添加元素级断言；覆盖空值/无 vnode 的 resolver 回退                             |
| `src/components/JsonPreview.vue`       | 94.74 / 84.38            | 68、70 行与 57、63、68、70、71 分支：nullish 返回、function/symbol、字符串 `maxHeight`、无效 Date、`?? toText` 回退                                                                                     | 在 F2 环测试之外补充 `space` 字符串、`maxHeight` 字符串、function/symbol 值、无效 Date、空值边界                                 |
| `src/components/TextFormItem.vue`      | 98.37 / 92.37            | 407、420、423 行，分支 17、167、220、257、319、374、407、420、423：额外 slot 转发、`globalConfig` 缺键回退、独立挂载无父表单、无表格父级、`props.options` 真分支、非 VNode 自定义内容、class/style 合并 | 覆盖 F1 的 options prop、额外 slot 转发、无 `ElForm` 独立挂载、表格外挂载、attrs class/style 与多段样式、自定义字符串返回        |
| `src/formatters/date-time.ts`          | 94.87 / 82.14            | 49、74 行及 36-37、40、45、64、67、71、73 分支：非 Date/number/string 输入、`valueFormat` 为 `x`/`X` 与格式化格式相同/不同、无效时间回退、time 输入分支                                                 | 日期与时间各自覆盖 `valueFormat=x/X`、自定义格式、无效字符串、非标准输入及数组范围分隔符                                         |
| `src/formatters/cascader.ts`           | 88.46 / 82.26            | 44、46、95、116、121-122、124-125、127 行：非数组层级/非对象选项、空值 key、对象值 `valueKeyOf` 的 JSON 失败回退与原始值分支                                                                            | 非对象选项、嵌套路径/非嵌套路径、对象值（可序列化与循环）、`emitPath`/多选/重复值                                                |
| `src/formatters/rate.ts`               | 90.91 / 63.64            | 22 行及 20-21 分支：`rateMode: 'rate'` 时从 vnode 复制额外 props（如 `icons`/`void-icon`/`max`）                                                                                                        | 断言自定义图标等 props 透传到禁用 `ElRate`，并覆盖 `modelValue`/`disabled`/事件过滤                                              |
| `src/formatters/input-tag.ts`          | 90 / 66.67               | 24 行与 23 分支：空数组值提前返回                                                                                                                                                                       | 空数组、单值、多值及 `tagType`/`tagEffect` 透传                                                                                  |
| `src/formatters/transfer.ts`           | 93.33 / 87.5             | 21、26 分支/行：非对象 data 项过滤、单值分支                                                                                                                                                            | 混入 null/原始值的 data、单值与数组值、无匹配 label 回退                                                                         |
| `src/formatters/input.ts`、`shared.ts` | 100 / 90.91、100 / 97.67 | `input.ts:33` 格式化函数抛错 catch 回退；`shared.ts:22` 对象 JSON 回退分支                                                                                                                              | formatter 抛错回退；无可读 label 且无法字符串化/自定义 `toJSON` 对象                                                             |
| `src/presets.ts`                       | 92.86 / 88.39            | 325、346、355、359、377、387、394 等：无效 locale 回退、BigInt 数值输入、不支持类型、`fallbackText` 空值、字典数组中的空项、对象字典 null label、空值查字典                                             | 补充表驱动边界；与 F6 的字典索引测试一并覆盖                                                                                     |
| `src/utils/value.ts`                   | 88.24 / 88.24            | 39、54、79、83、84、86 行及分支：NaN 空值、`isSameValue` nullish/对象分支、symbol、Date、最终回退                                                                                                       | 覆盖 `NaN`、`null`/`undefined`、Symbol、Date、函数输入等边界                                                                     |
| `src/utils/vnode.ts`                   | 99.12 / 95               | 21 行（组件 `__name` 回退）与 98/137 槽位异常分支等                                                                                                                                                     | 匿名/仅 `__name` 组件、命名插槽返回异常或非函数的情况                                                                            |

- **性能基准未自动执行**：`tests/visual/long-form.spec.ts:10-12` 用 `(process.env.PLAYWRIGHT_BASE_URL ?? '').includes('4173')` 判断，只有生产预览端口 4173 才运行“200 字段长表单 edit↔text 各 <100ms”的断言；`playwright.config.ts` 默认 `webServer` 启动的是开发服务 5173，因此默认 `pnpm test:visual` 会 `test.skip` 整个性能测试。当前“长表单 100ms”只是有条件的基准，不是 CI 默认门禁。
- `tests/TextFormItem.spec.ts` 虽有 200 字段长表单功能测试（本次运行约 856ms，含挂载等），但不等价于浏览器端生产构建下的切换性能。
- **建议**：
  1. 优先为 `src/nuxt.ts` 补最小运行时测试（可 mock `@nuxt/kit` 的 `defineNuxtModule` 或导出可注入的 setup helper），这是发布/集成风险最高的 0% 文件；
  2. 按上表优先补 `image.ts`、`upload.ts`、`choice.ts`、`options.ts` 的边界测试（这些也是 F1/F4 重构的安全网）；`JsonPreview` 与 `TextFormItem` 的补充用例与 F1/F2/F3 同步完成；
  3. 性能基准：明确其执行方式——若作为门禁，增加 `build:playground` + 生产预览（4173）后运行 `playwright` 的脚本并接入 CI；若仅手工基准，在测试与文档中注明“默认跳过”，避免误以为每次 `pnpm test:visual` 都在验证 100ms；同时建议基准多次取样取中位数并保留 Cold/Warm 说明，当前单次预热后立即计时容易受抖动影响（此项为基准可靠性改进，需在实施时实测确认）。
- **收益**：把重构风险最高的分支纳入自动保护；让 Nuxt 模块、富内容显示与特殊值输入在改动前可回归；避免性能门槛名存实亡。
- **风险 / 兼容性**：测试只新增、不改产品代码；Nuxt 运行时测试需避免真实网络/安装副作用，使用 mock 并只断言注册参数；性能基准阈值与计时方式改动需以多次实测为准，不能凭单次结果收紧。
- **建议优先级**：P2。
- **验证方式**：逐项新增测试后运行 `pnpm test:coverage`，对比未覆盖行清单；运行 `pnpm test:visual`（若启用生产基准需先 `pnpm build:playground` 并在 4173 启动 `pnpm preview:playground`，或按仓库脚本由实施任务配置）。本报告只给出建议，不在此任务中修改测试。

## 5. P3 发现（低风险清理 / 按需实施）

### F9 父组件查找与命名插槽 helper 重复，`findParentComponentName` 无生产调用者

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t9 实施。`src/utils/vnode.ts` 提取 `findParentComponent` 与 `resolveNamedSlot`，`findParentComponentName` 保留为导出薄封装；`TextFormItem.vue` 复用父链查找与命名插槽 helper，并把表格 / 表单组件名集合提升为模块常量；保留匿名组件 `__name` 回退、命名插槽抛错回退（VNode 返回 `undefined`、文本返回 `''`）与表格内行为差异。补充表驱动匿名 `__name`、命名插槽抛错、表格内行为等回归测试，最终 11 文件 240 例全部通过。**残余风险**：`findParentComponentName` 仍无生产调用者，仅作为兼容导出保留（不删除，避免破坏既有测试 / 深层导入）。

- **文件与行号**：`src/components/TextFormItem.vue:92,219-228,256-267`；`src/utils/vnode.ts:93-109,136-148,213-225`。
- **现状与证据**：`TextFormItem.vue` 自己实现了 `findParentForm`（219-228 行，沿 `instance.parent` 找 `name === 'ElForm'` 并返回实例）和 `findParentName`（256-265 行，沿父链找名字在集合中的组件）；而 `src/utils/vnode.ts:213-225` 已有 `findParentComponentName`，使用同样的 `type?.name ?? type?.__name` 向上遍历逻辑。codegraph 显示 `findParentComponentName` 唯一调用者是 `tests/utils.spec.ts:288`，无生产调用者。`getNamedSlotVNode`（93-109 行）与 `getNamedSlotText`（136-148 行）也重复了 children 形态判断、slot 函数检测、try/catch 调用逻辑；两者仅返回值处理不同（原始 VNodeChild vs `getTextContent`，默认值 `undefined` vs `''`）。
- **建议**：在 `utils/vnode.ts` 提取 `walkParentComponents` 或通用 `findParentComponent(instance, names)`，让 `TextFormItem` 复用并保留现有 `findParentComponentName` 作为薄封装（避免破坏已有测试/深层导入）；提取 `resolveNamedSlot(vnode, name, scope)` 统一执行命名插槽，`getNamedSlotVNode` 直接返回结果，`getNamedSlotText` 在其上做 `getTextContent(...) ?? ''`。`isInTable` 使用的 `new Set([...])` 可提升为模块级常量。
- **收益**：去掉重复的父链遍历和插槽调用边界代码；组件名兼容逻辑（`name ?? __name`）集中一处；消除“工具函数仅测试使用”的死代码印象。
- **风险 / 兼容性**：需保持行为细节：`findParentForm` 返回实例而 `findParentComponentName` 返回名称；`TextFormItem` 的 `parentForm` 同时用于 `parentFormProp(...)` 读取 `size`/`model`，重构时不能只拿名字；`findParentName` 只用于 `ElTable`/`ElTableBody`/`ElTableRow` 判断且只算一次，保持“mounted 前一次 computed/常量”即可；插槽函数抛错时当前两个 helper 分别返回 `undefined`/`''`，提取后必须保留该差异；`getNamedSlotText` 对 slot 返回空字符串/0/数组文本的结果要与 `getTextContent` 现有逻辑一致。
- **建议优先级**：P3。
- **验证方式**：现有 `tests/utils.spec.ts`（父组件名查找）与 `tests/TextFormItem.spec.ts`（form size/model 回退、表格内 nowrap、命名插槽显示）应全部通过；补充命名插槽抛错返回 `''` 的测试与匿名组件 `__name` 查找测试。

### F10 日期 / 时间格式化逻辑多处重复

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t10 实施。`src/utils/date.ts` 新增 `formatTimestampInput` 与 `formatWithDayjs`；`src/formatters/date-time.ts` 与 `src/presets.ts` 的 `dateFormatter` 复用这两个 helper，同时保留各入口规则（time picker 对 `HH:mm` / `HH:mm:ss` 的短路、`dateFormatter` 的数组过滤 / 空值 `null` 返回、`valueFormat === format` 短路等）为薄封装。新增 `tests/date-time.spec.ts`（7 例）与 `tests/presets.spec.ts` 边界用例，t14 独立探针覆盖标量 / 时间 / 四类范围 / 无效 Date 矩阵且与旧行为一致。**残余风险**：三个入口的边界差异仍由各自薄封装承担，未来若新增格式需同步确认各入口测试。

- **文件与行号**：`src/formatters/date-time.ts:32-50,58-78`；`src/presets.ts:269-282`；`src/utils/date.ts:1-20`。
- **现状与证据**：`formatDateScalar`（date-time.ts:32-50）与 `formatTimePicker` 内 `formatOne`（58-78）都处理字符串 `valueFormat`（含 `x`/`X` 时间戳换算与 `valueFormat === format` 保留原文）、Date/number 转 dayjs、字符串解析失败保留原值；`presets.ts:269-282` 的 `dateFormatter` 又对每个值执行 `dayjs(item).isValid() ? format : toText` 并过滤空结果。三者共享“解析—无效回退—格式化”的模式，但边界并不完全相同：time picker 对 `HH:mm` / `HH:mm:ss` 字符串直接保留（62-63 行），date picker 没有此规则；`dateFormatter` 不处理 `valueFormat` 的 `x`/`X` 与 Date/number 特判，且对数组过滤空字符串后用 separator 拼接；`date-time` 的 `formatDateScalar` 依赖 `context.dateFormat || vnode format || DEFAULT_DATE_FORMATS[type]` 优先级。
- **建议**：在 `src/utils/date.ts` 为 `date-time.ts` 与 `dateFormatter` 提取已确认等价的基础 helper，例如 `formatTimestampInput(value, valueFormat, format)` 与 `formatWithDayjs(value, format)`；保留各自的入口规则（time 的 `HH:mm` 短路、`dateFormatter` 的数组过滤/空值返回 `null`、date picker 的 `valueFormat === format` 短路）作为薄封装或选项。先固定三个入口的现有表驱动测试，再逐一替换重复块，不要一次强行统一所有分支。
- **收益**：减少约 20-30 行重复的 dayjs 调用与无效回退逻辑；统一 `x`/`X` 时间戳处理细节，降低两个模块行为漂移概率。
- **风险 / 兼容性**：`formatDateScalar`、`formatTimePicker`、`dateFormatter` 被组件与 preset 用户直接使用，任何边界差异（空字符串、`null`、无效 Date、数组空项、`valueFormat` 与 `format` 相同）都可能改变显示；重构前必须补齐 F8 中 date-time/presets 的未覆盖用例；不要将 `dateFormatter` 的 `null` 返回改为 `''`，数组拼接结果会影响 `TextFormItem` 空值判断。
- **建议优先级**：P3（测试补齐后再做）。
- **验证方式**：以 `date-time.ts:32-78` 与 `presets.ts:269-282` 的每个条件分支为表驱动用例，断言与重构前完全一致；运行 `pnpm test tests/presets.spec.ts tests/TextFormItem.spec.ts`；对 `valueFormat` 为 `x`、`X`、与 `format` 相同、空值、无效字符串分别覆盖。

### F11 select 文本格式化与富内容解析重复准备和查找选项

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t7 实施（与 F1 / F4 同批）。`src/formatters/select.ts` 抽取 `resolveSelectState(vnode, context)`（含 `context.options ?? extractOptions(...)`）与 `resolveSelectLabel`，供文本路径与富内容路径复用；保留文本路径 `custom || label` 回退、富内容路径直接返回插槽结果、文本数组 `map` / `join` 与富内容仅跳过 `undefined` 的差异，`#label` 的 `index` 仍为原数组下标。`tests/options.spec.ts` 与 `tests/TextFormItem.spec.ts` 覆盖 select 显式 options、插槽回退、`#label` 富内容与多选数组；t14 独立探针确认 select 优先级行为。**残余风险**：文本 / 富内容两条路径的返回差异按原建议保留，未合并为单一函数。

- **文件与行号**：`src/formatters/select.ts:14-23,31-45,47-60,62-72,79-81`。
- **现状与证据**：`formatSelect`（14-23 行）与 `resolveSelectDisplay`（31-45 行）都先调用 `extractOptions(vnode, context.optionProps)` 和 `readValueKey(vnode)`，再对数组逐项处理；数组拼接逻辑分别用 `map/join` 与 `parts` 数组加分隔符实现（都跳过 `undefined` 富内容）。`formatSelectValue`（47-60 行）与 `resolveSelectValueDisplay`（62-72 行）也都先算 `findOptionLabel(options, value, valueKey) ?? formatGeneric(value, context)`；前者再取命名插槽文本并以 `custom || label` 回退，后者直接返回命名插槽 VNode。
- **建议**：抽取 `resolveSelectState(vnode, context)` 返回 `{ options, valueKey }`，以及 `resolveSelectLabel(value, options, context, valueKey)` 供两处复用；数组分隔拼接可抽 `joinSelected`（需保留富内容路径“仅跳过 `undefined`、空字符串是否保留”的现有细节）。不建议把 `formatSelectValue` 与 `resolveSelectValueDisplay` 合并成一个返回类型的函数，因为文本路径有 `custom || label` 回退，而富内容路径没有该回退，强行统一有行为风险。
- **收益**：去掉两份重复的选项准备、label 计算与数组处理；与 F1 同批改造时减少重复修改点。
- **风险 / 兼容性**：必须保持文本路径 `custom || label` 与富内容路径直接返回插槽结果（含空字符串/空 Fragment 等）的差异；`index` 必须保持原数组下标以传给 `#label` 插槽；数组中的 `undefined` 处理与空数组返回 `undefined` 的细节不要改变；F1 引入 `context.options` 后需保证 `resolveSelectState` 同样使用 `context.options ?? extractOptions(...)`。
- **建议优先级**：P3。
- **验证方式**：补齐 select 的 `#label` 插槽富内容与多选数组测试（包括空项、缺失 label）；运行 `tests/TextFormItem.spec.ts` 与 `tests/utils.spec.ts`，用现有 `ElSelect` 用例作为回归基线。

### F12 构建与打包小项：Nuxt 入口多余 external、发布包含无用 `dist/env.d.ts`

> **实施状态（2027-01-01 更新，已实施，独立验证 PASS）**：任务 t11 实施。`vite.nuxt.config.ts` 将 `external` 精简为 `['@nuxt/kit']`（Nuxt 入口唯一运行时外部依赖；本地 `./nuxt-styles` 无 import，`./types` 为 type-only）；`vite.config.ts` 的 dts 插件改为 `copyDtsFiles: false`，并添加中英文双语注释。验证：`pnpm build` 退出码 0，`dist/env.d.ts` 不再生成，`dist/index.d.ts`、`dist/nuxt.d.ts`、`dist/components/*.vue.d.ts` 正常，`dist/nuxt.mjs` 唯一外部导入为 `@nuxt/kit`；`npm pack --dry-run --json` 退出码 0，entryCount=39（LICENSE / NOTICE / README / package.json + 35 个 dist 产物），不含 `dist/env.d.ts`；Prettier 与 ESLint 对两份配置通过。t14 复验 build / pack / 声明引用完整。**残余风险 / 观察**：`./dist/*` 深层导出使少数消费者可能依赖 `ep-field-view/dist/env.d.ts`（该文件仅为声明引用，移除后不再提供，建议在变更说明 / 发布说明中标注）；未来若 `src/` 新增需要发布的 `.d.ts`，须重新评估 `copyDtsFiles`；未单独建立消费端 TypeScript smoke 项目验证模板类型（t14 以声明文件存在、相对引用完整与 pack 清单核对为准）。另：t11 完成时 pack 为 38 个文件，t8 新增 `src/utils/serialization.ts` 的声明产物后，t14 最终为 39 个文件。

- **文件与行号**：`vite.nuxt.config.ts:26`；`vite.config.ts:9-14`；`src/env.d.ts`；`package.json:33-53`。
- **现状与证据**：
  - `vite.nuxt.config.ts:26` 的 `external` 为 `['@nuxt/kit', 'vue', 'element-plus', 'dayjs']`，但 Nuxt 入口 `src/nuxt.ts` 只导入 `@nuxt/kit` 与 `./nuxt-styles`（后者无任何 import），`vue`、`element-plus`、`dayjs` 从未出现在 Nuxt 入口的依赖图中；它们不会进入产物，但会让配置读者误以为 Nuxt 入口依赖这些运行时库。
  - `vite.config.ts:9-14` 的 dts 插件启用 `copyDtsFiles: true`。`src/` 下唯一的 `.d.ts` 是 `src/env.d.ts`（内容为 `/// <reference types="vite/client" />` 与 `*.vue` module 声明），因此构建将它复制为 `dist/env.d.ts`（198 B）。`dist/index.d.ts` 并不引用它，`npm pack --dry-run --json` 也确认它被打进发布包；`package.json` 的 `files` 包含整个 `dist`，所以它成为无用发布文件。
- **建议**：
  1. 将 `vite.nuxt.config.ts:26` 的 external 精简为实际使用的 `['@nuxt/kit']`（如果未来 Nuxt 入口新增运行时导入再添加）；
  2. 在 `vite.config.ts` 将 `copyDtsFiles` 设为 `false`（当前 `src/` 仅有 `src/env.d.ts` 一个 `.d.ts`，且不需要发布），或在 dts 插件配置中显式排除 `src/env.d.ts`；随后用 `npm pack --dry-run --json` 与消费者类型检查验证 `.vue` 声明文件和 `dist/index.d.ts` 完整、`dist/env.d.ts` 不再进入 tarball。若未来 `src/` 新增需要发布的 `.d.ts`，再按需调整配置并写测试。
- **收益**：配置意图更清晰；发布包减少无用文件，`npm pack` 内容更干净；不会改变运行时产物（Nuxt 入口未使用那些 external）。
- **风险 / 兼容性**：`copyDtsFiles: false` 前须确认 `dist/components/*.vue.d.ts`、`dist/index.d.ts`、`dist/nuxt.d.ts` 等由插件正常生成且 `vue-tsc` 在消费端能解析；`./dist/*` 深层导出可能让少数人依赖 `ep-field-view/dist/env.d.ts`，但该文件只是声明引用，删除前可在变更说明中标注；当前 `dist/` 是已构建产物，本审查不修改它，实施后应重新构建并检查 `npm pack --dry-run`。
- **建议优先级**：P3。
- **验证方式**：实施后运行 `pnpm build`、检查 `dist/` 文件清单与 `vue-tsc`；运行 `npm pack --dry-run --json` 确认包内无 `dist/env.d.ts` 且 `dist/index.d.ts` 正常；若启用消费者类型 smoke test，可用一个最小 TypeScript 项目导入组件验证模板类型。

## 6. 暂不建议 / 保留观察项

以下候选经源码与现有约束核对后，**不建议在本次或近期优化中实施**；列出以明确取舍，避免后续重复评估。

| 候选项                                                                        | 位置                                                                      | 不建议原因 / 证据                                                                                                                                                                                        |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 移除 `ElFormItem` 的 `:key` 切换（避免重建）                                  | `src/components/TextFormItem.vue:2`                                       | `:key` 在 `isText` 变化时强制重建表单项，用于隔离编辑/文本两种校验与状态；移除会改变校验、label 与插槽重渲染语义，现有大量测试依赖动态切换。没有 profile 证明重建是瓶颈前不改。                          |
| 用 `setInterval` 轮询替代 `MutationObserver` 监听 `el-form text`              | `src/components/TextFormItem.vue:239-252`；`src/utils/form-text.ts:44-72` | `AGENTS.md` 明确禁止在源码引入轮询；`form-text.ts` 已按表单元素共享 observer、WeakMap 管理订阅并在最后一个订阅者离开时 `disconnect`，测试显示 100% 语句覆盖、共享/清理路径已覆盖。当前实现已是合理方案。 |
| 去掉 `revision` 的 `onBeforeUpdate` 递增，改用深度 watch 插槽 VNode           | `src/components/TextFormItem.vue:157-160,270-277,360-364`                 | 注释说明插槽 VNode 非响应式，需父更新驱动重算；当前只是递增 `shallowRef`，成本极低。深度 watch VNode/插槽对象既脆弱又可能增加开销，且不易覆盖所有父级更新场景。                                          |
| 把 formatter 注册表重写为插件/类体系或自动注册                                | `src/formatters/index.ts:27-98`                                           | 当前 `TEXT_FORMATTERS`/`CUSTOM_DISPLAY_RESOLVERS` 两张表加派生 `CAPTURED_COMPONENTS` 简单直接，已有 `AGENTS.md` 约定；重写不会解决 F1/F4 的具体问题，反而扩大 API 与兼容风险。                           |
| 立即删除 `FormatContext` 的重复字段，只保留嵌套 `config`                      | `src/formatters/types.ts:10-21`；`src/formatters/*` 所有引用              | 该类型可用于深层导入，且全部 formatter 直接读取扁平字段；立即删除是破坏性 API 变更。应先做 F5 的运行时去重与可选兼容层，长期再评估主版本迁移。                                                           |
| 用统一 `getByPath` 路径解析缓存（模块级 `Map`）                               | `src/utils/value.ts:13-29`                                                | 当前无 profile 证明路径解析是热点；模块级缓存若按任意动态路径无限增长会带来内存风险。若未来大表单基准显示热点，再考虑有界 LRU 并附带基准数据。                                                           |
| 无条件用 `toSerializable` 替换 `toText`/`formatGeneric` 中的 `JSON.stringify` | `src/utils/value.ts:85`；`src/formatters/shared.ts:22`                    | 会把普通对象中的 function/symbol 等从“JSON 忽略”改为“字符串化”，改变正常输入输出。F3 建议仅在异常回退路径使用安全转换，保留普通对象的既有快速路径与输出。                                                |
| 调整 Vite 的 `target: 'es2018'`、Terser 3 passes 或 `sourcemap` 以“优化”构建  | `vite.config.ts:16-30`                                                    | 本次未测量构建时间、包体积与浏览器兼容矩阵；这些是兼容性/体积权衡，缺少基线数据前不应改动。                                                                                                              |
| 把所有 formatter 的数组 join、option 查找进一步抽成通用框架                   | `src/formatters/*`                                                        | 各组件在空项、分隔符、`null`/`undefined`、富内容回退上存在真实语义差异（例如 choice 只对含元素 VNode 的富内容返回 VNode，select 有 `custom                                                               |     | label` 回退）；过度抽象会增加分支参数并掩盖差异，保留针对 F4/F11 的局部去重即可。 |
| 改变 `JsonPreview` 对共享引用的输出（引用去重或占位）                         | `src/components/JsonPreview.vue:81-90`                                    | 当前注释与实现明确只标记祖先环，共享非环引用完整展开（探针验证 `{"x":{"a":1},"y":{"a":1}}`）；去重会改变用户可见输出，不属于 F2 的缺陷修复范围。                                                         |
| 把 `findOptionVNode` 的富内容查找改为普通 label 查找以复用 `extractOptions`   | `src/formatters/options.ts:58-62`；`src/formatters/choice.ts:74-80`       | 富内容显示需要原始选项 VNode 的默认插槽子节点；普通 label 无法恢复 VNode，合并会破坏 radio/checkbox 的富内容渲染。                                                                                       |

## 7. 建议实施顺序与验收清单

1. **第一批（P1，正确性/崩溃）**：F1（显式 options 统一 + 重复解析消除）、F2（JsonPreview 容器环检测）、F3（共享安全序列化与无效 Date 回退）。三项都先写失败测试再修复：F1 的显式 options 用例、F2 的数组/Map/Set 环用例、F3 的 BigInt/循环对象/无效 Date 用例。验收：新增用例转绿，现有 119 个测试全部通过，`pnpm test:coverage` 中 F1 对应的 `TextFormItem.vue:319` 真分支与相关路径覆盖。
2. **第二批（P2，维护性与发布）**：F4（选项遍历合并、删除死参数）、F5（先运行时配置去重 + 类型 `satisfies` 约束）、F8 中优先补 `nuxt.ts` 与 image/upload/choice/options 测试；F6 在存在大字典或与 preset 测试批处理时一起做；F7 必须与负责正式 release 发布流程的任务对齐后实施，避免两处改动冲突。验收：`pnpm check`（含 typecheck/lint/test）、`pnpm build`、`pnpm docs:build` 及 `npm pack --dry-run --json` 按仓库要求通过（由实施任务执行并记录）。
3. **第三批（P3，清理）**：F9、F10（先补日期边界测试）、F11（随 F1 顺手做更安全）、F12（构建后检查 `dist` 与 tarball）。
4. **不建议项**：第 6 节各项保持现状；若未来引入性能基线或主版本升级，再重新评估。

### 实施结果（2027-01-01 更新）

上述建议顺序已被后续任务执行（原清单与验收项保留为审查基线）：

- 第一批：t7（F1 / F4 / F11）、t8（F2 / F3）。
- 第二批：t9（F5 / F9）、t10（F6 / F10）、t11（F12）、t12 / t13（F8 基准与测试补齐）。
- F7：由既有发布流程改造解决并保持原说明，本次优化未改动；t14 复核 `node --test scripts/release-gates.test.mjs` 17/17 通过。
- 独立验证：t14 对 F1–F6、F8–F12 全部判定 PASS；最终 `pnpm check`、`pnpm build`、`pnpm docs:build`、`pnpm test:coverage -- --reporter=dot`、`npm pack --dry-run --json`、`node --test scripts/release-gates.test.mjs` 均退出码 0，另执行 `pnpm test:visual:perf` 通过。证据与残余风险见第 9 节与各 F 条目实施状态块；未执行或未验证事项（默认 `pnpm test:visual` 视觉回归、消费端 TypeScript smoke 项目、CI 中性能基准）不在 PASS 依据内，已如实列为残余观察。

## 8. 附录：本次审查执行的命令与结果

| 命令/探针                                                                                 | 结果                                                                                                                                                                  | 用途                                     |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `pnpm test:coverage -- --reporter=dot`                                                    | 退出码 0；6 个测试文件、119 个测试全部通过；生成覆盖率总计 89.95% Stmts / 83.67% Branches / 95.81% Funcs / 93.19% Lines；各文件数据见 F8 表                           | 基线测试与覆盖盲区                       |
| `npm pack --dry-run --json`                                                               | 退出码 0；`ep-field-view@0.5.2`，44,262 B tarball，142,045 B 解包，39 个文件；含 `dist/env.d.ts`，无意外根目录文件                                                    | 打包内容核查（F12）                      |
| Node `v24.15` + jsdom + `@vue/test-utils` 挂载现有 `dist/index.mjs`（JsonPreview 环探针） | 普通对象环输出 `[Circular]`；数组/Map/Set 自引用均 `RangeError: Maximum call stack size exceeded`；共享非环引用完整输出                                               | F2 证据；`dist/index.mjs` 与源码算法一致 |
| 同上（TextFormItem 显式 options 探针）                                                    | `TextFormItem` 显式 options + 无选项 `ElSelect` 显示 `1`（期望 label `甲`）；把 options 放到 `ElSelect` 上显示 `乙`                                                   | F1 证据                                  |
| Node 直接导入 `src/utils/value.ts`                                                        | `toText({x:1,self:<cycle>})` 抛 `TypeError: Converting circular structure to JSON`；`toText({a:1n})` 抛 `TypeError: Do not know how to serialize a BigInt`            | F3 证据                                  |
| codegraph `status` / `callers`                                                            | 索引 52 文件、318 符号、1185 边、无过期文件；`extractOptions` 6 个生产调用点；`findParentComponentName` 仅测试调用；`toText` 21 个调用点；`formatGeneric` 15 个调用点 | 影响面与死代码判断                       |
| `git status --porcelain`（复核）                                                          | 本报告为唯一新增文件；无源码/测试/配置被本审查修改（跟踪文件保持审查前已有的 4 个改动）                                                                               | 只读约束验收                             |

## 9. 实施后验证记录与残余风险（2027-01-01 更新）

### 9.1 实施任务与实际变更

- **t7（F1 / F4 / F11）**：`FormatContext.options` 统一选项来源；`options.ts` 合并为单一 `walkOptionVNodes` 并删除死参数 / 冗余读取；`select.ts` 抽取 `resolveSelectState` / `resolveSelectLabel`；新增 `tests/options.spec.ts` 并扩充 `tests/TextFormItem.spec.ts`。
- **t8（F2 / F3）**：新增 `src/utils/serialization.ts`（`toSerializable`、`safeStringify`）；`JsonPreview.vue`、`toText`、`formatGeneric` 复用并统一处理数组 / Map / Set / 对象环、BigInt、无效 Date；新增 `tests/serialization.spec.ts` 并扩充 JsonPreview / utils / TextFormItem 用例。
- **t9（F5 / F9）**：`constants.ts` 新增 `PROP_OVERRIDABLE_CONFIG_KEYS` / `GLOBAL_ONLY_CONFIG_KEYS` 与 `satisfies` 约束；`TextFormItem.vue` 由配置键清单派生 `mergedConfig`、`formatContext` 并删除 `setting` / 11 个 computed；`vnode.ts` 提取 `findParentComponent` / `resolveNamedSlot`；补充表驱动配置、匿名 `__name`、命名插槽抛错与表格内回归测试。
- **t10（F6 / F10）**：`presets.ts` 的 `dictFormatter` 预建 `DictionaryIndex`（`stringLabels` / `identityLabels`）实现 O(1) 查找；`utils/date.ts` 提取 `formatTimestampInput` / `formatWithDayjs`，`date-time.ts` 与 `presets.ts` 复用；新增 `tests/date-time.spec.ts` 与 presets 边界用例。
- **t11（F12）**：`vite.nuxt.config.ts` external 精简为 `['@nuxt/kit']`；`vite.config.ts` `copyDtsFiles: false`；两份配置加中英文双语注释。
- **t12（F8 基准）**：默认 `test:visual` 保留视觉回归并显式跳过基准；新增 `test:visual:perf` 与 `scripts/run-visual-perf.mjs`；`developer/development/performance-benchmark.md` 记录运行方式、样本与浏览器说明。
- **t13（F8 测试）**：新增 `tests/nuxt-runtime.spec.ts`（6 例）、`tests/formatters-boundaries.spec.ts`（30 例），扩充 JsonPreview / TextFormItem / presets / serialization / utils 用例；无产品源码改动（`src/nuxt.ts` 保持原样即可测试）。
- **t14（独立验证）**：只读复核 F1–F6、F8–F12 与发布流程完整性，最终结论 PASS（F7 保持已解决）。验证前后 101 个跟踪文件与 15 个未跟踪文件 sha256 一致；`git status` 集合一致（33 个既有修改跟踪文件 + 15 个既有未跟踪文件，仅 `scripts/` 以目录折叠显示）；命令仅写入被忽略的 `dist`、`dist-playground`、`coverage`、`docs/.vitepress/cache|dist`、`test-results`；`git diff --check` 退出码 0；无新增依赖名、无无关源码改动、`src` 无 `setInterval` 轮询刷新值。
- **t15（本报告更新）**：仅追加实施状态、验证证据与残余风险，不修改原发现、证据、风险与验证建议；未改产品源码 / 测试 / 配置 / 发布文件，未执行 git commit / push / tag。

### 9.2 独立验证结果（t14，全部退出码 0）

| 命令                                         | 结果                                                                                                                                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                 | format:check、eslint、stylelint、vue-tsc 通过；Vitest 11 文件 240/240 通过                                                                                                                                      |
| `pnpm build`                                 | typecheck + Vite + Nuxt 构建通过；dist 生成 mjs / umd / css 与完整 d.ts（含 `index.d.ts`、`nuxt.d.ts`、两个 `.vue.d.ts`、`utils/serialization.d.ts`、`utils/date.d.ts` 及所有相对引用）；`dist/env.d.ts` 不存在 |
| `pnpm docs:build`                            | VitePress 构建成功（仅有 chunk 体积提示）                                                                                                                                                                       |
| `pnpm test:coverage -- --reporter=dot`       | 11 文件 240 tests 通过；Stmts 99.59% / Branch 99.27% / Funcs 100% / Lines 99.74%                                                                                                                                |
| `npm pack --dry-run --json`                  | `ep-field-view@0.5.2`，entryCount=39（LICENSE / NOTICE / README / package.json + 35 个 dist 产物），不含 `dist/env.d.ts`，声明文件完整                                                                          |
| `node --test scripts/release-gates.test.mjs` | 17/17 通过                                                                                                                                                                                                      |
| `pnpm test:visual:perf`                      | 通过；edit→text 中位数 58.3ms（60.4 / 61.4 / 57.4 / 57.7 / 58.3），text→edit 中位数 59.1ms（72.4 / 68.1 / 55.6 / 57.9 / 59.1）；结束后 4173 释放                                                                |

补充：t12 两次实测 `test:visual:perf` 通过（edit→text / text→edit 中位数 70.6 / 72.5ms 与 66.6 / 61.8ms）；t11 完成时 `npm pack --dry-run --json` entryCount=38，t14 最终为 39（新增 `src/utils/serialization.ts` 的声明产物）。基线对照：审查基线为 6 文件 119 例、Stmts 89.95% / Branch 83.67% / Funcs 95.81% / Lines 93.19%、pack 39 个文件且含 `dist/env.d.ts`；最终为 11 文件 240 例、Stmts 99.59% / Branch 99.27% / Funcs 100% / Lines 99.74%、pack 同为 39 个文件但不含 `dist/env.d.ts` 且新增 `serialization.d.ts` 等声明产物。

### 9.3 验证报告偏差与核对

- t14 的结论与数值已与当前工作区只读核对一致：`dist/env.d.ts` 不存在，`dist/index.d.ts`、`dist/nuxt.d.ts`、`dist/components/JsonPreview.vue.d.ts`、`dist/components/TextFormItem.vue.d.ts`、`dist/nuxt.mjs` 存在，`dist` 共 35 个文件。
- t14 提到的非阻塞文档勘误（`developer/development/performance-benchmark.md:35` 曾称脚本使用 `node:path`，实际 `scripts/run-visual-perf.mjs:2-3` 仅导入 `node:child_process` 与 `node:process`）在当前工作区已核对：该行现为 `node:process`，与脚本一致，无需再改。
- 未纳入 PASS 依据的项：默认 `pnpm test:visual` 的视觉回归快照、消费端独立 TypeScript smoke 项目、CI 中的性能基准接入；这些未由 t14 执行，或在当前共享工作区存在已知环境 / 基线问题，均列入下方残余风险，未宣称已验证通过。

### 9.4 残余风险与后续观察（非阻塞）

1. **F8 默认视觉回归快照**：t12 记录默认 `pnpm test:visual` 中 3 个既有截图对比在本机共享工作区因渲染高度与基线不同（2432 vs 2943）失败，与 F8 改动无关且未更新快照；t14 仅验证 `pnpm test:visual:perf`，未把默认视觉回归纳入 PASS。建议在干净环境复核并在确认基线合理后单独更新快照。
2. **F8 浏览器版本与基准门禁**：本机 Playwright 1.66.1 所需 Chromium revision 1260 下载停滞，实测使用本机已有 Chromium headless shell 1247（Chrome for Testing 155.0.8059.12），属跨版本回退组合；建议在可正常下载的环境执行 `pnpm exec playwright install chromium-headless-shell` 后复测。性能基准当前是显式 `pnpm test:visual:perf` 命令，不是默认 `pnpm test:visual` 或 CI 默认门禁；是否接入 CI 由后续任务决定。
3. **F8 测试开发端口**：默认视觉测试开发服务器改为 5180（`PLAYWRIGHT_DEV_PORT` 可覆盖，`playwright.config.ts:16`），因本机 5173 被 StudioCheck.exe 占用且 Vite 自动换端口会让 Playwright 等待 5173 超时；`pnpm dev` 的 5173 行为不变。
4. **F5 类型层分阶段遗留**：`TextFormItemProps` 仍手写配置 prop，`FormatContext` 保留扁平兼容别名；后续若做类型层收敛需按主版本兼容评估，不属于本次实施缺陷。
5. **F4 普通对象数组规范化**：`normalizeOptionList` 与 `flattenTreeOptions` 的分组 / 树展开差异保留，未强行合并；行为由现有测试固定。
6. **F12 兼容性**：`./dist/*` 深层导出不再提供 `dist/env.d.ts`（仅声明引用），若有消费者依赖需在变更说明中标注；未来 `src/` 新增需发布的 `.d.ts` 须重新评估 `copyDtsFiles`；未单独建立消费端 TypeScript smoke 项目。
7. **F9 兼容导出**：`findParentComponentName` 保留导出但无生产调用者，属有意兼容保留。
8. **F7 既有残余观察**：`before:init` 与 CI 发布 job 仍各执行一次 `pnpm check` 与 `pnpm build`（各含一次 typecheck，共 2 次 `vue-tsc`），属低优先非阻塞重复；原 F7 已解决说明与基线记录保持。

---

报告完。
