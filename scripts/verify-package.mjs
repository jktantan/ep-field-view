#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseStableTag } from './verify-release.mjs'

// 中文：发布包必须包含的基础文件，以及禁止进入发布包的路径。
// English: Base files every release tarball must contain, and paths forbidden from the tarball.
const REQUIRED_BASE_FILES = ['package.json', 'README.md', 'LICENSE', 'NOTICE']
const FORBIDDEN_PREFIXES = [
  'src/',
  'tests/',
  'developer/',
  'docs/',
  'playground/',
  'coverage/',
  'dist-playground/',
  'node_modules/',
  '.github/',
  '.agent-teams/',
  '.reasonix/'
]

/**
 * 中文：把 npm pack 返回的相对路径归一化，并拒绝绝对路径、空段与 ..。
 *
 * English: Normalize a path returned by npm pack and reject absolute paths, empty segments, and ..
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function normalizePackPath(value) {
  if (typeof value !== 'string') return null
  const normalized = value.replace(/\\/g, '/').replace(/^\.\//, '')
  if (!normalized || normalized.startsWith('/') || normalized.includes('\0')) return null
  if (normalized.split('/').some((segment) => segment === '' || segment === '..')) return null
  return normalized
}

/**
 * 中文：从 package.json 推导发布包必须存在的入口、类型与导出文件（跳过通配符）。
 *
 * English: Derive required entry, type, and export files from package.json, skipping wildcards.
 *
 * @param {Record<string, any>} pkg
 * @returns {string[]}
 */
export function collectRequiredFiles(pkg) {
  const required = new Set()
  const add = (value) => {
    if (typeof value !== 'string' || value.includes('*')) return
    const normalized = normalizePackPath(value)
    if (normalized) required.add(normalized)
  }
  REQUIRED_BASE_FILES.forEach(add)
  add(pkg.main)
  add(pkg.module)
  add(pkg.types)
  const visit = (value) => {
    if (typeof value === 'string') add(value)
    else if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') Object.values(value).forEach(visit)
  }
  visit(pkg.exports)
  return [...required].sort()
}

/**
 * 中文：返回文件被禁止发布的原因；允许发布时返回 null。
 *
 * English: Return why a file is forbidden from publication, or null when it is allowed.
 *
 * @param {string} file
 * @returns {string | null}
 */
export function forbiddenPackReason(file) {
  const lower = file.toLowerCase()
  if (lower.endsWith('.map')) return 'source map'
  if (lower.endsWith('.tgz')) return 'packed tarball'
  for (const segment of lower.split('/')) {
    if (segment === '.npmrc' || segment === '.env' || segment.startsWith('.env.')) return 'local environment file'
  }
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (lower.startsWith(prefix)) return `excluded path ${prefix}`
  }
  return null
}

/**
 * 中文：校验 npm pack --dry-run --json 的输出，确认名称、版本、必需文件与禁止文件。
 *
 * English: Validate npm pack --dry-run --json output for name, version, required files, and forbidden files.
 *
 * @param {unknown} packs
 * @param {Record<string, any>} pkg
 * @param {string} expectedVersion
 */
export function validatePackOutput(packs, pkg, expectedVersion) {
  if (!Array.isArray(packs) || packs.length !== 1) {
    throw new Error('[G6] npm pack --dry-run --json 必须只返回一个包')
  }
  const pack = packs[0]
  if (!pack || typeof pack !== 'object') throw new Error('[G6] npm pack 返回的包元数据无效')
  if (pack.name !== pkg.name)
    throw new Error(`[G6] 打包名称 ${String(pack.name)} 与 package.json 名称 ${pkg.name} 不一致`)
  if (pack.version !== pkg.version || pack.version !== expectedVersion) {
    throw new Error(
      `[G6] 打包版本 ${String(pack.version)} 必须同时等于 package.json 版本 ${String(pkg.version)} 与标签版本 ${expectedVersion}`
    )
  }
  if (!Array.isArray(pack.files) || pack.files.length === 0) throw new Error('[G6] npm pack 未返回文件清单')
  const files = new Set()
  for (const entry of pack.files) {
    const file = normalizePackPath(entry?.path)
    if (!file) throw new Error(`[G6] npm pack 返回了无效文件路径: ${String(entry?.path)}`)
    if (files.has(file)) throw new Error(`[G6] npm pack 返回了重复文件: ${file}`)
    files.add(file)
  }
  const required = collectRequiredFiles(pkg)
  const missing = required.filter((file) => !files.has(file))
  if (missing.length > 0) throw new Error(`[G6] 发布包缺少必需文件: ${missing.join(', ')}`)
  const forbidden = [...files].flatMap((file) => {
    const reason = forbiddenPackReason(file)
    return reason ? [`${file} (${reason})`] : []
  })
  if (forbidden.length > 0) throw new Error(`[G6] 发布包含禁止文件: ${forbidden.join(', ')}`)
  return { fileCount: files.size, required }
}

function readPackageJson() {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'))
}

function runPackDryRun() {
  const args = ['pack', '--dry-run', '--json', '--ignore-scripts']
  const options = {
    cwd: process.cwd(),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  }
  try {
    // 中文：Windows 下需经 shell 解析 npm.cmd；命令与参数均为固定字面量。
    // English: Windows needs a shell to resolve npm.cmd; the command and arguments are fixed literals.
    return process.platform === 'win32'
      ? execFileSync(`npm ${args.join(' ')}`, { ...options, shell: true })
      : execFileSync('npm', args, options)
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim() : ''
    const message = stderr || (error instanceof Error ? error.message : String(error))
    throw new Error(`[G6] npm pack --dry-run 失败: ${message}`)
  }
}

async function main() {
  const pkg = readPackageJson()
  const parsed = parseStableTag(process.env.TAG)
  if (!parsed) throw new Error(`[G1] 发布标签必须是稳定的 vX.Y.Z，实际为 ${String(process.env.TAG)}`)
  if (pkg.version !== parsed.version) {
    throw new Error(`[G3] package.json version (${String(pkg.version)}) 必须等于标签版本 ${parsed.version}`)
  }
  const stdout = runPackDryRun()
  let packs
  try {
    packs = JSON.parse(stdout.trim())
  } catch (error) {
    throw new Error(`[G6] 无法解析 npm pack --json 输出: ${error instanceof Error ? error.message : String(error)}`)
  }
  const result = validatePackOutput(packs, pkg, parsed.version)
  process.stdout.write(
    `[release-gate] 发布包内容检查通过：${pkg.name}@${parsed.version}（${result.fileCount} 个文件）\n`
  )
}

const isEntryPoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntryPoint) {
  main().catch((error) => {
    console.error(`[release-gate] ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
