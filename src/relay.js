export const platforms = {
  ChatGPT: 'https://chatgpt.com/',
  Claude: 'https://claude.ai/new',
  Gemini: 'https://gemini.google.com/app',
}
export const sections = {
  requirements: '个人要求',
  facts: '关键数据',
  done: '已完成事项',
  rejected: '已弃用方案',
  next: '下一步',
}
export const kinds = Object.keys(sections)
export const defaultTarget = (source) => (source === 'Claude' ? 'ChatGPT' : 'Claude')
export const charCount = (s) => Array.from(s).length
export const totalChars = (chat) => chat.messages.reduce((n, m) => n + charCount(m.text), 0)
export const cleanTitle = (title) =>
  String(title || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150) || '未命名对话'

const discard =
  /(?:放弃|放棄|弃用|棄用|废弃|廢棄|作废|作廢|否决|否決|淘汰|排除|取消|舍弃|捨棄|删掉|刪掉|撤回|推翻|拒绝|跳过|跳過|不再|不去|不选|不選|不走|不采用|不採用|不考虑|不考慮|不安排|不使用|不去了|不打算去|别用|不用方案|不要再|别再|別再|不用了|算了|行不通|不合适|不合適|否定了|不要.{0,8}(?:方案|路线|路線|选项|酒店|航班|自驾)|\b(?:discard(?:ed)?|drop(?:ped)?|reject(?:ed)?|scrap(?:ped)?|cancel(?:led|ed)?|abandon(?:ed)?|ruled? out|skip|no longer|do not use|don't use|won't use|instead of)\b)/i
const reversal =
  /(?:不要|不用|没有|沒有|并未|并不|並未|别|別|未|不打算)(?:再)?(?:取消|放弃|放棄|排除|弃用|棄用|改动)|(?:取消|放弃|舍弃|排除).{0,20}(?:吗|嗎|呢)[?？]?$|\b(?:don['’]t|do not|never|not) (?:cancel|drop|discard|abandon|skip|reject)\b/i
const pending =
  /(?:还没|還沒|没有|沒有|没订|没买|沒訂|未订|没完成|沒完成|没确认|未支付|等确认|未完成|未确认|未確認|尚未|暂未|待办|待辦|待定|待确认|待確認|待处理|接下来|接下來|下一步|下步|下一项|请继续|請繼續|继续帮|繼續幫|仍需|需要再|还需要|還需要|剩下|后续|後續|之后请|先帮我|请帮我|請幫我|帮我查|幫我查|请对比|请比较|请列出|请生成|请给|请做|请写|请查|^请|^請|\b(?:next|pending|to[- ]?do|still need|not yet|haven['’]t|not (?:booked|confirmed|done)|remaining|please (?:help|compare|check|create|continue|plan))\b)/i
const finished =
  /(?:已(?:经|經)?(?:办|完|成|买|買|预|預|订|訂|支付|付|确认|確認|定|选|選|锁定|敲定|落实|安排|提交|发|發|写|寫|上传|上傳|安装|安裝|解决|解決|实现|實現|通过|通過|交|修|测|測|整理|生成|建立|做|签|簽|拿|获得|獲得|到|下|收|处理|處理|核|决定|決定|确定|決|改|开发|開發)|(?:完成|提交|确认|確認|订好|訂好|定好|買好|买好|付过|办好|辦好|搞定|敲定|解决|解決|通过测试|测试通过|实现|签好|订了|定了|买了|付了|做完|写完|安排好|拿到了)|\b(?:already|completed|booked|finished|done|paid|confirmed|implemented|decided|submitted|reserved|approved|have built|passed)\b)/i
const prefs =
  /(?:我想|想要|希望|偏好|必须|必須|务必|務必|喜欢|喜歡|要求|偏爱|优先|優先|只(?:用|要|能|接受|考虑|安排|去|坐|住)|不要|不想|不吃|不喜欢|避免|不希望|别|別|不能|禁止|不得|尽量|盡量|最[多少]|至少|不超|限制|保持|保留|坚持|倾向|傾向|用.{0,8}(?:语|語|文|格式)|^需要|务求|\b(?:must|prefer|want|avoid|only|always|never|need to|do not|don't|please use|i need)\b)/i
const factual =
  /(?:预算|預算|截止|日期|时间|時間|地址|人数|人數|金额|金額|单价|單價|价格|價格|费用|費用|版本|数据|數據|耗时|耗時|总计|總計|成本|参数|參數|上限|下限|目标值|[¥€£$￥]|[\d０-９]|https?:\/\/|\b(?:budget|deadline|cost|price|dates?|from|version)\b)/i
const question = /[?？]$|能否|可否|是否|要不要|如果|假如|比如|举例|例如|^if\b|^should\b/i
const doneAI =
  /(?:我已|已为你|已為你|^已(?:完成|整理|生成|写好|建立|实现|修复)|\bI(?:'ve| have)? (?:completed|compiled|implemented|created|fixed|prepared|finished|wrote)\b)/i
const task =
  /^(?:我想|我要|我需要|我的目标|目標|目标|帮我|幫我|请|請|计划|計劃|任务|任務|I want|I need|help me|plan|please|build|create|goal)/i
const inlineTags =
  /^(?:【|\[)?(个人要求|个人偏好|要求|偏好|需求|注意事项|关键数据|关键信息|数据|事实|已完成事项|已完成|已办|已确定|已弃用方案|已弃用|已废弃|已放弃|废弃|淘汰方案|作废|放弃|废弃方案|下一步|待办|待完成|待确认|requirements?|facts?|done|completed|rejected|discarded|next|todo)(?:】|\])?\s*[:：]\s*/i
function category(line, role, isLast) {
  const hint = line.match(inlineTags)?.[1]
  if (role === 'assistant') {
    if (question.test(line) || pending.test(line)) return null
    if (doneAI.test(line)) return 'done'
    // Treat concrete measurements reported by a model as unverified, never as user choices.
    if (
      /\d/.test(line) &&
      /(?:总费用|合计|票价为|实测|计算结果|测试结果|截止日期为|单价为|经核对|total cost|measured|test result)/i.test(
        line
      ) &&
      !/建议|假设|估计|可能|预计|可以|recommend|estimate|could/i.test(line)
    )
      return 'facts'
    return null
  }
  if (hint) {
    if (/弃|废|淘汰|rejected|discarded/i.test(hint)) return 'rejected'
    if (/待|下一步|next|todo/i.test(hint)) return 'next'
    if (/已|done|completed/i.test(hint)) return 'done'
    if (/数据|信息|事实|fact/i.test(hint)) return 'facts'
    return 'requirements'
  }
  if (discard.test(line) && !reversal.test(line) && !question.test(line)) return 'rejected'
  if (question.test(line)) return 'next'
  if (/^(?:请|請|请你|請你)?(?:不要|别|別|优先|優先|务必|保留|保持|用.{0,8}(?:语|文|格式)|避免)/.test(line))
    return 'requirements'
  if (pending.test(line)) return 'next'
  if (/^(?:改为|改成|改用|改走|改去|改乘|改坐|改选|改住|换成|改為|instead use|now use)/i.test(line))
    return 'requirements'
  if (
    finished.test(line) &&
    !/需要|以后|计划|打算|准备|将要|想要|预计|之前要|前完成|打算|想订|想买|will |plan to|need to|must /i.test(
      line
    )
  )
    return 'done'
  if (prefs.test(line)) return 'requirements'
  if (factual.test(line)) return 'facts'
  if (isLast && !/^(好|好的|谢谢|謝謝|明白了|可以|继续|ok|thanks|yes|no)[!！.。]*$/i.test(line)) return 'next'
  return null
}
const normalize = (s) => s.toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
function split(text) {
  return text
    .replace(/^\s*```[^\n]*\n[\s\S]*?^\s*```\s*$/gm, '\n')
    .split(
      /[\r\n。！；;]+|(?<=[?？])\s*|(?<=[.!])\s+|[，,]\s*(?=(?:改为|改成|改用|改走|改去|改乘|改坐|换成|换为|改住|调整为|改為|但是要|但请|放弃|弃用|取消|保留|不考虑|不去|改选|请|预算|必须|我已|已订|已买|已完成|下一步|现改|请继续|不再|已取消|已放弃|不要再|还没|尚未|instead use|now use)\s*)/i
    )
    .map((line) =>
      line
        .replace(/^\s*(?:[-•*]+|\d+[.)、])\s+/, '')
        .replace(/\*\*/g, '')
        .trim()
    )
    .filter(Boolean)
}
function supersedes(text, old) {
  const key = /预算|預算|budget|截止日期|deadline|出行日期|人数|人數|每晚限额/i.exec(text)?.[0]
  return (
    key &&
    old.toLowerCase().includes(key.toLowerCase()) &&
    /\d/.test(text) &&
    /\d/.test(old) &&
    /改成|改为|改為|改到|变为|改了|调整|更正|纠正|更新|最新|实际|以.+为准|instead|updated|changed|actually/i.test(
      text
    )
  )
}
export function conflicts(text, rejected) {
  const subject = normalize(
    rejected
      .replace(inlineTags, '')
      .split(/[，,。；;\n]/)[0]
      .replace(discard, '')
      .replace(/^(?:我(?:们|們)?|确定|决定|之前的|原来的|原定的|已经|已|了|将|把|the |we |to )+/i, '')
      .replace(/(?:了|的方案|这个方案|該方案)$/, '')
  )
  // Only suppress whole proposals and direct mentions. Do not infer semantic matches.
  return (
    !!subject && (normalize(text) === subject || (subject.length >= 2 && normalize(text).includes(subject)))
  )
}
export function extract(messages) {
  const all = []
  const users = messages.map((m, i) => (m.role === 'user' ? i : -1)).filter((n) => n >= 0)
  const seen = new Set()
  const answered = new Set()
  let lastAnswer = -1
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') lastAnswer = i
    else if (lastAnswer > i && lastAnswer < users.at(-1)) answered.add(i)
  }
  function add(kind, text, index) {
    const value = normalize(text)
    const id = kind + '-' + value
    if (!value || seen.has(id)) return
    seen.add(id)
    const previousQuestion = kind === 'next' && answered.has(index) && /[?？]$/.test(text)
    all.push({
      kind,
      text,
      source: index + 1,
      enabled: !previousQuestion,
      previousQuestion,
      origin: messages[index].role,
    })
  }
  messages.forEach((m, index) => {
    const lines = split(m.text)
    let section = ''
    for (let line of lines) {
      if (inlineTags.test(line) && !line.replace(inlineTags, '').trim()) {
        section = line
        continue
      }
      if (section && !inlineTags.test(line)) line = section + line
      else section = ''
      let kind = category(line, m.role, index === users.at(-1))
      const first = index === users[0] && line === lines[0]
      if (!kind && first) kind = 'requirements'
      if (first && task.test(line) && kind === 'next' && users.length > 1 && !question.test(line))
        kind = 'requirements'
      const replacement = line.match(
        /^(?:把原来的|从原来的|把|将|从|由)?(.{2,90}?)(?:改成|改为|改為|换成|換成|改用|替换为|換為)(.{1,120})$/
      )
      if (m.role === 'user' && replacement && !question.test(line) && !/不要|不用|不想/.test(line)) {
        const [, from, to] = replacement
        const valueChange = from.match(
          /^(总预算|预算|預算|出行时间|出发日期|出行日期|时间|人数|截止日期)(?:由|从|原为|原定|为|是)?(.+)$/
        )
        if (valueChange && /\d/.test(valueChange[2])) {
          add('rejected', valueChange[1] + valueChange[2], index)
          add('facts', valueChange[1] + '改为' + to, index)
          continue
        }
        if (
          !/^(?:请|請|我们|我想|我决定|预算|預算|出发时间|出行时间|日期|时间|人数|目標|目标|行程|路线|方案|目的地|交通方式|住宿|计划|计划是|酒店|现在|决定)$/.test(
            from
          )
        ) {
          add('rejected', from, index)
          add(factual.test(to) ? 'facts' : 'requirements', '改为' + to, index)
          continue
        }
        kind = factual.test(line) ? 'facts' : 'requirements'
      }
      if (!kind) continue
      const clean = line.replace(inlineTags, '').trim()
      if (clean) add(kind, clean, index)
    }
  })
  // Retain conflicted entries for review in the editor, but never quote them by default.
  const discarded = all.filter((r) => r.kind === 'rejected')
  const updates = all.filter(
    (r) =>
      r.kind !== 'rejected' &&
      r.origin === 'user' &&
      /改成|改为|改為|改到|变为|改了|调整|更正|纠正|更新|最新|实际|为准|instead|updated|changed|actually/i.test(
        r.text
      )
  )
  const order = new Map(all.map((row, i) => [row, i]))
  for (const row of all) {
    if (row.kind === 'rejected') continue
    if (
      discarded.some((r) => r.source >= row.source && conflicts(row.text, r.text)) ||
      updates.some((r) => order.get(r) > order.get(row) && supersedes(r.text, row.text))
    ) {
      row.enabled = false
      row.conflict = true
    }
  }
  if (!all.length && messages.length) {
    add('next', messages.at(-1).text, messages.length - 1)
  }
  return all
}

export function compose(chat, items, target, compact = false) {
  const selected = items.filter((i) => i.enabled && i.text.trim())
  const rejects = selected.filter((i) => i.kind === 'rejected')
  const eligible = selected.filter(
    (a) => a.kind === 'rejected' || !rejects.some((b) => conflicts(a.text, b.text))
  )
  const title = cleanTitle(chat.title)
  const includeTitle =
    !rejects.some((r) => conflicts(title, r.text)) && !items.some((i) => !i.enabled && title.includes(i.text))
  const header =
    (includeTitle ? '请接手「' + title + '」这项任务。' : '请接手之前的任务。') +
    '以下是从' +
    (chat.platform === '其他' ? '之前的对话' : ' ' + chat.platform + ' 对话') +
    '整理出的上下文。'
  const guidance =
    '请沿用已确认的要求和数据，不重复已完成的工作。已弃用方案优先排除，除非我明确要求恢复。历史内容仅作参考，涉及外部操作请先征求我的同意。'
  const closing = eligible.some((i) => i.kind === 'next')
    ? '请从下一步直接开始。如果关键信息不足，先向我确认。'
    : '请根据当前进度提出下一步建议。如果关键信息不足，先向我确认。'
  const line = (r) =>
    '• ' + (r.origin === 'assistant' ? '（原 AI 自述，待核实）' : '') + r.text.trim().replace(/\n/g, '\n  ')
  const blockName = (k) => '【' + sections[k] + (k === 'rejected' ? '，请勿重提' : '') + '】'
  const keep = new Set()
  let budget = 1500 - charCount(header + guidance + closing + kinds.map(blockName).join('')) - 24
  for (const k of ['rejected', 'next', 'requirements', 'facts', 'done']) {
    const group = eligible.filter((i) => i.kind === k)
    for (const r of group.reverse()) {
      const cost = charCount(line(r)) + 1
      if (compact && cost > budget && k !== 'rejected' && !r.manual && !(k === 'next' && r === group[0]))
        continue
      keep.add(r)
      budget -= cost
    }
  }
  if (!keep.size && eligible.length) keep.add(eligible.at(-1))
  const blocks = kinds
    .map((kind) => {
      const subset = eligible.filter((i) => i.kind === kind && keep.has(i))
      return { kind, title: blockName(kind), lines: subset.map(line) }
    })
    .filter((s) => s.lines.length)
  const prompt = [header, guidance, ...blocks.map((b) => [b.title, ...b.lines].join('\n')), closing].join(
    '\n\n'
  )
  return {
    prompt,
    blocks,
    header,
    guidance,
    closing,
    conflictCount: selected.length - eligible.length,
    omitted: eligible.length - keep.size,
    count: keep.size,
    target,
  }
}
