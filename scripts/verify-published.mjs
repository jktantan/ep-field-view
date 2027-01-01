#!/usr/bin/env node
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACKAGE_NAME, parseStableTag, parseStableVersion } from './verify-release.mjs'

const REGISTRY_DOCUMENT_URL = `https://registry.npmjs.org/${PACKAGE_NAME}`

/**
 * 中文：核对 npm registry 上目标版本、completeness、provenance 与 latest 标签。
 *
 * English: Verify the published version, integrity, provenance, and latest tag on the npm registry.
 *
 * @param {Record<string, any>} document
 * @param {string} version
 */
export function validatePublishedMetadata(document, version) {
  if (!parseStableVersion(version)) throw new Error(`[G1] 目标版本不是稳定的 X.Y.Z: ${String(version)}`)
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error('[G7] npm registry 返回的包元数据无效')
  }
  if (document.name !== PACKAGE_NAME) throw new Error(`[G7] npm registry 包名不匹配: ${String(document.name)}`)
  const versions = document.versions
  if (!versions || typeof versions !== 'object' || Array.isArray(versions))
    throw new Error('[G7] npm registry 缺少 versions 元数据')
  const versionMetadata = versions[version]
  if (!versionMetadata || typeof versionMetadata !== 'object')
    throw new Error(`[G7] npm registry 尚不包含 ${PACKAGE_NAME}@${version}`)
  const dist = versionMetadata.dist
  if (!dist || typeof dist !== 'object') throw new Error('[G7] npm registry 版本元数据缺少 dist')
  if (typeof dist.integrity !== 'string' || dist.integrity.trim() === '')
    throw new Error('[G7] npm registry 版本元数据缺少 dist.integrity')
  const attestations = dist.attestations
  if (!attestations || typeof attestations !== 'object')
    throw new Error('[G7] 发布结果缺少 dist.attestations，无法证明 provenance')
  if (typeof attestations.url !== 'string' || !attestations.url.startsWith('https://')) {
    throw new Error(`[G7] dist.attestations.url 无效: ${String(attestations.url)}`)
  }
  const predicateType = attestations.provenance?.predicateType
  if (typeof predicateType !== 'string' || !predicateType.startsWith('https://slsa.dev/provenance/')) {
    throw new Error(`[G7] 缺少 SLSA provenance predicate: ${String(predicateType)}`)
  }
  const latest = document['dist-tags']?.latest
  if (latest !== version) throw new Error(`[G7] dist-tags.latest 为 ${String(latest)}，期望 ${version}`)
  return { version, integrity: dist.integrity, attestationUrl: attestations.url, predicateType }
}

/**
 * 中文：发布后轮询 npm registry，确认版本、provenance 与 latest 均已生效。
 *
 * English: Poll the npm registry after publishing until version, provenance, and latest are visible.
 *
 * @param {{ version: string, fetchImpl?: typeof fetch, attempts?: number, intervalMs?: number, timeoutMs?: number, sleep?: (ms: number) => Promise<void>, log?: (message: string) => void }} options
 */
export async function waitForPublished({
  version,
  fetchImpl = globalThis.fetch,
  attempts = 16,
  intervalMs = 15000,
  timeoutMs = 15000,
  sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms)),
  log = (message) => process.stdout.write(`${message}\n`)
}) {
  if (typeof fetchImpl !== 'function') throw new Error('[G7] 当前运行环境不支持 fetch')
  if (!Number.isInteger(attempts) || attempts < 1) throw new Error('[G7] attempts 必须是正整数')
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(`${REGISTRY_DOCUMENT_URL}?verify=${Date.now()}-${attempt}`, {
        headers: { accept: 'application/json', 'cache-control': 'no-cache' },
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (response.status !== 200) throw new Error(`npm registry 返回 HTTP ${response.status}`)
      const document = await response.json()
      const result = validatePublishedMetadata(document, version)
      log(`[release-gate] npm 发布核验通过：${PACKAGE_NAME}@${version}（${result.predicateType}）`)
      return result
    } catch (error) {
      lastError = error
      const message = error instanceof Error ? error.message : String(error)
      log(`[release-gate] 第 ${attempt}/${attempts} 次 npm 发布核验未通过：${message}`)
      if (attempt < attempts) await sleep(intervalMs)
    }
  }
  const message = lastError instanceof Error ? lastError.message : String(lastError)
  throw new Error(`[G7] npm 发布后核验失败（尝试 ${attempts} 次）：${message}`)
}

async function main() {
  const parsed = parseStableTag(process.env.TAG)
  if (!parsed) throw new Error(`[G1] 发布标签必须是稳定的 vX.Y.Z，实际为 ${String(process.env.TAG)}`)
  await waitForPublished({ version: parsed.version })
}

const isEntryPoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntryPoint) {
  main().catch((error) => {
    console.error(`[release-gate] ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  })
}
