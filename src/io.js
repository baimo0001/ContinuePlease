import { platforms, cleanTitle, extract, kinds, defaultTarget } from './relay.js'
import { captureConversation } from './capture.js'
export const ext = globalThis.browser?.runtime?.id
  ? globalThis.browser
  : globalThis.chrome?.runtime?.id
    ? globalThis.chrome
    : null

export async function readTab(id, scan = false) {
  if (!ext || !Number.isInteger(id) || id < 0) return { error: 'unsupported' }
  try {
    const [res] = await ext.scripting.executeScript({
      target: { tabId: id },
      func: captureConversation,
      args: [scan],
    })
    if (res.error || !res.result) throw new Error('empty response')
    return res.result
  } catch {
    return { error: 'permission' }
  }
}
export const isSite = (url) => {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      ['chatgpt.com', 'chat.openai.com', 'claude.ai', 'gemini.google.com'].includes(u.hostname)
    )
  } catch {
    return false
  }
}
export const errors = {
  changed: '页面已切换，请回到原对话后重试。',
  empty: '请打开已有文字的对话，等消息显示后再试。也可以复制对话，手动导入。',
  permission: '无法读取这个标签页。请检查网站访问权限，或复制原文后手动导入。',
  unsupported: '请在 ChatGPT、Claude 或 Gemini 的对话页打开扩展，或直接导入对话。',
}
export function workspaceHref(query = '') {
  return ext.runtime.getURL('workspace.html') + (query ? '?' + query : '')
}
export function goWorkspace(query) {
  return ext.tabs.create({ url: workspaceHref(query) })
}
// Pass a snapshot directly between extension pages. Only a random single-use key
// goes in the URL. The chat is not written to extension storage.
export async function openSnapshot(chat, target, id) {
  const key = crypto.randomUUID()
  const request = 'source=' + id + '&target=' + target + '&snapshot=' + key
  const onMessage = (msg, sender, respond) => {
    if (msg?.key !== key || sender.id !== ext.runtime.id || sender.url !== workspaceHref(request)) return
    respond(chat)
    ext.runtime.onMessage.removeListener(onMessage)
  }
  ext.runtime.onMessage.addListener(onMessage)
  try {
    await ext.tabs.create({ url: workspaceHref(request), active: false })
  } catch (e) {
    ext.runtime.onMessage.removeListener(onMessage)
    throw e
  }
  setTimeout(() => ext.runtime.onMessage.removeListener(onMessage), 15000)
}
export async function receiveSnapshot(query) {
  let data
  if (query.has('snapshot')) {
    try {
      data = await ext.runtime.sendMessage({ key: query.get('snapshot') })
    } catch {}
    const tab = await ext.tabs.getCurrent()
    if (tab?.id != null) await ext.tabs.update(tab.id, { active: true })
    history.replaceState(null, '', workspaceHref())
  }
  if (data?.messages) return data
  const fallback = await readTab(Number(query.get('source')))
  if (query.has('snapshot') && !fallback.error) fallback.partial = true
  return fallback
}
export async function clipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    const parent = document.querySelector('dialog[open]') || document.body
    parent.append(area)
    area.value = text
    area.focus()
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    if (!ok) throw new Error('复制失败，请在预览里全选并复制。')
  }
}
export async function launch(target, text) {
  await clipboard(text)
  if (ext) await ext.tabs.create({ url: platforms[target] })
  else {
    const a = document.createElement('a')
    a.href = platforms[target]
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.click()
  }
}

export function saveFile(title, label, content, type = 'md') {
  const name = cleanTitle(title)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .slice(0, 72)
  const a = document.createElement('a')
  a.download = 'ContinuePlease-' + name + '-' + label + '.' + type
  const url = URL.createObjectURL(
    new Blob([content], { type: type === 'json' ? 'application/json' : 'text/plain;charset=utf-8' })
  )
  a.href = url
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function markdown(chat) {
  return (
    '# ' +
    cleanTitle(chat.title) +
    '\n\n> ContinuePlease · ' +
    chat.platform +
    ' · ' +
    chat.messages.length +
    ' 条消息\n\n' +
    chat.messages
      .map((m, i) => '## ' + (i + 1) + ' · ' + (m.role === 'user' ? '用户' : '助手') + '\n\n' + m.text)
      .join('\n\n') +
    '\n'
  )
}
export function backup(chat, items, target, compact) {
  return JSON.stringify({ format: 'ContinuePlease/1', chat, items, target, compact }, null, 2)
}
function readJson(input) {
  const obj = JSON.parse(input)
  const data = obj.chat || obj
  const platform = Object.hasOwn(platforms, data.platform) ? data.platform : '其他'
  if (!Array.isArray(data.messages)) throw new Error('请选择 ContinuePlease 的 JSON 备份，或导入原文。')
  const messages = data.messages.map((m) => {
    if (!['user', 'assistant'].includes(m.role) || typeof m.text !== 'string' || !m.text.trim())
      throw new Error('消息格式不正确。')
    return { role: m.role, text: m.text }
  })
  if (!messages.length) throw new Error('文件中没有对话。')
  const chat = {
    title: cleanTitle(data.title),
    platform,
    messages,
    partial: !!data.partial,
    demo: !!data.demo,
    unlabelled: !!data.unlabelled,
  }
  const items =
    obj.format === 'ContinuePlease/1' && Array.isArray(obj.items)
      ? obj.items.map((i) => {
          if (!kinds.includes(i.kind) || typeof i.text !== 'string') throw new Error('接力要点格式不正确。')
          return {
            kind: i.kind,
            text: i.text,
            enabled: i.enabled !== false,
            source: Number.isInteger(i.source) && messages[i.source - 1] ? i.source : null,
            origin: ['user', 'assistant', 'manual', 'ai'].includes(i.origin) ? i.origin : 'manual',
            manual: !!i.manual,
            conflict: !!i.conflict,
            previousQuestion: !!i.previousQuestion,
          }
        })
      : extract(messages)
  return {
    chat,
    items,
    target: Object.hasOwn(platforms, obj.target) ? obj.target : defaultTarget(platform),
    compact: !!obj.compact,
  }
}
export function parseInput(raw, label = '', platform = '其他') {
  const input = raw.trim()
  if (!input) throw new Error('请粘贴对话或选择文件。')
  if (/^\{/.test(input) && (/\.json$/i.test(label) || /"(chat|messages|format)"\s*:/.test(input)))
    return readJson(input)
  const exported = input.match(/^# (.+)\r?\n\r?\n> ContinuePlease · (.+?) · \d+ 条消息/)
  if (exported) platform = Object.hasOwn(platforms, exported[2]) ? exported[2] : '其他'
  const head = exported
    ? /^## \d+ · (用户|助手)$/
    : /^(?:#{1,4}\s+)?(?:\*\*)?(用户|用戶|我|你说|你說|您说|您說|人类|人類|user|human|you(?: said)?|助手|assistant|AI|模型|chatgpt|claude|gemini|gpt)(?:\*\*)?(?:\s*(?:说|說|said))?\s*[:：]\s*(?:\*\*)?(.*)$/i
  const messages = []
  let current,
    fence = ''
  const preamble = []
  for (const line of input.split(/\r?\n/)) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1]
    if (marker) fence = fence === marker ? '' : fence || marker
    const match = !fence && line.match(head)
    if (match) {
      const role = /^(?:用户|用戶|我|[你您][说說]|人类|人類|user|human|you(?: said)?)$/i.test(match[1])
        ? 'user'
        : 'assistant'
      if (platform === '其他')
        platform = Object.keys(platforms).find((p) => p.toLowerCase() === match[1].toLowerCase()) || '其他'
      current = { role, lines: [match[2] || ''] }
      messages.push(current)
    } else if (current) current.lines.push(line)
    else if (!exported) preamble.push(line)
  }
  const parsed = messages
    .map((m) => ({ role: m.role, text: m.lines.join('\n').trim() }))
    .filter((m) => m.text)
  const unlabelled = !parsed.length
  if (!unlabelled && preamble.join('').trim())
    parsed.unshift({ role: 'user', text: preamble.join('\n').trim() })
  if (unlabelled) parsed.push({ role: 'user', text: input })
  const title = exported?.[1] || label.replace(/\.(md|txt|json)$/i, '') || '导入的对话'
  const chat = { platform, title: cleanTitle(title), messages: parsed, unlabelled }
  return { chat, items: extract(parsed), target: defaultTarget(platform), compact: false }
}
