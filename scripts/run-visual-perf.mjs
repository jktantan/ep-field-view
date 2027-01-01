#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import process from 'node:process'

/**
 * 中文：生产预览性能基准入口。依次执行：
 * 1. `pnpm build:playground` 构建 playground；
 * 2. 确认 4173 端口空闲后以 `--strictPort` 启动 Vite 生产预览（与 `preview:playground` 相同的配置与端口）；
 * 3. 轮询地址直到生产预览可访问；
 * 4. 运行 `tests/visual/long-form.spec.ts`；
 * 5. 无论成功、失败还是中断都停止 preview 进程。
 *
 * English: Production-preview benchmark entry. It builds the playground with
 * `pnpm build:playground`, starts the Vite preview (same config and port as
 * `preview:playground`) with `--strictPort` once port 4173 is expected to be
 * free, waits until the preview responds, runs `tests/visual/long-form.spec.ts`,
 * and always stops the preview process (success, failure, or interruption).
 */

const PORT = 4173
const BASE_URL = `http://localhost:${PORT}`
const READY_URL = `${BASE_URL}/stress.html`
const READY_TIMEOUT_MS = 60_000
const POLL_INTERVAL_MS = 250
const REQUEST_TIMEOUT_MS = 1500
const SHUTDOWN_TIMEOUT_MS = 5_000
const isWindows = process.platform === 'win32'
const pnpmCommand = isWindows ? 'pnpm.cmd' : 'pnpm'

/** @type {import("node:child_process").ChildProcess | null} */
let previewProcess = null

/**
 * 中文：输出带统一前缀的进度信息到标准输出。
 *
 * English: Write prefixed progress messages to stdout.
 *
 * @param {string} message
 */
function log(message) {
  process.stdout.write(`[perf] ${message}\n`)
}

/**
 * 中文：等待指定毫秒数。
 *
 * English: Wait for the given number of milliseconds.
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 中文：构造 pnpm 调用参数。Windows 的 .cmd 需要经 shell 启动，此时拼接成单条命令，
 * 避免 Node 对“shell + 参数数组”的弃用告警；参数均为脚本内常量。
 *
 * English: Build a pnpm invocation. Windows .cmd shims need a shell, so join a
 * single command line there and avoid Node's "shell + args array" deprecation
 * warning; every argument is a constant defined in this script.
 *
 * @param {string[]} args
 * @returns {{ command: string, args: string[], shell: boolean }}
 */
function pnpmInvocation(args) {
  return isWindows
    ? { command: [pnpmCommand, ...args].join(' '), args: [], shell: true }
    : { command: pnpmCommand, args, shell: false }
}

/**
 * 中文：同步执行 pnpm 脚本并透传输出；Windows 的 .cmd 需要 shell 才能启动。
 *
 * English: Run a pnpm script synchronously with inherited output; .cmd shims require a shell on Windows.
 *
 * @param {string[]} args
 * @param {import("node:child_process").SpawnSyncOptionsWithStringEncoding} [options]
 * @returns {number}
 */
function runPnpm(args, options = {}) {
  const invocation = pnpmInvocation(args)
  const result = spawnSync(invocation.command, invocation.args, {
    stdio: 'inherit',
    shell: invocation.shell,
    ...options
  })
  if (result.error) throw result.error
  return result.status ?? 1
}

/**
 * 中文：判断地址是否已有服务响应（任意 HTTP 响应都算占用）。
 *
 * English: Check whether an address already responds (any HTTP response counts as occupied).
 *
 * @param {string} url
 * @returns {Promise<boolean>}
 */
async function serverResponds(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    await response.body?.cancel()
    return true
  } catch {
    // 中文：连接失败或超时视为端口未被 HTTP 服务占用。
    // English: Connection failures and timeouts mean no HTTP server is occupying the port.
    return false
  }
}

/**
 * 中文：轮询直到生产预览就绪；preview 提前退出或超时返回失败。
 *
 * English: Poll until the production preview is ready; fail when the preview exits early or times out.
 *
 * @returns {Promise<boolean>}
 */
async function waitForPreview() {
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (previewProcess && (previewProcess.exitCode !== null || previewProcess.signalCode !== null)) {
      throw new Error(
        `production preview exited early with code ${previewProcess.exitCode}; make sure port ${PORT} is free and no other preview serves this project, then rerun`
      )
    }
    try {
      const response = await fetch(READY_URL, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
      const ready = response.ok
      await response.body?.cancel()
      if (ready) return true
    } catch {
      // 中文：预览尚未就绪，继续等待。
      // English: Preview is not ready yet; keep waiting.
    }
    await sleep(POLL_INTERVAL_MS)
  }
  return false
}

/**
 * 中文：等待子进程退出，超时返回 false。
 *
 * English: Wait for the child process to exit; return false on timeout.
 *
 * @param {import("node:child_process").ChildProcess} child
 * @param {number} timeoutMs
 * @returns {Promise<boolean>}
 */
function waitForChildExit(child, timeoutMs) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve(true)
      return
    }
    const timer = setTimeout(() => {
      child.off('exit', onExit)
      resolve(false)
    }, timeoutMs)
    /** @returns {void} */
    function onExit() {
      clearTimeout(timer)
      resolve(true)
    }
    child.once('exit', onExit)
  })
}

/**
 * 中文：停止 preview 进程；可重复调用。POSIX 结束整个进程组，Windows 使用 taskkill 结束进程树。
 *
 * English: Stop the preview process; safe to call repeatedly. POSIX signals the whole process group, Windows uses taskkill for the process tree.
 *
 * @returns {Promise<void>}
 */
async function stopPreview() {
  const child = previewProcess
  previewProcess = null
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    await waitForChildExit(child, SHUTDOWN_TIMEOUT_MS)
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    // 中文：进程已退出时忽略。
    // English: Ignore when the process already exited.
  }
  if (await waitForChildExit(child, SHUTDOWN_TIMEOUT_MS)) return
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // 中文：进程已退出时忽略。
    // English: Ignore when the process already exited.
  }
  await waitForChildExit(child, SHUTDOWN_TIMEOUT_MS)
}

/**
 * 中文：构建 playground、启动并等待 preview、运行性能测试，返回 Playwright 退出码。
 *
 * English: Build the playground, start and await the preview, run the benchmark, and return the Playwright exit code.
 *
 * @returns {Promise<number>}
 */
async function main() {
  log('building the playground (pnpm build:playground)')
  const buildStatus = runPnpm(['run', 'build:playground'])
  if (buildStatus !== 0) {
    throw new Error(`pnpm build:playground failed with exit code ${buildStatus}`)
  }

  if (await serverResponds(`${BASE_URL}/`)) {
    throw new Error(
      `port ${PORT} is already serving a response; stop the existing server so the benchmark measures a fresh production build`
    )
  }

  log(`starting the production preview on ${BASE_URL} (strict port)`)
  // 中文：与 preview:playground 使用同一份配置和端口，并强制 --strictPort：
  // 端口被占用时立即失败，而不是静默改用 4174 让等待逻辑超时。
  // English: Use the same config and port as preview:playground plus --strictPort:
  // a busy port fails immediately instead of silently moving to 4174 and timing out the wait.
  const preview = pnpmInvocation([
    'exec',
    'vite',
    'preview',
    '--config',
    'playground/vite.config.ts',
    '--port',
    String(PORT),
    '--strictPort'
  ])
  previewProcess = spawn(preview.command, preview.args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: preview.shell,
    // 中文：POSIX 下创建独立进程组，便于连同 pnpm 子进程一起清理。
    // English: Create a separate process group on POSIX so pnpm and its child can be stopped together.
    detached: !isWindows
  })

  if (!(await waitForPreview())) {
    throw new Error(`production preview did not respond at ${READY_URL} within ${READY_TIMEOUT_MS}ms`)
  }
  log(`production preview ready at ${BASE_URL}`)

  log('running the playwright long-form benchmark')
  return runPnpm(['exec', 'playwright', 'test', 'tests/visual/long-form.spec.ts'], {
    env: {
      ...process.env,
      // 中文：显式开启性能基准并指向 4173 生产预览。
      // English: Explicitly opt into the benchmark and target the 4173 production preview.
      PLAYWRIGHT_VISUAL_PERF: '1',
      PLAYWRIGHT_BASE_URL: BASE_URL
    }
  })
}

// 中文：Ctrl+C 或终止信号时先清理 preview，再以对应状态码退出。
// English: On Ctrl+C or termination signals, clean up the preview first and exit with the matching status code.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    void stopPreview().finally(() => {
      process.exit(signal === 'SIGINT' ? 130 : 143)
    })
  })
}

let exitCode = 1
try {
  exitCode = await main()
} catch (error) {
  console.error(`[perf] ${error instanceof Error ? error.message : String(error)}`)
  exitCode = 1
} finally {
  await stopPreview()
}
process.exitCode = exitCode
