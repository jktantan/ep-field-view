import { expect, test } from '@playwright/test'

/**
 * 中文：性能基准只在显式选择的生产预览上执行，默认 `pnpm test:visual`（4173 之外的
 * 开发服务器）会跳过。推荐运行 `pnpm test:visual:perf`：它会构建 playground、在 4173
 * 启动 preview、等待就绪后运行本测试并清理进程；也可以把 PLAYWRIGHT_BASE_URL 指向
 * 已经启动的 4173 生产预览。详见 developer/development/performance-benchmark.md。
 *
 * English: The benchmark only runs against an explicitly selected production
 * preview; the default `pnpm test:visual` (a dev server that is not on 4173)
 * skips it. Prefer `pnpm test:visual:perf`, which builds the playground,
 * starts the preview on 4173, waits until it is ready, runs this spec and cleans
 * up; pointing PLAYWRIGHT_BASE_URL at an already running 4173 production
 * preview also opts in. See developer/development/performance-benchmark.md.
 */
const SAMPLE_COUNT = 5
const BUDGET_MS = 100
const PRODUCTION_PREVIEW_URL = /^https?:\/\/(?:localhost|127\.0\.0\.1):4173(?:\/|$)/

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? ''
const explicitPerfMode = process.env.PLAYWRIGHT_VISUAL_PERF === '1'
const isProductionPreview = PRODUCTION_PREVIEW_URL.test(baseURL)

test.skip(
  !explicitPerfMode && !isProductionPreview,
  'performance benchmark is skipped by default (the dev server does not measure the production build): run `pnpm test:visual:perf` or point PLAYWRIGHT_BASE_URL at the production preview on port 4173. See developer/development/performance-benchmark.md.'
)

/**
 * 中文：返回样本中位数（偶数个样本时取中间两数平均值）。
 *
 * English: Return the median of the samples (average of the two middle values for an even count).
 */
function median(samples: number[]): number {
  const sorted = [...samples].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

/**
 * 中文：把样本格式化为保留一位小数的毫秒文本。
 *
 * English: Format samples as millisecond text with one decimal place.
 */
function formatSamples(samples: number[]): string {
  return samples.map((sample) => `${sample.toFixed(1)}ms`).join(', ')
}

type StressWindow = Window & { __stress: { toggle: () => Promise<number> } }

test('switches a 200-field form within 100ms', async ({ page }) => {
  // 中文：显式开启基准但目标不是 4173 生产预览时直接失败，避免误测开发服务器。
  // English: Fail loudly when the benchmark is opted in but the target is not the 4173 production preview.
  expect(
    isProductionPreview,
    `production benchmark must target the 4173 preview (got "${baseURL || 'unset'}"); run pnpm test:visual:perf`
  ).toBe(true)

  await page.goto('/stress.html')
  await expect(page.locator('.el-form-item')).toHaveCount(200)

  const toggle = () => page.evaluate(() => (window as unknown as StressWindow).__stress.toggle())

  // 中文：先双向预热各一次，并让表单回到编辑态；预热样本不计入结果。
  // English: Warm up both directions once and leave the form in edit state; warm-up samples are discarded.
  await toggle()
  await toggle()

  const toText: number[] = []
  const toEdit: number[] = []

  // 中文：交替采样两个方向；每次切换都包含 nextTick 与一帧 requestAnimationFrame。
  // English: Alternate the two directions; each toggle includes nextTick and one requestAnimationFrame.
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    toText.push(await toggle())
    toEdit.push(await toggle())
  }

  const toTextMedian = median(toText)
  const toEditMedian = median(toEdit)
  const summary = [
    `[perf] 200-field text toggle (median of ${SAMPLE_COUNT} samples per direction, budget < ${BUDGET_MS}ms)`,
    `[perf]   edit -> text: median ${toTextMedian.toFixed(1)}ms | samples: ${formatSamples(toText)}`,
    `[perf]   text -> edit: median ${toEditMedian.toFixed(1)}ms | samples: ${formatSamples(toEdit)}`
  ].join('\n')

  // 中文：直接写标准输出，确保 list reporter 下也能看到样本与中位数。
  // English: Write to stdout directly so samples and medians are visible with the list reporter.
  process.stdout.write(`${summary}\n`)
  test.info().annotations.push({ type: 'benchmark', description: summary })

  expect(toTextMedian, `${summary}\nedit -> text median must stay below ${BUDGET_MS}ms`).toBeLessThan(BUDGET_MS)
  expect(toEditMedian, `${summary}\ntext -> edit median must stay below ${BUDGET_MS}ms`).toBeLessThan(BUDGET_MS)
})
