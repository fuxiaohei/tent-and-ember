#!/usr/bin/env node
/**
 * macOS 发布包构建（NSGo v0.6.0 临时护栏）。
 *
 * 上游 NSGo v0.6.0 `cmd/nsgo/build.go` 的 plistHead 直接把 `{{.Name}}` 写进
 * XML，没有转义 `&`；品牌名 `Tent & Ember` 会生成非法 Info.plist（plutil 报
 * unknown ampersand-escape）。等 NSGo 升级修复后本脚本可退役，当前用它：
 *   1. `nsgo build -target macos -release -installers=false` 只出 .app；
 *   2. 修补每个 app 的 Info.plist（裸 `&` → `&amp;`），ad-hoc 重签并校验；
 *   3. 可选（默认）用 hdiutil 重新打 dmg，保证 dmg 里也是修补后的 app。
 *
 * 用法：`node scripts/package-macos.mjs [--no-dmg] [其余参数透传 nsgo build]`
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..')
const projectDir = join(repoRoot, 'cmd', 'tiny-town')
const passthrough = process.argv.slice(2)
const wantDmg = !passthrough.includes('--no-dmg')
const buildArgs = [
  'tool',
  'nsgo',
  'build',
  '-target',
  'macos',
  '-release',
  '-installers=false',
  ...passthrough.filter((arg) => arg !== '--no-dmg'),
]

console.log('[package-macos] go ' + buildArgs.join(' '))
execFileSync('go', buildArgs, { cwd: projectDir, stdio: 'inherit' })

const nsgoYAML = readFileSync(join(projectDir, 'nsgo.yaml'), 'utf8')
const projectValue = (key) => {
  const match = nsgoYAML.split('\n').map((line) => line.match(new RegExp(`^${key}:\\s*(.+?)\\s*$`))).find((m) => m !== null)
  return match?.[1]
}
const projectName = projectValue('name')
const projectVersion = projectValue('version')
if (!projectName) throw new Error('[package-macos] nsgo.yaml 缺 name')
if (!projectVersion) throw new Error('[package-macos] nsgo.yaml 缺 version')
const distDir = join(projectDir, 'dist')
const apps = []
for (const entry of readdirSync(distDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const prefix = `${projectName}-${projectVersion}-macos_`
  if (!entry.name.startsWith(prefix)) continue
  const platform = entry.name.slice(prefix.length)
  if (platform !== 'arm64' && platform !== 'x64') continue
  const dir = join(distDir, entry.name)
  for (const appName of readdirSync(dir)) {
    if (!appName.endsWith('.app')) continue
    apps.push({ dir: entry.name, appName, appPath: join(dir, appName), platform: `macos_${platform}` })
  }
}
if (apps.length === 0) {
  throw new Error(`[package-macos] dist 下没找到 macOS .app（${distDir}）`)
}

// XML 文本里不是合法字符引用的裸 & 补成 &amp;（已是 &amp; / &#...; 的保持）。
function patchXmlAmpersands(path) {
  const before = readFileSync(path, 'utf8')
  const after = before.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
  if (after !== before) writeFileSync(path, after)
  return after !== before
}

for (const { appName, appPath } of apps) {
  const plist = join(appPath, 'Contents', 'Info.plist')
  if (!existsSync(plist)) throw new Error(`[package-macos] 缺 ${plist}`)
  const patched = patchXmlAmpersands(plist)
  console.log(`[package-macos] ${appName}: Info.plist ${patched ? '已修补裸 &' : '无需修补'}`)
  if (process.platform === 'darwin') {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' })
    execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' })
    execFileSync('plutil', ['-lint', plist], { stdio: 'inherit' })
  }
}

if (wantDmg) {
  if (process.platform !== 'darwin') {
    throw new Error('[package-macos] 重新打 dmg 需要 macOS（hdiutil）；非 macOS 请加 --no-dmg')
  }
  const releasesDir = join(distDir, 'releases')
  mkdirSync(releasesDir, { recursive: true })
  for (const { appName, appPath, platform } of apps) {
    const dmgPath = join(releasesDir, `tent-ember-${projectVersion}-${platform.replace('_', '-')}.dmg`)
    const shaPath = `${dmgPath}.sha256`
    const staging = mkdtempSync(join(tmpdir(), 'tent-ember-dmg-'))
    try {
      execFileSync('ditto', [appPath, join(staging, appName)], { stdio: 'inherit' })
      symlinkSync('/Applications', join(staging, 'Applications'))
      execFileSync(
        'hdiutil',
        [
          'create',
          '-volname',
          'Tent & Ember',
          '-srcfolder',
          staging,
          '-ov',
          '-format',
          'UDZO',
          dmgPath,
        ],
        { stdio: 'inherit' },
      )
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
    const digest = createHash('sha256').update(readFileSync(dmgPath)).digest('hex')
    writeFileSync(shaPath, `${digest}  ${dmgPath.split('/').at(-1)}\n`)
    console.log(`[package-macos] dmg → ${dmgPath}`)
  }
}
console.log('[package-macos] 完成')
