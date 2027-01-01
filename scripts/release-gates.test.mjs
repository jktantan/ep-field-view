import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PACKAGE_NAME,
  EXPECTED_REPOSITORY,
  REGISTRY_URL,
  WORKFLOW_FILENAME,
  parseStableTag,
  compareVersions,
  normalizeRepositoryUrl,
  validateReleaseMetadata,
  verifyGitState,
  verifyRuntimeVersions,
  evaluateRegistryDocument,
  checkRegistryNotPublished
} from './verify-release.mjs'
import { collectRequiredFiles, forbiddenPackReason, normalizePackPath, validatePackOutput } from './verify-package.mjs'
import { validatePublishedMetadata, waitForPublished } from './verify-published.mjs'

// 中文：以下测试用本地模拟覆盖发布门禁的纯函数与失败分支，不会访问 npm 或真实发布。
// English: These tests cover the release gate pure functions and failure branches with local mocks; they never access npm or publish.
const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const actualPkg = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8'))
const SHA = 'a'.repeat(40)
const TAG = 'v9.8.7'

function makePkg(overrides = {}) {
  return {
    name: PACKAGE_NAME,
    version: TAG.slice(1),
    private: false,
    repository: { url: `git+https://github.com/${EXPECTED_REPOSITORY}.git` },
    publishConfig: { access: 'public', registry: REGISTRY_URL },
    main: './dist/index.umd.cjs',
    module: './dist/index.mjs',
    types: './dist/index.d.ts',
    exports: {
      '.': { types: './dist/index.d.ts', import: './dist/index.mjs', require: './dist/index.umd.cjs' },
      './nuxt': { types: './dist/nuxt.d.ts', import: './dist/nuxt.mjs', default: './dist/nuxt.mjs' },
      './style.css': './dist/style.css',
      './dist/*': './dist/*',
      './package.json': './package.json'
    },
    ...overrides
  }
}

function makeEnv(overrides = {}) {
  return {
    TAG,
    RELEASE_SHA: SHA,
    RELEASE_REF: `refs/tags/${TAG}`,
    REPOSITORY: EXPECTED_REPOSITORY,
    WORKFLOW_REF: `${EXPECTED_REPOSITORY}/.github/workflows/${WORKFLOW_FILENAME}@refs/tags/${TAG}`,
    WORKFLOW_SHA: SHA,
    ...overrides
  }
}

function makeGit({ head = SHA, tagged = SHA, ancestor = true } = {}) {
  return (args) => {
    if (args[0] === 'fetch') return ''
    if (args[0] === 'rev-parse' && args[2] === 'HEAD') return head
    if (args[0] === 'rev-parse' && args[2] === `refs/tags/${TAG}^{commit}`) return tagged
    if (args[0] === 'merge-base' && args[1] === '--is-ancestor') {
      if (!ancestor) throw new Error('not an ancestor')
      return ''
    }
    throw new Error(`unexpected git command: ${args.join(' ')}`)
  }
}

function makeRegistryDoc(version = '9.8.7') {
  return {
    name: PACKAGE_NAME,
    'dist-tags': { latest: version },
    versions: {
      [version]: {
        dist: {
          integrity: 'sha512-test',
          attestations: {
            url: `https://registry.npmjs.org/-/npm/v1/attestations/${PACKAGE_NAME}@${version}`,
            provenance: { predicateType: 'https://slsa.dev/provenance/v1' }
          }
        }
      }
    }
  }
}

test('G1: accepts only stable vX.Y.Z tags', () => {
  for (const tag of ['v0.5.3', 'v1.0.0', 'v10.20.30']) {
    const parsed = parseStableTag(tag)
    assert.equal(parsed.tag, tag)
    assert.equal(parsed.version, tag.slice(1))
  }
  for (const tag of [
    '1.2.3',
    'v01.2.3',
    'v1.02.3',
    'v1.2.3-beta.1',
    'v1.2.3+build',
    'v1.2',
    'v1.2.3.4',
    'V1.2.3',
    'v1.2.3 ',
    ''
  ]) {
    assert.equal(parseStableTag(tag), null, `应拒绝标签 ${JSON.stringify(tag)}`)
  }
})

test('version comparison is numeric rather than lexical', () => {
  assert.equal(compareVersions('0.5.10', '0.5.9'), 1)
  assert.equal(compareVersions('1.0.0', '0.99.99'), 1)
  assert.equal(compareVersions('0.5.2', '0.5.2'), 0)
  assert.throws(() => compareVersions('0.5', '0.5.3'))
})

test('repository URLs are normalized for comparison', () => {
  for (const raw of [
    'git+https://github.com/Jktantan/ep-field-view.git',
    'https://github.com/jktantan/ep-field-view/',
    'git@github.com:jktantan/ep-field-view.git',
    'ssh://git@github.com/jktantan/ep-field-view.git',
    'git://github.com/jktantan/ep-field-view.git'
  ]) {
    assert.equal(normalizeRepositoryUrl(raw), 'github.com/jktantan/ep-field-view', raw)
  }
  assert.equal(normalizeRepositoryUrl('https://gitlab.com/jktantan/ep-field-view'), 'gitlab.com/jktantan/ep-field-view')
  assert.equal(normalizeRepositoryUrl('not a url'), null)
})

test('G2/G3: accepts a coherent formal release', () => {
  const result = validateReleaseMetadata(makeEnv(), makePkg())
  assert.equal(result.tag, TAG)
  assert.equal(result.version, '9.8.7')
  assert.equal(result.sha, SHA)
  assert.equal(result.repository, EXPECTED_REPOSITORY)
})

test('G2/G3: rejects prerelease tags, wrong refs, provenance, and package metadata', () => {
  const cases = [
    ['prerelease tag', makeEnv({ TAG: 'v9.8.7-beta.1', RELEASE_REF: 'refs/tags/v9.8.7-beta.1' }), makePkg(), '[G1]'],
    ['missing env', makeEnv({ WORKFLOW_REF: undefined }), makePkg(), '[G2]'],
    ['ref mismatch', makeEnv({ RELEASE_REF: 'refs/heads/main' }), makePkg(), '[G2]'],
    ['repository mismatch', makeEnv({ REPOSITORY: 'other/repo' }), makePkg(), '[G3]'],
    [
      'workflow ref',
      makeEnv({ WORKFLOW_REF: `${EXPECTED_REPOSITORY}/.github/workflows/other.yml@refs/tags/${TAG}` }),
      makePkg(),
      '[G2]'
    ],
    ['workflow sha', makeEnv({ WORKFLOW_SHA: 'b'.repeat(40) }), makePkg(), '[G2]'],
    ['package version', makeEnv(), makePkg({ version: '9.8.8' }), '[G3]'],
    ['package name', makeEnv(), makePkg({ name: 'other' }), '[G3]'],
    ['private flag', makeEnv(), makePkg({ private: true }), '[G3]'],
    ['repository url', makeEnv(), makePkg({ repository: { url: 'https://github.com/other/repo.git' } }), '[G3]'],
    [
      'registry',
      makeEnv(),
      makePkg({ publishConfig: { access: 'public', registry: 'https://registry.example.com/' } }),
      '[G3]'
    ],
    ['access', makeEnv(), makePkg({ publishConfig: { access: 'restricted', registry: REGISTRY_URL } }), '[G3]'],
    [
      'provenance false',
      makeEnv(),
      makePkg({ publishConfig: { access: 'public', registry: REGISTRY_URL, provenance: false } }),
      '[G3]'
    ]
  ]
  for (const [name, env, pkg, prefix] of cases) {
    assert.throws(
      () => validateReleaseMetadata(env, pkg),
      (error) => {
        assert.ok(error.message.startsWith(prefix), `${name}: ${error.message}`)
        return true
      },
      name
    )
  }
})

test('G2: verifies tag commit, checkout SHA, and origin/main ancestry', () => {
  const calls = []
  const git = (args) => {
    calls.push(args)
    return makeGit()(args)
  }
  assert.deepEqual(verifyGitState({ tag: TAG, sha: SHA, git }), { head: SHA, tagged: SHA })
  const fetchCall = calls.find((args) => args[0] === 'fetch')
  assert.ok(fetchCall.includes('--no-tags'))
  assert.ok(fetchCall.includes('origin'))
  assert.ok(fetchCall.includes(`+refs/tags/${TAG}:refs/tags/${TAG}`))
  assert.ok(fetchCall.includes('+refs/heads/main:refs/remotes/origin/main'))
  assert.throws(() => verifyGitState({ tag: TAG, sha: SHA, git: makeGit({ head: 'b'.repeat(40) }) }), /HEAD/)
  assert.throws(
    () => verifyGitState({ tag: TAG, sha: SHA, git: makeGit({ tagged: 'b'.repeat(40) }) }),
    /标签 v9\.8\.7 指向/
  )
  assert.throws(
    () => verifyGitState({ tag: TAG, sha: SHA, git: makeGit({ ancestor: false }) }),
    /不是 origin\/main 的祖先/
  )
  assert.throws(() => verifyGitState({ tag: 'v9.8', sha: SHA, git: makeGit() }), /\[G1\]/)
})

test('G5: enforces Node >= 22.14.0 and npm >= 11.5.1', () => {
  assert.doesNotThrow(() => verifyRuntimeVersions({ nodeVersion: '22.14.0', npmVersion: '11.5.1' }))
  assert.doesNotThrow(() => verifyRuntimeVersions({ nodeVersion: '24.15.0', npmVersion: '11.12.0' }))
  assert.throws(() => verifyRuntimeVersions({ nodeVersion: '22.13.9', npmVersion: '11.5.1' }), /Node\.js/)
  assert.throws(() => verifyRuntimeVersions({ nodeVersion: '22.14.0', npmVersion: '11.5.0' }), /npm/)
  assert.throws(() => verifyRuntimeVersions({ nodeVersion: 'invalid', npmVersion: '11.5.1' }), /无法识别/)
})

test('G4: registry metadata must be new and greater than latest', () => {
  const doc = { name: PACKAGE_NAME, 'dist-tags': { latest: '0.5.9' }, versions: { '0.5.9': {} } }
  assert.deepEqual(evaluateRegistryDocument(doc, '0.5.10'), { version: '0.5.10', latest: '0.5.9' })
  assert.throws(() => evaluateRegistryDocument(doc, '0.5.9'), /已存在/)
  assert.throws(() => evaluateRegistryDocument(doc, '0.5.8'), /必须大于/)
  const existing = { name: PACKAGE_NAME, 'dist-tags': { latest: '0.5.9' }, versions: { '0.5.9': {}, '0.6.0': {} } }
  assert.throws(() => evaluateRegistryDocument(existing, '0.6.0'), /已存在/)
  assert.throws(
    () => evaluateRegistryDocument({ ...doc, 'dist-tags': { latest: '0.6.0-beta.1' } }, '0.5.10'),
    /dist-tags\.latest/
  )
  assert.throws(() => evaluateRegistryDocument({ ...doc, name: 'other' }, '0.5.10'), /包名不匹配/)
  assert.throws(() => evaluateRegistryDocument({ ...doc, versions: undefined }, '0.5.10'), /versions/)
})

test('G4: pre-publish registry query handles 404, 200, and errors', async () => {
  const fetch404 = async () => ({ status: 404 })
  assert.deepEqual(await checkRegistryNotPublished({ version: '0.5.10', fetchImpl: fetch404 }), {
    version: '0.5.10',
    latest: null
  })
  let calledUrl
  const fetch200 = async (url) => {
    calledUrl = url
    return {
      status: 200,
      json: async () => ({ name: PACKAGE_NAME, 'dist-tags': { latest: '0.5.9' }, versions: { '0.5.9': {} } })
    }
  }
  assert.deepEqual(await checkRegistryNotPublished({ version: '0.5.10', fetchImpl: fetch200 }), {
    version: '0.5.10',
    latest: '0.5.9'
  })
  assert.equal(calledUrl, `https://registry.npmjs.org/${PACKAGE_NAME}`)
  const fetch500 = async () => ({ status: 500 })
  await assert.rejects(() => checkRegistryNotPublished({ version: '0.5.10', fetchImpl: fetch500 }), /HTTP 500/)
  const fetchThrow = async () => {
    throw new Error('network down')
  }
  await assert.rejects(
    () => checkRegistryNotPublished({ version: '0.5.10', fetchImpl: fetchThrow }),
    /查询 npm registry 失败/
  )
})

test('G6: required files follow package.json and skip wildcard exports', () => {
  const required = collectRequiredFiles(actualPkg)
  for (const file of [
    'package.json',
    'README.md',
    'LICENSE',
    'NOTICE',
    'dist/index.mjs',
    'dist/index.umd.cjs',
    'dist/index.d.ts',
    'dist/nuxt.mjs',
    'dist/nuxt.d.ts',
    'dist/style.css'
  ]) {
    assert.ok(required.includes(file), `缺少必需文件 ${file}`)
  }
  assert.ok(!required.some((file) => file.includes('*')))
})

test('G6: pack paths are normalized and traversal is rejected', () => {
  assert.equal(normalizePackPath('./dist/index.mjs'), 'dist/index.mjs')
  assert.equal(normalizePackPath('dist\\index.mjs'), 'dist/index.mjs')
  for (const value of ['/etc/passwd', '../secret', 'dist/../src/a.ts', 'dist//a', '', null]) {
    assert.equal(normalizePackPath(value), null, `应拒绝路径 ${JSON.stringify(value)}`)
  }
})

test('G6: pack output must match name/version and include required files', () => {
  const pkg = makePkg()
  const requiredFiles = collectRequiredFiles(pkg)
  const pack = {
    name: PACKAGE_NAME,
    version: '9.8.7',
    files: [...requiredFiles.map((file) => ({ path: file })), { path: 'dist/components/TextFormItem.css' }]
  }
  const result = validatePackOutput([pack], pkg, '9.8.7')
  assert.equal(result.fileCount, requiredFiles.length + 1)
  assert.throws(() => validatePackOutput([{ ...pack, version: '9.8.6' }], pkg, '9.8.7'), /打包版本/)
  const missing = { ...pack, files: pack.files.filter((entry) => entry.path !== 'dist/nuxt.mjs') }
  assert.throws(() => validatePackOutput([missing], pkg, '9.8.7'), /缺少必需文件: dist\/nuxt\.mjs/)
  for (const [path, reason] of [
    ['dist/index.mjs.map', 'source map'],
    ['src/components/TextFormItem.vue', 'excluded path src/'],
    ['.npmrc', 'local environment file'],
    ['ep-field-view-9.8.7.tgz', 'packed tarball']
  ]) {
    assert.equal(forbiddenPackReason(path), reason, path)
    assert.throws(() => validatePackOutput([{ ...pack, files: [...pack.files, { path }] }], pkg, '9.8.7'), /禁止文件/)
  }
  assert.throws(() => validatePackOutput([], pkg, '9.8.7'), /只返回一个包/)
})

test('G7: post-publish verification requires version, integrity, provenance, and latest', () => {
  const result = validatePublishedMetadata(makeRegistryDoc(), '9.8.7')
  assert.equal(result.version, '9.8.7')
  assert.equal(result.integrity, 'sha512-test')
  assert.equal(result.predicateType, 'https://slsa.dev/provenance/v1')
  assert.throws(() => validatePublishedMetadata(makeRegistryDoc(), '9.8.8'), /尚不包含/)
  const noAttestations = makeRegistryDoc()
  delete noAttestations.versions['9.8.7'].dist.attestations
  assert.throws(() => validatePublishedMetadata(noAttestations, '9.8.7'), /dist\.attestations/)
  const noIntegrity = makeRegistryDoc()
  delete noIntegrity.versions['9.8.7'].dist.integrity
  assert.throws(() => validatePublishedMetadata(noIntegrity, '9.8.7'), /dist\.integrity/)
  const wrongLatest = makeRegistryDoc()
  wrongLatest['dist-tags'].latest = '9.8.6'
  assert.throws(() => validatePublishedMetadata(wrongLatest, '9.8.7'), /dist-tags\.latest/)
})

test('G7: post-publish verification retries until registry propagates', async () => {
  const responses = [{ status: 404 }, { status: 200, json: async () => makeRegistryDoc() }]
  let index = 0
  const fetches = []
  const sleeps = []
  const logs = []
  const result = await waitForPublished({
    version: '9.8.7',
    fetchImpl: async (url) => {
      fetches.push(url)
      const response = responses[index]
      index += 1
      return response
    },
    attempts: 3,
    intervalMs: 5,
    timeoutMs: 1000,
    sleep: async (ms) => {
      sleeps.push(ms)
    },
    log: (message) => {
      logs.push(message)
    }
  })
  assert.equal(result.version, '9.8.7')
  assert.equal(index, 2)
  assert.deepEqual(sleeps, [5])
  assert.ok(fetches[0].startsWith(`https://registry.npmjs.org/${PACKAGE_NAME}?verify=`))
  assert.ok(logs.some((line) => line.includes('第 1/3 次')))
})

test('G7: post-publish verification fails after the last attempt', async () => {
  let calls = 0
  const sleeps = []
  await assert.rejects(
    () =>
      waitForPublished({
        version: '9.8.7',
        fetchImpl: async () => {
          calls += 1
          return { status: 404 }
        },
        attempts: 3,
        intervalMs: 5,
        sleep: async (ms) => {
          sleeps.push(ms)
        },
        log: () => {}
      }),
    /npm 发布后核验失败（尝试 3 次）/
  )
  assert.equal(calls, 3)
  assert.deepEqual(sleeps, [5, 5])
})

test('G7: default verification window tolerates slow registry propagation', async () => {
  let calls = 0
  const sleeps = []
  await assert.rejects(
    () =>
      waitForPublished({
        version: '9.8.7',
        fetchImpl: async () => {
          calls += 1
          return { status: 404 }
        },
        sleep: async (ms) => {
          sleeps.push(ms)
        },
        log: () => {}
      }),
    /npm 发布后核验失败（尝试 16 次）/
  )
  assert.equal(calls, 16)
  assert.equal(sleeps.length, 15)
  assert.ok(sleeps.every((ms) => ms === 15000))
})

test('local publish guard exits non-zero with bilingual guidance', () => {
  const result = spawnSync(process.execPath, [resolve(projectRoot, 'scripts/refuse-local-publish.mjs')], {
    encoding: 'utf8'
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /拒绝本地 npm publish/)
  assert.match(result.stderr, /Local npm publish is blocked/)
})

function readWorkflowStep(workflow, name) {
  const lines = workflow.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`)
  assert.notEqual(start, -1, `missing workflow step: ${name}`)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^ {6}- name: /.test(line))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

test('workflow: publishes with NPM_TOKEN and keeps provenance', () => {
  const workflow = readFileSync(resolve(projectRoot, '.github/workflows/npm-publish.yml'), 'utf8')
  const setupNode = readWorkflowStep(workflow, 'Set up Node.js')
  const preflight = readWorkflowStep(workflow, 'Verify NPM_TOKEN secret is configured')
  const publish = readWorkflowStep(workflow, 'Publish to npm with provenance')

  assert.match(setupNode, /registry-url:\s*['"]?https:\/\/registry\.npmjs\.org\/?['"]?/)
  assert.match(workflow, /^ {6}id-token: write$/m)
  assert.match(preflight, /NPM_TOKEN:\s*\$\{\{\s*secrets\.NPM_TOKEN\s*\}\}/)
  assert.doesNotMatch(preflight, /NODE_AUTH_TOKEN/)
  assert.match(publish, /NODE_AUTH_TOKEN:\s*\$\{\{\s*secrets\.NPM_TOKEN\s*\}\}/)
  assert.match(publish, /npm publish --access public --provenance --ignore-scripts/)
  assert.equal((workflow.match(/secrets\.NPM_TOKEN/g) ?? []).length, 2)
})
