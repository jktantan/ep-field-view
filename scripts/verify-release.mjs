#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 中文：发布门禁使用的包名、仓库与 registry，需与实际发布配置保持一致。
 *
 * English: Package, repository, and registry used by release gates; keep them in sync with the actual publishing configuration.
 */
export const PACKAGE_NAME = 'ep-field-view'
export const EXPECTED_REPOSITORY = 'jktantan/ep-field-view'
export const REGISTRY_URL = 'https://registry.npmjs.org/'
export const WORKFLOW_FILENAME = 'npm-publish.yml'

// 中文：发布流程统一要求的最低 Node.js 与 npm 版本，用于发布门禁与 provenance。
// English: Minimum Node.js and npm versions required by the release workflow for release gates and provenance.
const MIN_NODE_VERSION = '22.14.0'
const MIN_NPM_VERSION = '11.5.1'
const STABLE_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const COMMIT_SHA = /^[0-9a-f]{40}$/i

/**
 * 中文：解析稳定的 X.Y.Z 版本，拒绝前导零、预发布与构建元数据。
 *
 * English: Parse a stable X.Y.Z version, rejecting leading zeros, prereleases, and build metadata.
 *
 * @param {unknown} value
 * @returns {{ version: string, major: number, minor: number, patch: number } | null}
 */
export function parseStableVersion(value) {
  if (typeof value !== 'string') return null
  const match = STABLE_SEMVER.exec(value)
  if (!match) return null
  const [major, minor, patch] = match.slice(1).map(Number)
  return { version: value, major, minor, patch }
}

/**
 * 中文：解析发布标签，只接受 vX.Y.Z。
 *
 * English: Parse a release tag; only vX.Y.Z is accepted.
 *
 * @param {unknown} tag
 * @returns {{ tag: string, version: string, major: number, minor: number, patch: number } | null}
 */
export function parseStableTag(tag) {
  if (typeof tag !== 'string' || !tag.startsWith('v')) return null
  const parsed = parseStableVersion(tag.slice(1))
  if (!parsed) return null
  return { tag, ...parsed }
}

/**
 * 中文：按主、次、修订号比较两个稳定版本。
 *
 * English: Compare two stable versions by major, minor, and patch numbers.
 *
 * @param {string} left
 * @param {string} right
 * @returns {number}
 */
export function compareVersions(left, right) {
  const a = parseStableVersion(left)
  const b = parseStableVersion(right)
  if (!a || !b) throw new Error(`无法比较非稳定版本: ${String(left)} / ${String(right)}`)
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] > b[key] ? 1 : -1
  }
  return 0
}

/**
 * 中文：把 package.json 的 repository.url 归一化为 github.com/owner/repo，用于比对。
 *
 * English: Normalize package.json repository.url to github.com/owner/repo for comparison.
 *
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function normalizeRepositoryUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') return null
  let candidate = rawUrl.trim().replace(/^git\+/, '')
  candidate = candidate
    .replace(/^git@github\.com:/i, 'https://github.com/')
    .replace(/^ssh:\/\/git@github\.com\//i, 'https://github.com/')
    .replace(/^git:\/\/github\.com\//i, 'https://github.com/')
  let url
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password || url.search || url.hash) return null
  const path = url.pathname
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.git$/i, '')
    .toLowerCase()
  if (path.split('/').length !== 2) return null
  return `${url.hostname.toLowerCase()}/${path}`
}

/**
 * 中文：校验正式 release 事件携带的标签、提交来源与包元数据。
 *
 * English: Validate the tag, commit provenance, and package metadata supplied by a formal release event.
 *
 * @param {Record<string, string | undefined>} env
 * @param {Record<string, any>} pkg
 */
export function validateReleaseMetadata(env, pkg) {
  const tag = env?.TAG
  const parsed = parseStableTag(tag)
  if (!parsed) {
    throw new Error(`[G1] 发布标签必须是稳定的 vX.Y.Z（不允许前导零、预发布或构建元数据），实际为 ${String(tag)}`)
  }
  const { version } = parsed
  for (const name of ['RELEASE_SHA', 'RELEASE_REF', 'REPOSITORY', 'WORKFLOW_REF', 'WORKFLOW_SHA']) {
    if (typeof env[name] !== 'string' || env[name].trim() === '') {
      throw new Error(`[G2] 缺少必需的环境变量 ${name}`)
    }
  }
  const sha = env.RELEASE_SHA.trim().toLowerCase()
  if (!COMMIT_SHA.test(sha)) throw new Error(`[G2] RELEASE_SHA 不是完整的 git 提交 SHA: ${sha}`)
  const repository = env.REPOSITORY.trim().toLowerCase()
  if (repository !== EXPECTED_REPOSITORY) {
    throw new Error(`[G3] 发布工作流只能运行在 ${EXPECTED_REPOSITORY}，实际为 ${env.REPOSITORY}`)
  }
  if (env.RELEASE_REF !== `refs/tags/${tag}`) {
    throw new Error(`[G2] RELEASE_REF 必须是 refs/tags/${tag}，实际为 ${env.RELEASE_REF}`)
  }
  const expectedWorkflowRef = `${repository}/.github/workflows/${WORKFLOW_FILENAME}@refs/tags/${tag}`
  if (env.WORKFLOW_REF.trim().toLowerCase() !== expectedWorkflowRef.toLowerCase()) {
    throw new Error(
      `[G2] WORKFLOW_REF 必须指向 refs/tags/${tag} 上的发布工作流；期望 ${expectedWorkflowRef}，实际为 ${env.WORKFLOW_REF}`
    )
  }
  if (env.WORKFLOW_SHA.trim().toLowerCase() !== sha) {
    throw new Error('[G2] WORKFLOW_SHA 必须等于 RELEASE_SHA，确保工作流文件来自发布提交')
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error('[G3] package.json 缺失或无效')
  if (pkg.name !== PACKAGE_NAME)
    throw new Error(`[G3] package.json name 必须是 ${PACKAGE_NAME}，实际为 ${String(pkg.name)}`)
  if (pkg.version !== version)
    throw new Error(`[G3] package.json version (${String(pkg.version)}) 必须等于标签版本 ${version}`)
  if (pkg.private === true) throw new Error('[G3] package.json 不允许 private: true')
  if (normalizeRepositoryUrl(pkg.repository?.url) !== `github.com/${EXPECTED_REPOSITORY}`) {
    throw new Error(
      `[G3] package.json repository.url 必须指向 ${EXPECTED_REPOSITORY}，实际为 ${String(pkg.repository?.url)}`
    )
  }
  if (pkg.publishConfig?.registry !== REGISTRY_URL) {
    throw new Error(`[G3] publishConfig.registry 必须是 ${REGISTRY_URL}，实际为 ${String(pkg.publishConfig?.registry)}`)
  }
  if (pkg.publishConfig?.access !== 'public') throw new Error("[G3] publishConfig.access 必须是 'public'")
  if (pkg.publishConfig?.provenance === false) throw new Error('[G3] publishConfig.provenance 不允许为 false')
  return { tag, version, sha, repository: EXPECTED_REPOSITORY }
}

function defaultGit(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim() : ''
    throw new Error(stderr || (error instanceof Error ? error.message : String(error)))
  }
}

/**
 * 中文：确认 checkout、发布标签与 origin/main 指向同一发布提交，且该提交已合入 main。
 *
 * English: Ensure checkout, release tag, and origin/main agree on the release commit and that it is on main.
 *
 * @param {{ tag: string, sha: string, git?: (args: string[]) => string }} options
 */
export function verifyGitState({ tag, sha, git = defaultGit }) {
  if (!parseStableTag(tag)) throw new Error(`[G1] 无效的发布标签: ${String(tag)}`)
  if (!COMMIT_SHA.test(sha)) throw new Error(`[G2] 无效的发布提交: ${String(sha)}`)
  if (typeof git !== 'function') throw new Error('[G2] git 执行器不可用')
  try {
    git([
      'fetch',
      '--no-tags',
      'origin',
      `+refs/tags/${tag}:refs/tags/${tag}`,
      '+refs/heads/main:refs/remotes/origin/main'
    ])
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`[G2] 无法从 origin 获取发布标签与 main: ${message}`)
  }
  const head = git(['rev-parse', '--verify', 'HEAD']).trim()
  if (head !== sha) throw new Error(`[G2] 检出的 HEAD ${head} 与 Release 提交 ${sha} 不一致`)
  const tagged = git(['rev-parse', '--verify', `refs/tags/${tag}^{commit}`]).trim()
  if (tagged !== sha) throw new Error(`[G2] 标签 ${tag} 指向 ${tagged}，与 Release 提交 ${sha} 不一致`)
  try {
    git(['merge-base', '--is-ancestor', sha, 'refs/remotes/origin/main'])
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`[G2] 发布提交 ${sha} 不是 origin/main 的祖先: ${message}`)
  }
  return { head, tagged }
}

/**
 * 中文：校验发布流程所需的 Node.js 与 npm CLI 最低版本。
 *
 * English: Validate the minimum Node.js and npm CLI versions required by the release workflow.
 *
 * @param {{ nodeVersion: string, npmVersion: string }} versions
 */
export function verifyRuntimeVersions({ nodeVersion, npmVersion }) {
  if (!parseStableVersion(nodeVersion)) throw new Error(`[G5] 无法识别 Node.js 版本: ${String(nodeVersion)}`)
  if (!parseStableVersion(npmVersion)) throw new Error(`[G5] 无法识别 npm 版本: ${String(npmVersion)}`)
  if (compareVersions(nodeVersion, MIN_NODE_VERSION) < 0) {
    throw new Error(`[G5] 发布流程需要 Node.js >= ${MIN_NODE_VERSION}，实际为 ${nodeVersion}`)
  }
  if (compareVersions(npmVersion, MIN_NPM_VERSION) < 0) {
    throw new Error(`[G5] 发布流程需要 npm >= ${MIN_NPM_VERSION}，实际为 ${npmVersion}`)
  }
  return { nodeVersion, npmVersion }
}

/**
 * 中文：检查 registry 元数据，拒绝已存在或不能推进 latest 的版本。
 *
 * English: Inspect registry metadata and reject versions that already exist or cannot advance latest.
 *
 * @param {Record<string, any>} document
 * @param {string} targetVersion
 */
export function evaluateRegistryDocument(document, targetVersion) {
  if (!parseStableVersion(targetVersion)) throw new Error(`[G1] 目标版本不是稳定的 X.Y.Z: ${String(targetVersion)}`)
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error('[G4] npm registry 返回的包元数据无效')
  }
  if (document.name !== PACKAGE_NAME) {
    throw new Error(`[G4] npm registry 包名不匹配: ${String(document.name)}`)
  }
  const latest = document['dist-tags']?.latest
  if (!parseStableVersion(latest)) {
    throw new Error(`[G4] npm registry 缺少有效的 dist-tags.latest: ${String(latest)}`)
  }
  const versions = document.versions
  if (!versions || typeof versions !== 'object' || Array.isArray(versions)) {
    throw new Error('[G4] npm registry 缺少 versions 元数据')
  }
  if (Object.hasOwn(versions, targetVersion)) {
    throw new Error(`[G4] ${PACKAGE_NAME}@${targetVersion} 已存在于 npm；请使用新的版本号`)
  }
  if (compareVersions(targetVersion, latest) <= 0) {
    throw new Error(`[G4] 目标版本 ${targetVersion} 必须大于 npm 当前 latest ${latest}`)
  }
  return { version: targetVersion, latest }
}

/**
 * 中文：发布前查询 npm registry，确认包名未被其他项目占用且目标版本尚不存在。
 *
 * English: Query the npm registry before publishing to confirm ownership and that the target version is new.
 *
 * @param {{ version: string, packageName?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} options
 */
export async function checkRegistryNotPublished({
  version,
  packageName = PACKAGE_NAME,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15000
}) {
  if (typeof fetchImpl !== 'function') throw new Error('[G4] 当前运行环境不支持 fetch')
  let response
  try {
    response = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(packageName)}`, {
      headers: { accept: 'application/json', 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`[G4] 查询 npm registry 失败: ${message}`)
  }
  if (response.status === 404) return { version, latest: null }
  if (response.status !== 200) throw new Error(`[G4] npm registry 返回 HTTP ${response.status} (${packageName})`)
  let document
  try {
    document = await response.json()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`[G4] npm registry 返回了无效的 JSON: ${message}`)
  }
  return evaluateRegistryDocument(document, version)
}

function readPackageJson() {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'))
}

async function main() {
  const pkg = readPackageJson()
  const release = validateReleaseMetadata(process.env, pkg)
  verifyGitState({ tag: release.tag, sha: release.sha })
  let npmVersion
  try {
    // 中文：Windows 下需经 shell 解析 npm.cmd；命令与参数均为固定字面量。
    // English: Windows needs a shell to resolve npm.cmd; the command and arguments are fixed literals.
    npmVersion =
      process.platform === 'win32'
        ? execFileSync('npm --version', { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
        : execFileSync('npm', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    throw new Error(`[G5] 无法运行 npm --version: ${error instanceof Error ? error.message : String(error)}`)
  }
  verifyRuntimeVersions({ nodeVersion: process.versions.node, npmVersion })
  const registry = await checkRegistryNotPublished({ version: release.version })
  process.stdout.write(
    `[release-gate] 发布元数据、标签来源、运行时与 registry 检查通过：${PACKAGE_NAME}@${release.version}（npm latest: ${registry.latest ?? '无'}）\n`
  )
}

const isEntryPoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntryPoint) {
  main().catch((error) => {
    console.error(`[release-gate] ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
