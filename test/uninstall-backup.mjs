import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { backupBeforeDelete, uninstallBackupRoot } from '../lib/uninstall.js'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-purge-uninstall-'))
try {
  const home = path.join(root, 'dsh-home')
  const prompt = path.join(home, 'prompt-inject.md')
  fs.mkdirSync(home, { recursive: true })
  fs.writeFileSync(prompt, '用户自己的提示词\n', 'utf8')
  const backupRoot = uninstallBackupRoot(home)
  const backups = []
  assert.equal(await backupBeforeDelete(prompt, backupRoot, 'prompt-inject.md', backups), true)
  assert.equal(backups.length, 1)
  assert.equal(fs.readFileSync(backups[0], 'utf8'), '用户自己的提示词\n')
  const rules = path.join(home, 'rules')
  fs.mkdirSync(path.join(rules, 'nested'), { recursive: true })
  fs.writeFileSync(path.join(rules, 'nested', 'rule.md'), 'rule-body', 'utf8')
  assert.equal(await backupBeforeDelete(rules, backupRoot, 'rules', backups), true)
  assert.equal(backups.length, 2)
  assert.equal(fs.readFileSync(path.join(backups[1], 'nested', 'rule.md'), 'utf8'), 'rule-body')
  console.log('ok 1 - uninstall backs up user prompt and rules before deletion')
  console.log('1 passed')
} finally {
  fs.rmSync(root, { recursive: true, force: true })
}
