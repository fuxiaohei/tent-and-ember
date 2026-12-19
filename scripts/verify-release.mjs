#!/usr/bin/env node
/**
 * P8.4 / P8.3 发布包与回滚 Web 归档自检（不联网、无第三方依赖）。
 *
 * 用法（仓库根或任意目录）：`node scripts/verify-release.mjs`
 * 检查：
 *  1. cmd/tiny-town/nsgo.yaml version 与 game.yaml appVersion 一致；
 *  2. dist/releases/.version 与当前版本一致，四端 10 个主包 + install 脚本齐全；
 *  3. releases/ 下每个 .sha256 与文件实际 SHA-256 一致；
 *  4. 旧 Web 回滚归档 dist/rollback/0.1.0/tent-ember-0.1.0-web.zip + .sha256 完整且校验通过；
 *  5. install.sh / install.ps1 含当前版本与 release.github；
 *  6. Web 产物 title/theme/json version 与当前版本一致。
 * 退出码：0 全过；1 有缺项/校验失败。并行观察期每周或切换前后跑一次。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..')
const projectDir = join(repoRoot, 'cmd', 'tiny-town')
const distDir = join(projectDir, 'dist')
const releasesDir = join(distDir, 'releases')
const failures = []
const checks = []

function ok(cond, label, detail = '') {
  if (cond) checks.push(label)
  else failures.push(detail ? `${label}：${detail}` : label)
}

function readYAMLValue(text, key) {
  const line = text.split('\n').map((l) => l.match(new RegExp(`^${key}:\\s*(.+?)\\s*$`))).find((m) => m !== null)
  return line?.[1] ?? ''
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function checkShaFile(path) {
  if (!existsSync(path)) {
    failures.push(`缺校验文件 ${path}`)
    return
  }
  const line = readFileSync(path, 'utf8').trim().split(/\s+/)
  const expected = line[0]
  const target = join(dirname(path), line[1] ?? path.replace(/\.sha256$/, '').split('/').pop())
  if (!existsSync(target)) {
    failures.push(`校验文件指向的包不存在 ${target}`)
    return
  }
  const actual = sha256File(target)
  ok(actual === expected, `sha256 ${target.split('/').pop()}`, `期望 ${expected}，实际 ${actual}`)
}

const nsgoYAML = readFileSync(join(projectDir, 'nsgo.yaml'), 'utf8')
const gameYAML = readFileSync(join(projectDir, 'game.yaml'), 'utf8')
const version = readYAMLValue(nsgoYAML, 'version')
const appVersion = readYAMLValue(gameYAML, 'appVersion')
ok(!!version && version === appVersion, '版本一致', `nsgo.yaml=${version} game.yaml=${appVersion}`)
ok(/github:\s*fuxiaohei\/(?:tiny-town|tent-and-ember)/.test(nsgoYAML), 'release.github 已配置')

if (!existsSync(releasesDir)) {
  failures.push(`缺发布目录 ${releasesDir}（先按 RELEASE.md 构建四端包）`)
} else {
  const releaseVersion = readFileSync(join(releasesDir, '.version'), 'utf8').trim()
  ok(releaseVersion === version, 'releases/.version 与当前版本一致', `got ${releaseVersion}, want ${version}`)
  const required = [
    `tent-ember-${version}-web.zip`,
    `tent-ember-${version}-macos-arm64.dmg`,
    `tent-ember-${version}-macos-x64.dmg`,
    `tent-ember-${version}-windows-x64-setup.exe`,
    `tent-ember-${version}-linux-x64.deb`,
    `tent-ember-${version}-linux-x64.pkg.tar.gz`,
    `tent-ember-${version}-linux-x64.AppImage`,
    `tent-ember-${version}-linux-arm64.deb`,
    `tent-ember-${version}-linux-arm64.pkg.tar.gz`,
    `tent-ember-${version}-linux-arm64.AppImage`,
    'install.sh',
    'install.ps1',
  ]
  for (const name of required) {
    const path = join(releasesDir, name)
    ok(existsSync(path) && statSync(path).size > 0, `RC 产物 ${name}`)
  }
  for (const name of readdirSync(releasesDir).filter((n) => n.endsWith('.sha256')).sort()) {
    checkShaFile(join(releasesDir, name))
  }
  // 仓库名：D1（P9.0）后为 fuxiaohei/tent-and-ember；0.1.0-rc.1 产物仍是旧名 fuxiaohei/tiny-town
  //（同一迁移中的合法历史标识，旧 URL 会 redirect），故两名皆收。
  const repoOK = (text) => text.includes(`'${version}'`) && (text.includes('fuxiaohei/tiny-town') || text.includes('fuxiaohei/tent-and-ember'))
  const installSh = readFileSync(join(releasesDir, 'install.sh'), 'utf8')
  const installPs1 = readFileSync(join(releasesDir, 'install.ps1'), 'utf8')
  ok(repoOK(installSh), 'install.sh 版本/仓库')
  ok(repoOK(installPs1), 'install.ps1 版本/仓库')

  const webDir = join(distDir, `Tent & Ember-${version}-web`)
  if (existsSync(webDir)) {
    const index = readFileSync(join(webDir, 'index.html'), 'utf8')
    ok(index.includes('<title>Tent & Ember</title>'), 'Web title Tent & Ember')
    ok(index.includes('name="theme-color" content="#eaeaea"'), 'Web theme-color #eaeaea')
    const mount = readdirSync(webDir).find((n) => /^mount\..*\.js$/.test(n))
    const mountText = mount ? readFileSync(join(webDir, mount), 'utf8') : ''
    ok(mountText.includes(`"version":"${version}"`), 'Web mount 版本号', `未在 mount 中找到 ${version}`)
  } else {
    failures.push(`缺 Web 展开目录 ${webDir}`)
  }
}

// 旧 Web 回滚归档（P8.3 保留：上一版 0.1.0 Web 包）
const rollbackBase = join(distDir, 'rollback', '0.1.0')
const rollbackZip = join(rollbackBase, 'tent-ember-0.1.0-web.zip')
ok(existsSync(rollbackZip) && statSync(rollbackZip).size > 0, '回滚 Web 归档存在')
checkShaFile(`${rollbackZip}.sha256`)
for (const name of ['install.sh', 'install.ps1']) {
  ok(existsSync(join(rollbackBase, name)), `回滚归档 ${name}`)
}

if (failures.length > 0) {
  console.error(`verify-release: FAIL（${failures.length} 项）`)
  for (const f of failures) console.error(`  ✗ ${f}`)
  process.exit(1)
}
console.log(`verify-release: PASS（${version}；${checks.length} 项检查）`)
for (const c of checks) console.log(`  ✓ ${c}`)
