# 发布指南

本文面向维护者，说明如何将 `ep-field-view` 发布到 npmjs 与部署文档。

## 发布架构与唯一发布者

- 本地 [release-it](https://github.com/release-it/release-it) 负责版本、CHANGELOG、提交、tag 与**正式 GitHub Release**；
- npmjs 的**唯一发布者**是 GitHub Actions 工作流 [`.github/workflows/npm-publish.yml`](../../.github/workflows/npm-publish.yml)；
- 工作流只由正式 GitHub Release 的 `published` 事件触发，使用 `NPM_TOKEN` 认证与 provenance，`NPM_TOKEN` 仅在预检与发布步骤读取；
- `.release-it.json` 已设置 `"npm": { "publish": false }`，release-it 不再发布 npm；
- `package.json` 的 `prepublishOnly` 调用 `scripts/refuse-local-publish.mjs`，本地 `npm publish` 会直接失败；不要通过 `--ignore-scripts` 等方式绕过；
- 工作流在 CI 中才使用 `npm publish --ignore-scripts`，因为依赖安装、`check`、`build`、`docs:build` 与包内容检查都由工作流显式执行。

不要执行 `pnpm publish`、`npm publish` 或 release-it 的 npm 发布作为兜底。发布失败时按[失败处置与恢复](#失败处置与恢复)处理。

## 前置条件

- 仓库位于 `https://github.com/jktantan/ep-field-view`，默认分支为 `main`，且为 public（provenance 需要 public 仓库）；
- `package.json` 的 `repository.url` 指向该仓库；
- npm 包 `ep-field-view` 已存在，维护者对包有 owner/maintainer 权限（`npm owner ls ep-field-view`）；
- 工作流文件、`scripts/verify-*.mjs` 与本文档已合入 `main`；触发发布时，工作流文件来自 release tag 对应提交，因此 tag 必须包含该工作流；
- 本地 Git 凭据可以把 `main` 与 `vX.Y.Z` tag 推送到 `origin`；
- 本地可设置 `GITHUB_TOKEN`（仅用于 release-it 创建 GitHub Release，见 [GitHub 仓库配置](#github-仓库配置)）；
- 工作区干净，位于 `main` 分支且与远端同步。

## 版本策略

遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)：

| 变更             | 版本  |
| ---------------- | ----- |
| 修复、内部重构   | patch |
| 向后兼容的新能力 | minor |
| 破坏性变更       | major |

`0.x` 阶段仍遵循 semver 语义，但 minor 版本可能包含少量行为调整；破坏性变更会在 CHANGELOG 标注。

发布标签必须是稳定的 `vX.Y.Z`：不接受缺省 `v`、前导零、预发布（`-beta.1`）或构建元数据（`+build`）。

## 一次性人工配置

以下设置需要在首次使用 CI 发布前完成，并且只能由 npm/GitHub 维护者在网页上配置。

### NPM_TOKEN

在 npm 登录有发布权限的账号，准备可发布 `ep-field-view` 的 token（优先使用 npm 当前支持的 granular access token，并授予该包的发布权限及 CI 发布所需的 2FA 能力）。将 token 保存为 GitHub Actions secret，名称必须为 `NPM_TOKEN`，可放在以下任一位置：

- 仓库 **Settings → Secrets and variables → Actions → Repository secrets**；
- environment `npm` 的 **Environment secrets**（推荐，可与 required reviewers 等保护规则一起管理）。

工作流只在两个步骤读取该 secret：预检步骤确认其非空，发布步骤将其注入 `NODE_AUTH_TOKEN`。`actions/setup-node` 设置 `registry-url: https://registry.npmjs.org`，写入引用 `NODE_AUTH_TOKEN` 的 `.npmrc`；`id-token: write` 仍保留用于生成 provenance。

注意：

- 如果 secret 保存在 environment `npm`，workflow 中的 job 必须保持 `environment: npm`；仓库级同名 secret 也会被读取；
- 不要把 token 写入仓库文件、`.npmrc`、Actions variables 或日志；
- 建议为 token 设置到期时间并纳入轮换；token 泄露会影响其授权范围内的包；
- npm 对长期 token 直接发布的政策可能继续收紧。若 npm 拒绝该 token，按 npm 当前指引调整 token 权限或迁移认证方式，不要用本地手动 `npm publish` 兜底；
- 已有版本（0.5.2 及更早）没有 provenance；无法补加 attestation，也不会被回溯修改。

### GitHub 仓库配置

1. **创建 environment `npm`**：仓库 **Settings → Environments → New environment**，名称为 `npm`。
   - **Required reviewers**：加入至少一名维护者（或组织团队）。只有一名维护者时不要勾选 **Prevent self-review**，否则无人可以批准而会卡住发布；
   - **Deployment branches and tags**：选择 **Selected branches and tags**，只允许 tag 规则 `v*`（不同版本文案可能略有差异）；
   - 可在该 environment 的 **Environment secrets** 保存 `NPM_TOKEN`，也可使用仓库级同名 secret；如已在仓库级配置，无需重复添加。
2. **Actions 权限与 secret**：保持 GitHub Actions 可用；工作流在 job 级别申请 `contents: read` 与 `id-token: write`，顶层权限为空。`NPM_TOKEN` 只放在 Actions secrets 中，不要放进 variables 或提交到仓库。
3. **分支与 tag 保护（推荐）**：保护 `main`，阻止 force push/删除；保护 `v*` tag，发布后不要移动或复用 tag。
4. **本地 release-it 用的 `GITHUB_TOKEN`**：创建一个仅限 `jktantan/ep-field-view` 的 fine-grained PAT，授予 **Contents: Read and write** 与 **Metadata: Read**（classic token 需要 `repo` scope）。只在本机环境变量中临时设置，用于创建 GitHub Release；不要写入仓库或 Actions secrets。推送 `main` 与 tag 使用本地 Git 凭据。
5. **先合入工作流**：工作流文件、门禁脚本和 `package.json` 改动必须先进入 `main`，再创建包含它们的 release tag。GitHub 会执行 release tag 提交中的工作流版本；旧 tag（如 `v0.5.2`）不会因为补加工作流而自动补发。

## 本地发布前检查

```bash
pnpm install
pnpm check          # prettier + eslint + stylelint + vue-tsc + vitest
pnpm build
pnpm docs:build
npm pack --dry-run  # 确认包内容仅包含 dist 与必要文档
node --test scripts/release-gates.test.mjs  # 本地模拟发布门禁
```

检查 `dist/`：

```text
dist/index.mjs
dist/index.umd.cjs
dist/index.d.ts
dist/style.css
dist/components/...
```

`package.json` 的 `files` 已限制为 `dist`、`README.md`、`LICENSE`、`NOTICE`；
构建不生成 sourcemap，发布包中不会出现 `.map` 文件，也不会通过 `sourcesContent` 泄漏 `src` 源码。
CI 也会独立执行 `pnpm check`、`pnpm build`、`pnpm docs:build` 与 `scripts/verify-package.mjs`；本地检查不能替代 CI 门禁。

## 发布流程

发布使用 [release-it](https://github.com/release-it/release-it) 与
[`@release-it/conventional-changelog`](https://github.com/release-it/conventional-changelog)，
根据 Conventional Commits 自动推导版本、生成 CHANGELOG、提交、打 tag 并创建正式 GitHub Release。
npmjs 发布由该 Release 触发的 GitHub Actions 完成。

### 1. 准备

```bash
git switch main && git pull
export GITHUB_TOKEN=github_pat_or_classic_token   # PowerShell: $env:GITHUB_TOKEN = "..."
```

工作区必须干净，且位于 `main` 分支。维护者不再需要 `npm login`，也不要执行 `npm publish`。

### 2. 预演

```bash
pnpm release:dry
```

dry-run 只展示将执行的命令（包括 `before:init` 钩子 `pnpm check`、`pnpm build`、`pnpm docs:build`），以及将要生成的版本、提交、tag、CHANGELOG 与 GitHub Release；不会真正执行这些命令，也不会写入文件、打 tag 或创建 Release。
`requireBranch` 与 `requireCleanWorkingDir` 在预演时仍会检查，因此要先切到 `main` 并提交或清理工作区。

### 3. 创建正式 Release

```bash
pnpm release            # 交互选择 patch / minor / major
pnpm release minor      # 或直接指定
```

release-it 会：

1. 运行 `pnpm check`、`pnpm build`、`pnpm docs:build`；
2. 提升 `package.json` 版本；
3. 根据提交生成 `CHANGELOG.md` 条目；
4. 提交 `chore: release v{version}` 并打 `v{version}` tag；
5. 推送提交与 tag；
6. **跳过 npm 发布**（`.release-it.json` 中 `npm.publish` 为 `false`；即使有人尝试本地发布，`prepublishOnly` 也会拒绝）；
7. 创建正式 GitHub Release（`draft: false`、`preRelease: false`）。

`GITHUB_TOKEN` 只用于第 7 步创建 GitHub Release；如果缺少该 token 或权限不足，tag 可能已经推送但 Release 尚未创建，按[失败处置与恢复](#失败处置与恢复)补建 Release。

### 4. 批准并等待 GitHub Actions 发布

Release 发布（`published`）后，`.github/workflows/npm-publish.yml` 开始运行：

1. job 先检查触发条件（事件为 `release`、动作 `published`、非 draft、非 prerelease、ref 为 `refs/tags/*`）；
2. environment `npm` 的 required reviewers 批准后，job 才拿到 environment secrets 与 OIDC 权限并执行步骤；
3. checkout release tag；安装 pnpm、Node.js 22 与 npm 11.5.1+；
4. 校验 `NPM_TOKEN` secret 非空，然后运行 `scripts/verify-release.mjs`（G1–G5）；
5. 安装依赖并运行 `pnpm check`、`pnpm build`、`pnpm docs:build`；
6. 运行 `scripts/verify-package.mjs`（G6）；
7. 发布步骤注入 `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`，运行 `npm publish --access public --provenance --ignore-scripts`；
8. 运行 `scripts/verify-published.mjs`（G7）核验版本、integrity、provenance 与 `latest`。

工作流结果以 Actions 绿色通过且第 8 步成功为准，不能只看 GitHub Release 是否创建。

### 触发与 job 条件真值表

| 场景                                                    | 事件/动作               | draft | prerelease | ref               | job 运行                                         | 是否可能发布           |
| ------------------------------------------------------- | ----------------------- | ----- | ---------- | ----------------- | ------------------------------------------------ | ---------------------- |
| push、PR、手工创建 tag、`workflow_dispatch`、`schedule` | 非 release              | —     | —          | —                 | 否（工作流未订阅）                               | 否                     |
| Release 编辑、删除、取消发布、`released` 等             | 非 `published`          | —     | —          | —                 | 否（仅订阅 `published`）                         | 否                     |
| 仅保存或编辑草稿                                        | 不产生 `published` 事件 | —     | —          | —                 | 否                                               | 否                     |
| 将草稿发布为预发布                                      | `release.published`     | false | true       | `refs/tags/<tag>` | 否（job `if` 为 false，不进入 environment 审批） | 否                     |
| 将草稿/正式 Release 发布为正式版本                      | `release.published`     | false | false      | `refs/tags/<tag>` | 是（审批后进入门禁）                             | 仅当标签与全部门禁通过 |
| 防御性异常输入：`draft=true` 的 `published`             | `release.published`     | true  | —          | —                 | 否（job `if` 为 false）                          | 否                     |
| `ref` 不是 `refs/tags/*` 的异常输入                     | `release.published`     | false | false      | 非 tag            | 否（job `if` 为 false）                          | 否                     |

### 脚本门禁真值表

| 门禁                    | 脚本                           | 通过条件                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1 稳定 semver 标签     | `scripts/verify-release.mjs`   | `TAG` 匹配 `^v(0\|[1-9]\d*)\.(0\|[1-9]\d*)\.(0\|[1-9]\d*)$`；拒绝前导零、预发布、构建元数据                                                                                                                                                                                                                                                                                    |
| G2 Release 与提交来源   | `scripts/verify-release.mjs`   | `RELEASE_REF` 为 `refs/tags/<TAG>`；`WORKFLOW_REF` 为 `jktantan/ep-field-view/.github/workflows/npm-publish.yml@refs/tags/<TAG>`（忽略大小写）；`WORKFLOW_SHA` 与 `RELEASE_SHA` 相等                                                                                                                                                                                           |
| G2 tag 与 `main` 一致性 | `scripts/verify-release.mjs`   | 拉取 origin 后：checkout 的 `HEAD`、`refs/tags/<TAG>^{commit}` 与 `RELEASE_SHA` 三者相等；`RELEASE_SHA` 是 `origin/main` 的祖先                                                                                                                                                                                                                                                |
| G3 包身份与发布配置     | `scripts/verify-release.mjs`   | 包名为 `ep-field-view`；`package.json` 版本等于标签版本；非 `private: true`；`repository.url` 指向 `jktantan/ep-field-view`；`publishConfig.registry` 为 `https://registry.npmjs.org/`、`access` 为 `public`、`provenance` 不为 `false`                                                                                                                                        |
| G4 npm registry 预检    | `scripts/verify-release.mjs`   | 请求 `https://registry.npmjs.org/ep-field-view`：包名匹配、`dist-tags.latest` 是稳定版本、目标版本未存在于 `versions`、目标版本数值大于 `latest`；404 视为包尚不存在；其他 HTTP、网络或解析错误均失败                                                                                                                                                                          |
| G5 运行时版本           | `scripts/verify-release.mjs`   | Node.js `>= 22.14.0` 且 npm CLI `>= 11.5.1`（发布流程要求）                                                                                                                                                                                                                                                                                                                    |
| G6 发布包内容           | `scripts/verify-package.mjs`   | `npm pack --dry-run --json --ignore-scripts` 的名称/版本匹配；包含 `package.json`、`README.md`、`LICENSE`、`NOTICE` 及从 `main`/`module`/`types`/`exports` 推导的非通配符入口文件；不含 `.map`、`.tgz`、`.npmrc`、`.env*`、`src/`、`tests/`、`developer/`、`docs/`、`playground/`、`node_modules/`、`.github/`、`.agent-teams/`、`.reasonix/`、`coverage/`、`dist-playground/` |
| G7 发布后核验           | `scripts/verify-published.mjs` | 轮询 registry（最多 16 次、间隔 15 秒）：目标版本存在、`dist.integrity` 非空、`dist.attestations.url` 为 HTTPS、`dist.attestations.provenance.predicateType` 为 SLSA provenance、`dist-tags.latest` 等于目标版本                                                                                                                                                               |

任一门禁失败都会让工作流失败并阻止进入下一条不可逆步骤（npm publish）。G7 位于 publish 之后，失败不会撤销已发布包。

### 权限、并发与超时

- 顶层 `permissions: {}`；job 仅申请 `contents: read` 与 `id-token: write`，不申请仓库写权限；`id-token: write` 仅用于 provenance，不用于 npm 认证；
- 使用 environment `npm` 的 required reviewers，发布必须经人工批准；
- `concurrency.group: npm-publish` 且 `cancel-in-progress: false`，发布串行执行且不会被后来的运行取消；
- job 总超时 30 分钟；`npm publish` 步骤超时 10 分钟；发布后核验步骤超时 8 分钟（npm 新发布版本可能需要数分钟才对 registry 查询可见）；
- 不使用 Actions 缓存（`setup-node` 不配置缓存），依赖按 `pnpm install --frozen-lockfile` 安装；
- `actions/setup-node` 设置 `registry-url: https://registry.npmjs.org`，写入引用 `NODE_AUTH_TOKEN` 的 `.npmrc`；发布步骤注入 `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`，G3 继续校验 `publishConfig.registry`；
- `secrets.NPM_TOKEN` 仅在 `NPM_TOKEN` 预检与发布步骤读取，不写入文件或日志；npm CLI 在 CI 中升级到 `>= 11.5.1`，用于发布门禁与 provenance。

## 失败处置与恢复

1. **release-it 未推送 tag 前失败**：远端没有新提交/tag/Release；检查 `git status` 与错误原因，修复后重新执行 `pnpm release`。不要用本地 `npm publish` 绕过。
2. **tag 已推送，但 GitHub Release 创建失败**：不要再次执行 `pnpm release`（会继续递增版本或重复 tag）。在 GitHub UI 的 **Releases → Draft a new release** 选择已存在的 `vX.Y.Z` tag，标题填 `vX.Y.Z`，不要勾选 prerelease，然后 **Publish release**。使用正式 Release 会触发工作流；不要新建第二个 tag，也不要推送同名 tag 的改动。
3. **工作流在 `npm publish` 之前失败**：npm 上尚未出现目标版本。若是 environment、`NPM_TOKEN` secret 或 permissions 配置问题，修正后在同一个 Actions 运行上 **Re-run failed jobs**；若是代码、构建、包内容或 tag 问题，不要移动或删除已有 tag，在 `main` 修复后发布新的 patch/minor 版本。
4. **`npm publish` 步骤失败**：先查询 `npm view ep-field-view@<version> version` 确认目标版本是否已存在。若是 `NPM_TOKEN` 缺失、过期、权限不足，或 npm 端发布策略拒绝该 token，修正 secret/权限或按 npm 当前指引调整认证方式后重跑；若版本已存在，不要重跑或本地补发，按第 5 条处理。
5. **`npm publish` 成功但 G7 核验失败**：包可能已经发布。先手动执行 `npm view ep-field-view@<version> dist.integrity dist.attestations` 与 `npm view ep-field-view dist-tags.latest` 判断是 registry 延迟还是 attestation/latest 真缺失。直接重跑同一工作流会被 G4 拒绝（版本已存在）。若延迟后元数据正确，记录人工核验即可；若确实缺少 provenance 或 `latest` 错误，不要尝试本地手动 publish，应修复配置并在必要时废弃该版本、发布新 patch。
6. **回滚与废弃**：npm 不支持覆盖已有版本。使用 `npm deprecate` 标记问题版本并发布新 patch：

   ```bash
   npm deprecate ep-field-view@0.1.0 "请升级到 0.1.1，修复了 xxx"
   ```

   不要复用 `package.json` 版本、移动 tag 或删除 GitHub Release 来重试；不要依赖 `npm unpublish`，除非确认符合 npm 政策且确实必须。`npm deprecate` 是维护者的元数据操作，不是发布新版本。

## 发布后

1. 在 Actions 中确认 `Publish to npm` 工作流运行成功，G7 步骤输出 `[release-gate] npm 发布核验通过`；
2. 在 npm 页面确认版本、README、类型文件、`style.css` 与 provenance 标志；
3. 验证安装与元数据：

   ```bash
   npm view ep-field-view version dist-tags.latest
   npm view ep-field-view@<version> dist.integrity dist.attestations
   npm pack ep-field-view@<version>
   ```

   可进一步查看 `dist.attestations.url` 指向的 attestation 页面；

4. 确认 GitHub Release 内容与 `CHANGELOG.md` 一致；
5. 若发布后发现问题，按[失败处置与恢复](#失败处置与恢复)中的 `npm deprecate` 与 patch 流程处理。

## 本地无法验证的边界

- 本地无法模拟 GitHub environment 审批、NPM_TOKEN secret 注入、真实 `npm publish` 与 registry provenance 写入；这些只能在真实正式 Release 的 Actions 运行中验证；
- `scripts/release-gates.test.mjs` 只使用 mock 验证门禁的接受/拒绝分支，不访问 npm，也不能证明 npm 账号侧配置正确；
- `pnpm release:dry` 不会真正创建 tag、Release 或触发 Actions；且 `requireCleanWorkingDir` 要求工作区干净，不能带着未提交改动运行；
- 不创建真实 tag/Release、不执行真实 `npm publish` 的本地改动无法证明端到端发布成功；首次真实发布需要维护者完成本文的一次性 npm/GitHub 配置；
- 历史上已发布的 0.5.2 及更早版本没有 provenance，后续版本才会有 SLSA attestation。

## 文档部署

`.github/workflows/docs.yml` 在 `main` 分支变更时构建并部署 GitHub Pages：

- 文档构建使用 `DOCS_BASE=/ep-field-view/`；
- 产物位于 `docs/.vitepress/dist`；
- 首次部署需在仓库 Settings → Pages 中选择 GitHub Actions。

本地预览：

```bash
pnpm docs:build
pnpm docs:preview
```
