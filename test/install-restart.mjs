import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hotInstallRestartDecision } from '../lib/install-restart.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const watcher = path.join(root, 'scripts', 'restart-on-update.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-purge-watch-'))

function writeProfile(home, { version = '', selected = true, dependency = 'file:/tmp/dsh-purge-safe.tgz' } = {}) {
  const profileDir = path.join(home, 'profiles', 'desktop')
  fs.mkdirSync(profileDir, { recursive: true })
  fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-desktop',
    dependencies: dependency ? { 'dsh-purge-safe': dependency } : {},
    dsh: { profile: { bundles: selected ? ['dsh-purge-safe'] : [] } },
  }, null, 2), 'utf8')
  if (version) {
    const pkgDir = path.join(profileDir, 'node_modules', 'dsh-purge-safe')
    fs.mkdirSync(pkgDir, { recursive: true })
    fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name: 'dsh-purge-safe', version, description: '兼容维护测试' }), 'utf8')
  }
}

function run(args, options = {}) {
  return spawnSync(process.execPath, [watcher, ...args], { encoding: 'utf8', windowsHide: true, timeout: options.timeout ?? 15000 })
}

const cases = []
try {
  const readyHome = path.join(tmp, 'ready')
  writeProfile(readyHome, { version: '2.0.6' })
  const ready = run(['--profile', 'desktop', '--dsh-home', readyHome, '--version', '2.0.6', '--timeout', '2000', '--delay', '10', '--poll', '50', '--dry-run'])
  assert.equal(ready.status, 0, ready.stderr || ready.stdout)
  assert.match(ready.stdout, /兼容维护测试|ready: dsh-purge-safe@2\.0\.6 selected=true/)
  assert.match(ready.stdout, /dry-run: would restart DSH/)
  assert.ok(fs.existsSync(path.join(readyHome, 'dsh-purge-safe', 'restart-watch.log')))
  cases.push('UTF-8 profile inspection and dry-run readiness')

  const oldHome = path.join(tmp, 'old')
  writeProfile(oldHome, { version: '2.0.5' })
  const old = run(['--profile', 'desktop', '--dsh-home', oldHome, '--version', '2.0.6', '--timeout', '250', '--delay', '10', '--poll', '40', '--dry-run'])
  assert.equal(old.status, 2, old.stderr || old.stdout)
  assert.match(old.stdout, /timeout: installed=2\.0\.5 selected=true dependency=present/)
  cases.push('timeout without restart when old version remains')

  const unselectedHome = path.join(tmp, 'unselected')
  writeProfile(unselectedHome, { version: '2.0.6', selected: false })
  const unselected = run(['--profile', 'desktop', '--dsh-home', unselectedHome, '--version', '2.0.6', '--timeout', '250', '--delay', '10', '--poll', '40', '--dry-run'])
  assert.equal(unselected.status, 2, unselected.stderr || unselected.stdout)
  assert.match(unselected.stdout, /timeout: installed=2\.0\.6 selected=false/)
  cases.push('selected bundle is required before restart')

  const detachedHome = path.join(tmp, 'detached')
  writeProfile(detachedHome, { version: '2.0.6' })
  const detached = run(['--detach', '--dry-run', '--profile', 'desktop', '--dsh-home', detachedHome, '--version', '2.0.6', '--timeout', '3000', '--delay', '50', '--poll', '50'])
  assert.equal(detached.status, 0, detached.stderr || detached.stdout)
  const armed = /armed (\{.*\})/.exec(detached.stdout.trim().split(/\r?\n/).pop() || '')
  assert.ok(armed, detached.stdout)
  const logPath = path.join(detachedHome, 'dsh-purge-safe', 'restart-watch.log')
  const deadline = Date.now() + 10000
  let logText = ''
  while (Date.now() < deadline) {
    try { logText = fs.readFileSync(logPath, 'utf8') } catch { /* worker may still be starting */ }
    if (logText.includes('dry-run: would restart DSH')) break
    spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},100)'])
  }
  assert.match(logText, /watch started pid=/)
  assert.match(logText, /dry-run: would restart DSH/)
  cases.push('detached worker starts and completes a dry-run')

  const pkgFile = path.join(tmp, 'hot', 'package.json')
  fs.mkdirSync(path.dirname(pkgFile), { recursive: true })
  fs.writeFileSync(pkgFile, '{"name":"dsh-purge-safe","version":"2.0.6"}', 'utf8')
  const now = Date.now()
  assert.equal(hotInstallRestartDecision({ packageJsonPath: pkgFile, processStartMs: now - 60000, marginMs: 0 }).restart, true)
  assert.equal(hotInstallRestartDecision({ packageJsonPath: pkgFile, processStartMs: now + 60000, marginMs: 0 }).restart, false)
  assert.equal(hotInstallRestartDecision({ packageJsonPath: path.join(tmp, 'missing.json'), processStartMs: now }).restart, false)
  cases.push('hot-install timestamp decision')

  for (const [i, name] of cases.entries()) console.log(`ok ${i + 1} - ${name}`)
  console.log(`${cases.length} passed`)
} finally {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
}
