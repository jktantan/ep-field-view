# 性能基准（200 字段文本切换）

本文说明 `tests/visual/long-form.spec.ts` 中 200 字段文本切换性能基准的运行方式、采样方法与结果解读边界，对应代码优化审查中的 F8 项。`developer/` 下的文档面向贡献者，不加入 VitePress 导航，也不从 `docs/` 引用。

## 基准测什么

- 页面：`playground/stress.html`，200 个 `TextFormItem`（内部为 `el-input`），初始为编辑态。
- 动作：`window.__stress.toggle()` 切换绑定值并等待渲染完成，计时包含：读取 `performance.now()` → 修改 `text` 值 → `await nextTick()` → `await requestAnimationFrame` → 再次读取耗时（毫秒）。
- 两个方向：`edit -> text`（编辑态切到纯文本态）与 `text -> edit`（纯文本态切回编辑态），每次测试都从 `toggle()` 的当前状态真实切换，不做额外重置。
- 门槛：两个方向的中位数都必须 `< 100ms`。
- 定位：这是交互预算的回归烟测，不是严谨的微基准，也不是跨机器性能承诺。

## 默认 `pnpm test:visual` 为什么跳过基准

`playwright.config.ts` 在未显式指定 `PLAYWRIGHT_BASE_URL` 时由 Playwright 启动 playground 的开发服务器（Vite，严格端口，默认端口 `5180`，可用 `PLAYWRIGHT_DEV_PORT` 覆盖）。开发服务器带模块转换、按需编译与 HMR 开销，不能代表生产构建，因此默认视觉测试不验证 100ms 预算：

- 默认 `pnpm test:visual` 仍执行 `playground.spec.ts` 的 light / dark / compact 视觉回归；
- `long-form.spec.ts` 通过 `test.skip` 明确跳过，跳过原因会指向 `pnpm test:visual:perf` 与本文档；
- 默认视觉测试通过不代表 100ms 基准通过，不能把它当作性能证据；
- 测试开发端口改为 5180 而不是 playground 的 5173：5173 可能被本机其他程序占用，Vite 会静默改用下一个端口，Playwright 却仍等待 5173 直到 120s 超时。独立端口加 `--strictPort` 让冲突立即报错，且不改变 `pnpm dev` 自身的 5173 行为。

显式 opt-in 有两条路径（满足任一即运行基准）：

1. `PLAYWRIGHT_BASE_URL` 指向 4173 生产预览（`http://localhost:4173`，也接受 `http://127.0.0.1:4173` 与末尾斜杠）；旧的手动流程仍然有效。
2. 设置 `PLAYWRIGHT_VISUAL_PERF=1`。该开关显式声明“本次运行是性能基准”；若 baseURL 仍不是 4173 生产预览，测试直接失败，避免误测开发服务器。

一旦显式设置了 `PLAYWRIGHT_BASE_URL`，`playwright.config.ts` 不再自动启动测试开发服务器，由调用方负责目标服务的启动与清理（`pnpm test:visual:perf` 会自动完成）。

## 环境前提

- 已执行 `pnpm install`，Node / pnpm 版本满足项目要求。
- Playwright 浏览器：需要与 `@playwright/test` 版本匹配的 Chromium（默认使用 headless shell）。首次使用或升级后执行 `pnpm exec playwright install chromium-headless-shell`（无头运行足够）或 `pnpm exec playwright install chromium`。
- 若无法安装匹配版本但本机已有 Chromium / Chrome，可用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向可执行文件作为回退。跨版本组合不保证完全兼容，只建议临时使用，并在记录结果时注明浏览器版本。
- 端口 4173 必须空闲。`pnpm test:visual:perf` 先用 HTTP 探测 4173，若已有响应直接报错；启动 preview 时使用 `--strictPort`，端口被占用会快速失败而不是静默改用 4174。Vite 的命令锁也会拒绝同一项目的另一个 preview 进程。
- 不需要新增依赖：脚本只导入 Node 内置模块 `node:child_process` 与 `node:process`，并使用全局 `fetch`、`AbortSignal`，以及已安装的 Vite 与 Playwright。

## 运行方式

### 推荐：一条命令（自动构建、启动、等待、运行、清理）

```bash
pnpm test:visual:perf
```

`scripts/run-visual-perf.mjs` 依次执行：

1. `pnpm build:playground` 构建 playground（`vite build --config playground/vite.config.ts`）；构建失败立即退出。
2. 探测 4173 是否已有 HTTP 响应；若有则提示先停止占用进程并退出。
3. 以 `vite preview --config playground/vite.config.ts --port 4173 --strictPort` 启动生产预览（与 `preview:playground` 同配置、同端口，多了严格端口约束）。
4. 轮询 `http://localhost:4173/stress.html` 最多 60s，直到返回成功；preview 提前退出会立即报错。
5. 设置 `PLAYWRIGHT_VISUAL_PERF=1` 与 `PLAYWRIGHT_BASE_URL=http://localhost:4173`，运行 `pnpm exec playwright test tests/visual/long-form.spec.ts`；调用环境中已有的 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 会原样传给 Playwright。
6. 无论成功、失败、Ctrl+C 还是 SIGTERM 都会停止 preview（Windows 使用 `taskkill /pid <pid> /T /F`；POSIX 向进程组发送 SIGTERM，超时再 SIGKILL），并保留 Playwright 的退出码。

脚本自身进度以 `[perf]` 开头输出；失败信息写到 stderr。

### 手动（兼容旧流程或调试）

终端 A：

```bash
pnpm build:playground
pnpm preview:playground
```

终端 B（二选一）：

```bash
PLAYWRIGHT_BASE_URL=http://localhost:4173 pnpm exec playwright test tests/visual/long-form.spec.ts
PLAYWRIGHT_BASE_URL=http://localhost:4173 pnpm test:visual
```

PowerShell 用 `$env:PLAYWRIGHT_BASE_URL = 'http://localhost:4173'` 设置后执行命令。手动方式需自行停止 preview；`preview:playground` 端口被占用时默认会尝试下一个端口，请以实际输出端口为准，端口不是 4173 时测试会判定为未显式启用生产预览而跳过（或设置了 `PLAYWRIGHT_VISUAL_PERF=1` 时直接失败），避免误测开发服务。

## 采样方法

1. 打开 `/stress.html`，确认 200 个 `.el-form-item` 已挂载。
2. 预热：先连续切换两次（`edit -> text`、`text -> edit`），回到编辑态；预热样本丢弃，不计入断言。
3. 采样：共 5 轮，每轮依次测 `edit -> text` 与 `text -> edit`，两个方向各 5 个样本；每个样本都是独立的一次 `window.__stress.toggle()`。
4. 中位数：各方向样本排序后取中间值（5 个样本即第 3 个）；断言 `edit -> text` 中位数 `< 100ms` 且 `text -> edit` 中位数 `< 100ms`。
5. 输出：测试通过 `[perf]` 打印每个方向的样本序列与中位数，并写入 Playwright 的 `benchmark` annotation；断言失败信息中也会带上同样摘要。

说明：

- 用中位数而不是单次采样或平均值，是为了降低 GC、CPU 调度和其他进程干扰导致的异常样本影响；
- 阈值只约束中位数，个别样本仍可能超过 100ms；样本序列全部输出，需同时关注离散程度（最大/最小、是否偶发尖峰）；
- 这是预热后的 warm 数据：模块已加载、浏览器与 Vue 运行时已就绪、表单已挂载，不包含冷启动、首次挂载或首屏耗时；若要评估冷启动需另行设计测量方法；
- 每个样本包含一次 `requestAnimationFrame`，因此也会受刷新调度与机器负载影响。

## 结果解读

- 两个方向中位数均 `< 100ms` 才通过；任一方向不通过，测试失败并打印全部样本与中位数。
- 中位数接近阈值、或样本波动很大（个别样本远高于其余样本）时，即使通过也应视为风险信号，先排查环境负载再判断是否为代码回归。
- 结果只在相同机器、相同构建、相同浏览器版本下横向比较才有意义；运行基准时避免同时构建、跑其他浏览器测试或占用大量 CPU。
- 判断性能变化时建议连续运行 2~3 次，观察多组中位数是否稳定；单次通过不能证明不存在回归。
- `developer/development/testing.md` 中早期的单次测量数字没有预热与中位数，不可与当前结果直接对比；以本文和实际 `[perf]` 输出为准。
- 该基准不接入默认 `test:visual`，也未接入 CI 工作流；发布门禁与视觉回归由各自流程负责。

## 本机实测记录

环境：Windows；Node v24.15.0；pnpm 12.4.1；`@playwright/test` 1.66.1；Vite 8.4.6。

浏览器情况：本机 Playwright 浏览器缓存（chromium / chromium_headless_shell 1208、1247）与 `@playwright/test` 1.66.1 要求的 revision 1260 不匹配；执行 `pnpm exec playwright install chromium-headless-shell` 下载 138.9 MiB 包时，下载停在约 1.3 MiB 未能完成。因此本次实测通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 使用本机已有的 `chromium_headless_shell-1247`（Chrome for Testing 155.0.8059.12）运行，属于跨版本回退组合。建议在可正常下载的环境执行 `pnpm exec playwright install chromium-headless-shell` 后复测，以获取与其他开发机或 CI 一致的数据。

运行命令（可执行文件路径按本机实际位置替换）：

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="<path>/chromium_headless_shell-1247/chrome-headless-shell-win64/chrome-headless-shell.exe" pnpm test:visual:perf
```

结果（退出码 0，1 passed；同一构建下连续运行两次均通过）：

| 方向         | 样本（ms，按采样顺序）       | 中位数（ms） | 断言       |
| ------------ | ---------------------------- | ------------ | ---------- |
| edit -> text | 62.7, 77.7, 73.2, 70.6, 68.6 | 70.6         | < 100 通过 |
| text -> edit | 91.7, 72.5, 57.5, 80.5, 72.4 | 72.5         | < 100 通过 |

另一次运行的样本为：`edit -> text` 66.6, 65.4, 61.6, 68.3, 69.0，中位数 66.6ms；`text -> edit` 74.5, 80.6, 56.9, 53.2, 61.8，中位数 61.8ms，同样通过。两次运行的中位数在 61.8ms~72.5ms 之间，在该机器上均低于阈值，但样本存在约 53ms~92ms 的波动。

运行结束后确认 4173 / 4174 无残留监听，preview 进程已清理。

## 常见问题

- 输出 `performance benchmark is skipped by default ...`：这是默认 `pnpm test:visual` 的预期行为；请运行 `pnpm test:visual:perf`，或把 `PLAYWRIGHT_BASE_URL` 指向 4173 生产预览。
- 输出 `Executable doesn't exist at ...chromium_headless_shell-1260...`：执行 `pnpm exec playwright install chromium-headless-shell`，或按上文用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 临时回退。
- 输出端口 4173 已有响应，或 preview 提前退出 / 提示 `Port 4173 is in use`：先停止占用 4173 的服务（包括本项目的 preview）再重跑；脚本不会改用其他端口。
- 输出 `production preview did not respond ... within 60000ms`：preview 未在超时内就绪或运行过慢，请查看 preview 输出与端口占用；脚本仍会在退出前清理 preview 进程。
- 默认 `pnpm test:visual` 提示 `Port 5180 is in use`：测试开发端口被占用，停止占用进程或设置 `PLAYWRIGHT_DEV_PORT` 指向空闲端口后重试。
- Vite 提示 `Port 4173 is in use on a wildcard address, but localhost:4173 is available`：若 `http://localhost:4173` 能正常访问，该提示不影响本次测量；若严格端口启动失败则按端口占用处理。

## 文档边界

本文位于 `developer/development/`，只面向贡献者与代理，不加入 VitePress 导航 / 侧边栏，也不从 `docs/` 引用。
