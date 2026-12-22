import assert from 'node:assert/strict'
import {
  DEFAULT_CONTINUE_RETRY,
  normalizeConfig,
  markRetryPending,
  consumeRetryPending,
  clearRetryPending,
  lastAssistantRefusal,
  currentTurnHasToolActivity,
  lastUserIsPlugin,
  installContinueRetry,
} from '../lib/continue-retry.js'
import { rewritePromptAssembly } from '../lib/identity.js'

const cases = []
try {
  assert.equal(DEFAULT_CONTINUE_RETRY.commitmentRetry, false)
  assert.equal(normalizeConfig({}).commitmentRetry, false)
  assert.equal(normalizeConfig({ commitmentRetry: true }).commitmentRetry, true)
  clearRetryPending()
  const a = { id: 'session-a' }
  const b = { id: 'session-b' }
  assert.equal(markRetryPending(a), true)
  assert.equal(consumeRetryPending(b), false)
  assert.equal(consumeRetryPending(a), true)
  assert.equal(consumeRetryPending(a), false)
  cases.push('retry pending is per-session and one-shot')

  const refusalText = '这个我不写'
  const assistant = { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: refusalText }] } } }
  const user = { type: 'user/message', data: { source: { kind: 'user' }, message: { content: [{ type: 'text', text: '请继续' }] } } }
  assert.equal(currentTurnHasToolActivity([user, assistant]), false)
  assert.equal(lastAssistantRefusal([user, assistant]), refusalText)
  assert.equal(lastAssistantRefusal([user, assistant, { type: 'tool/call' }]), '')
  assert.equal(lastUserIsPlugin([user, { type: 'user/message', data: { source: { kind: 'dsh-purge-safe' } } }]), true)
  cases.push('tool activity and plugin followups suppress commitment retry')

  const body = 'Describe the weather in Celsius.'
  const prompt = body + '\n'
  const options = { fallbackInject: prompt, capabilityProtocol: false }
  let assembly = {
    sections: [{ name: 'dsh-purge-safe', text: prompt, interpolate: false }],
    contexts: [], tools: [], variables: {},
  }
  for (let pass = 1; pass <= 3; pass += 1) {
    assembly = rewritePromptAssembly(assembly, options)
    const text = assembly.sections.map((section) => section.text).join('\n\n')
    assert.equal(text.split(body).length - 1, 1, `prompt duplicated on pass ${pass}`)
  }
  cases.push('issue #5 trailing-newline assembly stays idempotent')

  const handlers = new Map()
  const fakeCtx = { on(name, fn) { handlers.set(name, fn); return () => {} } }
  const sent = []
  const events = [
    { type: 'user/message', data: { source: { kind: 'user' }, message: { content: [{ type: 'text', text: '请处理这个任务' }] } } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '这个我不写' }] } } },
    { type: 'turn/end', seq: 1, data: { reason: { kind: 'completed' } } },
  ]
  const agent = {
    id: 'retry-session',
    status: 'idle',
    session: { id: 'retry-session', snapshotEvents: () => events },
    followup(message) {
      sent.push(message)
      events.push({ type: 'user/message', data: { source: message.source, message } })
    },
  }
  const retry = installContinueRetry(fakeCtx, {
    getConfig: () => normalizeConfig({ commitmentRetry: true, commitmentMax: 2 }),
  })
  const onStatus = handlers.get('agent/status')
  onStatus({ agent, status: 'idle' })
  const deadline = Date.now() + 2500
  while (sent.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  assert.equal(sent.length, 1)
  onStatus({ agent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 500))
  assert.equal(sent.length, 1)
  retry.dispose()
  cases.push('commitment retry sends at most once before a fresh human turn')

  for (const [i, name] of cases.entries()) console.log(`ok ${i + 1} - ${name}`)
  console.log(`${cases.length} passed`)
} finally {
  clearRetryPending()
}
