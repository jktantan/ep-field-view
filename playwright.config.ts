import { defineConfig, devices } from '@playwright/test'

// 中文：显式设置 PLAYWRIGHT_BASE_URL 时（例如性能基准使用的 4173 生产预览），
// 不再启动测试专用的开发服务器。
// English: When PLAYWRIGHT_BASE_URL is set explicitly (for example the 4173
// production preview used by the benchmark), do not start the dedicated test dev server.
const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL?.trim()

// 中文：默认视觉测试使用独立开发端口。5173 可能被本机其他程序占用，Vite 会自行改用
// 下一个端口，而 Playwright 仍等待 5173 直到超时；严格端口可让冲突立即暴露，
// 需要时可通过 PLAYWRIGHT_DEV_PORT 覆盖。
// English: The default visual suite uses a dedicated dev port. Port 5173 may be
// occupied by another program on the host; Vite would silently pick the next port
// while Playwright kept waiting on 5173 until timeout. Strict port checking makes
// conflicts fail fast, and PLAYWRIGHT_DEV_PORT can override the port when needed.
const devPort = process.env.PLAYWRIGHT_DEV_PORT?.trim() || '5180'
const devBaseURL = `http://localhost:${devPort}`

// 中文：允许通过环境变量指定本机 Chromium/Chrome 可执行文件；未设置时使用 Playwright 自带浏览器。
// English: Allow an explicit local Chromium/Chrome executable through an env var;
// when unset, use Playwright's bundled browser.
const chromiumExecutablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim()

// 中文：视觉回归针对 playground 页面，固定视口并禁用动画；快照按主题命名。
// English: Visual regression targets the playground with a fixed viewport and
// disabled animations; snapshots are named per theme.
export default defineConfig({
  testDir: './tests/visual',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [['list']],
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  use: {
    // 中文：默认连测试开发服务器；对生产 preview 做性能测量时可用环境变量覆盖。
    // English: Defaults to the test dev server; override the env var to measure the
    // production preview build.
    baseURL: externalBaseURL || devBaseURL,
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    trace: 'off',
    launchOptions: chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : {}
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // 中文：外部 baseURL 由调用方负责启动与清理（性能基准脚本负责 preview）；
  // 默认仍由 Playwright 启动测试开发服务器。
  // English: The caller owns an external baseURL (the benchmark script owns the
  // preview); by default Playwright still starts the test dev server.
  webServer: externalBaseURL
    ? undefined
    : {
        command: `pnpm exec vite --config playground/vite.config.ts --port ${devPort} --strictPort`,
        url: devBaseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000
      }
})
