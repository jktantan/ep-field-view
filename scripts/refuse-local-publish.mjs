#!/usr/bin/env node

// 中文：阻止在本地或通过 release-it 直接 npm publish；唯一发布者是 GitHub Actions。
// English: Block direct npm publish locally or via release-it; GitHub Actions is the only publisher.
console.error(
  [
    '[release-gate] 拒绝本地 npm publish。',
    '[release-gate] 唯一发布者是 GitHub Release 触发的 .github/workflows/npm-publish.yml。',
    '[release-gate] 请先推送 main，再用 pnpm release 创建正式 GitHub Release；等待 Actions 发布并核验。',
    '',
    '[release-gate] Local npm publish is blocked.',
    '[release-gate] The only publisher is .github/workflows/npm-publish.yml, triggered by a formal GitHub Release.',
    '[release-gate] Push main, run pnpm release to create a formal GitHub Release, then wait for Actions to publish and verify.',
    '',
    'See RELEASING.md and developer/development/releasing.md.'
  ].join('\n')
)
process.exit(1)
