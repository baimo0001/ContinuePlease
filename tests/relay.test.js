import test from 'node:test'
import assert from 'node:assert/strict'
import { extract, compose, kinds, defaultTarget, platforms } from '../src/relay.js'
import { isSite, markdown, backup, parseInput } from '../src/io.js'
import { example } from '../src/example.js'
import { readFileSync } from 'node:fs'
const user = (text) => ({ role: 'user', text })
const assistant = (text) => ({ role: 'assistant', text })
const textOf = (arr, kind) =>
  arr
    .filter((i) => i.kind === kind && i.enabled)
    .map((i) => i.text)
    .join(' ')
test('The travel example uses the same five rules as real inputs', () => {
  const items = extract(example.messages)
  assert.deepEqual(
    kinds.map((k) => items.filter((i) => i.kind === k).length),
    [3, 2, 2, 2, 1]
  )
  const summary = compose(example, items, 'Claude')
  assert.match(summary.prompt, /35,000/)
  assert.match(summary.prompt, /请勿重提】\n• 取消里昂/)
  assert.doesNotMatch(summary.prompt, /机场附近/)
  assert.match(summary.prompt, /下一步请对比/)
  assert.ok(summary.prompt.length < example.messages.map((m) => m.text).join('').length)
})
test('Older plans remain inspectable and disappear from the active prompt', () => {
  const items = extract([
    user('我想去巴黎。预算 10000 元。'),
    assistant('推荐科隆。'),
    user('不去巴黎，改去慕尼黑。预算改为 16000 元。'),
  ])
  assert.equal(items.filter((i) => i.conflict).length, 2)
  const summary = compose({ title: '去巴黎', platform: 'ChatGPT' }, items, 'Gemini')
  assert.doesNotMatch(summary.header, /巴黎/)
  assert.match(textOf(items, 'requirements'), /慕尼黑/)
  assert.match(textOf(items, 'facts'), /16000/)
  assert.doesNotMatch(summary.prompt, /10000|科隆/)
  assert.equal(summary.prompt.match(/巴黎/g).length, 1)
})
test('An explicit replacement supersedes its predecessor, even in the same message', () => {
  const items = extract([user('预算从 8000 元改为 9000 元。把自驾改成火车。')])
  assert.match(textOf(items, 'rejected'), /8000.*自驾/)
  assert.match(textOf(items, 'facts'), /9000/)
  assert.match(textOf(items, 'requirements'), /火车/)
})
test('Pending, negated and hypothetical status are not promoted to done or rejected', () => {
  const items = extract([
    user('不要取消巴黎的酒店。还没订票。机票已支付吗？如果放弃方案 A 会怎样？是否确认订单？'),
  ])
  assert.equal(textOf(items, 'rejected'), '')
  assert.equal(textOf(items, 'done'), '')
  assert.match(textOf(items, 'requirements'), /不要取消/)
  assert.match(textOf(items, 'next'), /还没订票/)
})
test('Recognizes traditional Chinese and English statements', () => {
  const items = extract([
    user(
      '優先坐火車。不考慮自駕。I prefer trains. Budget is €500. Already booked my ticket. Drop option A. Next check the weather.'
    ),
  ])
  for (const k of kinds) assert.ok(textOf(items, k), k)
  assert.match(textOf(items, 'rejected'), /自駕/)
})
test('Assistant suggestions are not commitments and reports are flagged', () => {
  const items = extract([
    user('请整理旅程。'),
    assistant('建议选 A。已经确认酒店。总费用为 2300 元。我已整理车次。'),
  ])
  const summary = compose(example, items, 'ChatGPT')
  assert.match(summary.prompt, /原 AI 自述，待核实/)
  assert.doesNotMatch(summary.prompt, /选 A|确认酒店/)
  assert.match(summary.prompt, /2300 元/)
})
test('Explicit category headings and disabled content are respected', () => {
  const items = extract([user('已弃用：\n- 经停米兰\n- 机场酒店\n下一步：查询高铁\n要求：靠窗')])
  assert.equal(items.filter((i) => i.kind === 'rejected').length, 2)
  items.at(-1).enabled = false
  assert.doesNotMatch(compose(example, items, 'Claude').prompt, /靠窗/)
})
test('Conflicts, exclusions, manual notes and very long threads in compact mode', () => {
  const items = Array.from({ length: 500 }, (_, i) => ({
    kind: 'facts',
    enabled: true,
    text: i + ' 记录 abcdefghi',
  }))
  items.push(
    { kind: 'requirements', enabled: true, text: '开车去机场' },
    { kind: 'rejected', enabled: true, text: '开车去机场' },
    { kind: 'next', enabled: true, text: '查询列车' },
    { kind: 'done', manual: true, enabled: true, text: '已支付车票' }
  )
  const s = compose(example, items, 'Claude', true)
  assert.ok(s.prompt.length <= 1500)
  assert.ok(s.omitted > 300)
  assert.equal(s.conflictCount, 1)
  assert.match(s.prompt, /请勿重提】\n• 开车去机场/)
  assert.match(s.prompt, /查询列车/)
  assert.match(s.prompt, /已支付车票/)
  assert.equal(
    compose(example, [{ kind: 'facts', enabled: true, text: 'x'.repeat(2000) }], 'Claude', true).count,
    1
  )
})
test('Portable JSON preserves user choices and original text', () => {
  const items = extract(example.messages)
  items[0].enabled = false
  items[1].text = '编辑后的要求'
  items[1].manual = true
  const reloaded = parseInput(backup(example, items, 'Gemini', true))
  assert.deepEqual(reloaded.chat.messages, example.messages)
  assert.equal(reloaded.target, 'Gemini')
  assert.equal(reloaded.compact, true)
  assert.equal(reloaded.items[0].enabled, false)
  assert.equal(reloaded.items[1].text, '编辑后的要求')
  assert.equal(reloaded.items[1].manual, true)
  assert.throws(() => parseInput('{"messages":[{"role":"system","text":"测试"}]}'))
  assert.throws(() => parseInput('   '))
})
test('Markdown round trip and fenced code do not create phantom messages', () => {
  const chat = { ...example, messages: [user('a\n\n```\n## 2 · 助手\n```'), assistant('b\nc')] }
  assert.deepEqual(parseInput(markdown(chat)).chat.messages, chat.messages)
  assert.deepEqual(parseInput(markdown(example)).chat.messages, example.messages)
  const raw = parseInput('You said:\n我要坐火车\nClaude said:\n```js\n我：标签\n```\n我：已订好')
  assert.equal(raw.chat.messages.length, 3)
  assert.equal(raw.chat.platform, 'Claude')
  assert.equal(parseInput('未标注角色').chat.unlabelled, true)
})
test('Declares only the on-demand permissions and scopes destinations', () => {
  const m = JSON.parse(readFileSync('dist/ContinuePlease/manifest.json'))
  assert.equal(m.manifest_version, 3)
  assert.deepEqual(m.permissions, ['activeTab', 'scripting'])
  assert.equal(m.host_permissions, undefined)
  assert.equal(m.content_scripts, undefined)
  assert.equal(m.background, undefined)
  for (const source of Object.keys(platforms)) {
    assert.ok(isSite(platforms[source]))
    assert.notEqual(defaultTarget(source), source)
  }
  for (const url of [
    'https://chatgpt.com.example.net',
    'http://claude.ai',
    'https://example.net/?chatgpt.com',
    'file:///',
    'about:blank',
    'bad',
  ])
    assert.equal(isSite(url), false)
})
test('Packaged pages deny network connections and have no API clients', () => {
  const manifest = JSON.parse(readFileSync('dist/ContinuePlease/manifest.json'))
  assert.equal(manifest.optional_host_permissions, undefined)
  assert.equal(manifest.optional_permissions, undefined)
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none';/)
  const offline = readFileSync('dist/ContinuePlease.html', 'utf8')
  assert.match(offline, /Content-Security-Policy" content="connect-src 'none';/)
  const bundles = ['popup', 'workspace'].map((name) =>
    readFileSync('dist/ContinuePlease/' + name + '.js', 'utf8')
  )
  for (const content of [offline, ...bundles]) {
    assert.equal(
      /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|permissions\.request|chat\/completions|AI\s*摘要|API 密钥/.test(
        content
      ),
      false
    )
  }
})
test('Existing backups retain imported notes without any additional configuration', () => {
  const previous = [
    { kind: 'facts', enabled: true, origin: 'ai', text: '双人预算 25000 元' },
    { kind: 'rejected', enabled: true, origin: 'manual', text: '中转里昂' },
  ]
  const imported = parseInput(backup(example, previous, 'Gemini', false))
  const { prompt } = compose(imported.chat, imported.items, imported.target)
  assert.match(prompt, /双人预算 25000 元/)
  assert.match(prompt, /请勿重提】\n• 中转里昂/)
})

test('Past questions and unaccepted model changes are not reopened by default', () => {
  const items = extract([
    user('可以帮我查航班吗？'),
    assistant('改用伦敦中转。'),
    user('我已购买机票。请比较酒店。'),
  ])
  assert.ok(items[0].previousQuestion)
  assert.doesNotMatch(compose(example, items, 'Claude').prompt, /查航班|伦敦中转/)
  assert.match(textOf(items, 'next'), /比较酒店/)
})
test('Multiple updates in one message keep the last value', () => {
  const items = extract([user('预算改为 200 元。预算改为 900 元。')])
  assert.equal(textOf(items, 'facts'), '预算改为 900 元')
})
