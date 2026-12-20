// This function is serialized by scripting.executeScript. Keep every dependency local.
export async function captureConversation(scan = false) {
  const providers = {
    'chatgpt.com': 'ChatGPT',
    'chat.openai.com': 'ChatGPT',
    'claude.ai': 'Claude',
    'gemini.google.com': 'Gemini',
  }
  const platform = providers[location.hostname]
  if (!platform || location.protocol !== 'https:') return { error: 'unsupported' }

  // ChatGPT may put a question AND its answer inside a single [data-turn-key].
  // Select the individual units in document order, including legacy messages.
  const bubble = '[data-user-message-bubble]:not([data-user-message-bubble="false"])'
  const response = '[data-response-body]'
  const chatGPTUnits = (role, body) =>
    [
      '[data-message-author-role="' + role + '"]',
      '[data-turn="' + role + '"]',
      '[data-message-role="' + role + '"]',
      '[data-content-search-unit-key$=":' + role + '"]',
      '[data-chatgpt-search-unit-key$=":' + role + '"]',
      body,
    ].join(', ')
  const selectors = {
    ChatGPT: [
      [
        chatGPTUnits('user', bubble),
        chatGPTUnits(
          'assistant',
          response + ', [data-markdown-text-style="assistant-message"], [data-dil-response]'
        ),
      ],
    ],
    Claude: [
      [
        '[data-testid="user-message"], .font-user-message, .cds-user-message-body',
        '[data-testid="assistant-message"], assistant-message, .font-claude-response, .font-claude-message, [data-is-streaming] .standard-markdown, [data-is-streaming] .prose',
      ],
      ['[data-testid="user-message"], .font-user-message, .cds-user-message-body', '[data-is-streaming]'],
      ['[data-role="user"]', '[data-role="assistant"]'],
    ],
    Gemini: [
      ['user-query', 'model-response'],
      [
        '.query-text, [data-test-id="user-query"]',
        'message-content, .model-response-text, .response-content, [data-test-id="model-response"]',
      ],
    ],
  }
  const hidden =
    'nav, aside, [role="navigation"], [aria-hidden="true"], [hidden], [inert], .sr-only, .visually-hidden, [data-testid*="thinking"], model-thoughts, .thoughts-container'
  const skip =
    hidden +
    ', script, style, svg, noscript, textarea, button, [role="button"], input, select, form, [contenteditable="true"], [data-testid*="copy"], .cdk-visually-hidden, .katex-html' +
    (platform === 'ChatGPT'
      ? ', [role="toolbar"], [role="dialog"], dialog, [role="textbox"], [data-app-action-timeline-scroll][role="presentation"], h4[data-conversation-role]'
      : '')
  function visible(node) {
    if (node.closest(hidden)) return false
    if (node.checkVisibility && node.checkVisibility({ visibilityProperty: true })) return true
    for (let p = node; p; p = p.parentElement) {
      const styles = getComputedStyle(p)
      if (styles.display === 'none' || styles.visibility === 'hidden') return false
    }
    return true
  }
  function chatRoot() {
    // During navigation an old, inactive timeline can coexist with the current one.
    for (const selector of [
      '[data-app-action-timeline-scroll][role="region"]',
      '[data-thread-find-target="conversation"]',
      'main, [role="main"]',
    ]) {
      const candidates = Array.from(document.querySelectorAll(selector)).filter(
        (node) => !node.closest(skip) && visible(node)
      )
      // A live but empty timeline is still loading. Never fall back to another
      // conversation elsewhere on the page while waiting for its contents.
      if (candidates.length)
        return candidates.find((el) => el.querySelector(selectors.ChatGPT[0].join(', '))) || candidates[0]
    }
    return document
  }
  function read(node) {
    const clone = node.cloneNode(true)
    clone.querySelectorAll(skip).forEach((el) => el.remove())
    function walk(el) {
      if (el.nodeType === Node.TEXT_NODE) {
        // HTML indentation between blocks is not part of the message. Keep
        // inline spaces and leave preformatted code to the PRE handler below.
        if (
          !el.nodeValue.trim() &&
          el.previousSibling?.matches?.('p, div, pre') &&
          el.nextSibling?.matches?.('p, div, pre')
        )
          return ''
        return el.nodeValue
      }
      if (el.nodeType !== Node.ELEMENT_NODE) return ''
      const name = el.tagName
      if (name === 'BR') return '\n'
      if (name === 'PRE') {
        const code = el.querySelector('code') || el
        const lang = code.className.match?.(/language-([\w+#-]+)/)?.[1] || ''
        const fence = '`'.repeat(
          (code.textContent.match(/`+/g) || []).reduce((max, s) => Math.max(max, s.length + 1), 3)
        )
        return '\n' + fence + lang + '\n' + code.textContent.trimEnd() + '\n' + fence + '\n'
      }
      if (name === 'IMG') return el.alt ? '[' + el.alt + ']' : ''
      if (name === 'ANNOTATION') return el.textContent
      if (el.matches('.katex-mathml')) return el.querySelector('annotation')?.textContent || el.textContent
      const content = Array.from(el.childNodes, walk).join('')
      if (name === 'A') {
        const url = el.getAttribute('href') || ''
        if (/^https?:\/\//i.test(url) && content && content !== url) return '[' + content + '](' + url + ')'
      }
      if (name === 'LI') return '\n- ' + content.trim() + '\n'
      if (name === 'TD' || name === 'TH') return content.trim() + '\t'
      if (/^(P|DIV|H[1-6]|UL|OL|TR|BLOCKQUOTE|SECTION)$/.test(name)) return '\n' + content + '\n'
      return content
    }
    return walk(clone)
      .replace(/\r/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }
  function chatGPTText(node, role) {
    const body = role === 'user' ? bubble : response
    if (node.matches(body)) return read(node)
    // A unit can also contain badges, tool summaries and action menus. Prefer
    // every distinct body inside it, never the same text twice via its wrappers.
    const bodies = Array.from(node.querySelectorAll(body))
    if (bodies.length)
      return bodies
        .filter((el) => !el.parentElement?.closest(body) && !el.closest(skip) && visible(el))
        .map(read)
        .filter(Boolean)
        .join('\n\n')
    const text = role === 'user' ? node.querySelector('.whitespace-pre-wrap') : null
    return read(text || node)
  }
  let root = document.querySelector('main, [role="main"]') || document
  let anchor
  function snapshot() {
    if (platform === 'ChatGPT') root = chatRoot()
    let messages = []
    for (const [human, ai] of selectors[platform]) {
      const both = human + ', ' + ai
      const nodes = Array.from(root.querySelectorAll(both)).filter(
        (node) =>
          !node.parentElement?.closest(both) &&
          (platform !== 'ChatGPT' || !node.closest(skip)) &&
          visible(node)
      )
      const found = []
      for (const node of nodes) {
        const role = node.matches(human) ? 'user' : 'assistant'
        let body = node
        if (platform === 'Gemini') {
          if (role === 'user') body = node.querySelector('.query-text') || node
          else body = node.querySelector('.response-content') || node
        }
        const text = platform === 'ChatGPT' ? chatGPTText(node, role) : read(body)
        if (text) {
          if (!anchor) anchor = node
          const frame = node.closest('[data-message-id], [data-turn-id], [data-turn-key]')
          const id = frame?.dataset.messageId || frame?.dataset.turnId || frame?.dataset.turnKey
          found.push({ role, text, id })
        }
      }
      if (found.length > messages.length) messages = found
      if (messages.some((m) => m.role === 'user') && messages.some((m) => m.role === 'assistant')) break
    }
    return messages
  }
  const initialURL = location.href
  let messages = snapshot()
  // Wait only on an empty first read. Re-query the root after each delay as
  // the web app can replace it entirely. Don't follow a change of conversation.
  if (platform === 'ChatGPT' && !messages.length) {
    for (const delay of [120, 280, 600, 1000]) {
      await new Promise((resolve) => setTimeout(resolve, delay))
      if (location.href !== initialURL) return { error: 'changed' }
      messages = snapshot()
      if (messages.length) break
    }
  }
  if (!messages.length) return { error: 'empty', platform }
  const label = document.title
    .replace(/^(ChatGPT|Claude|Google Gemini|Gemini)\s*[-–—|]\s*/i, '')
    .replace(/\s*[-–—|]\s*(ChatGPT|Claude|Google Gemini|Gemini)$/i, '')
    .trim()
  const title = label && !/^(ChatGPT|Claude|Google Gemini|Gemini)$/i.test(label) ? label : platform + ' 对话'
  let gap = false
  function waitingForHistory() {
    if (platform !== 'ChatGPT') return false
    if (root.matches?.('[aria-busy="true"]')) return true
    // Only inspect the short status area ahead of the first message. A quoted
    // loading notice in the conversation itself must not stall the scan.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const messages = selectors.ChatGPT[0].join(', ')
    for (let n = 0; n < 64; n++) {
      const part = walker.nextNode()
      if (!part || part.parentElement?.closest(messages)) break
      const label = part.nodeValue.trim()
      if (
        /^(?:loading (?:older|previous|earlier) messages|(?:正在)?(?:加载|載入)(?:更早|较早|較早|之前|历史|歷史)的?(?:消息|訊息|对话|對話))[.。…]*$/i.test(
          label
        )
      )
        return true
    }
    return false
  }
  if (scan && anchor) {
    // Read only the current conversation, then restore the user's distance from the end.
    let scroller = anchor.parentElement
    while (
      scroller &&
      !(
        scroller.clientHeight > 0 &&
        scroller.scrollHeight > scroller.clientHeight + 2 &&
        /auto|scroll|overlay/.test(getComputedStyle(scroller).overflowY)
      )
    )
      scroller = scroller.parentElement
    scroller ||= document.scrollingElement
    if (scroller && scroller.scrollHeight > scroller.clientHeight + 2) {
      const rest = scroller.scrollHeight - scroller.scrollTop
      const end = Date.now() + 20000
      const original = messages
      const same = (a, b) =>
        !!a && !!b && a.role === b.role && (a.id && b.id ? a.id === b.id : a.text === b.text)
      const move = async (top, wait) => {
        scroller.scrollTo({ top, behavior: 'instant' })
        await new Promise((resolve) => setTimeout(resolve, wait))
        if (location.href !== initialURL || !scroller.isConnected) return []
        return snapshot()
      }
      function append(next) {
        if (!next.length) {
          gap = true
          return
        }
        let size = Math.min(messages.length, next.length)
        while (size && !same(messages[messages.length - size], next[0])) size--
        while (size && !next.slice(0, size).every((m, i) => same(messages[messages.length - size + i], m)))
          size--
        if (!size) gap = true
        messages = messages.concat(next.slice(size))
      }
      try {
        let top = await move(0, 360)
        let height = scroller.scrollHeight
        let stableSince = Date.now()
        // Loading a batch can move the viewport back down. Wait for the top
        // boundary, first message and scroll height to settle together.
        while (true) {
          if (location.href !== initialURL || !scroller.isConnected) return { error: 'changed' }
          const pending = !top.length || waitingForHistory()
          const stableFor = Date.now() - stableSince
          if (Date.now() >= end || (pending && stableFor >= 3000)) {
            gap = true
            break
          }
          if (!pending && stableFor >= (platform === 'ChatGPT' ? 850 : 400) && scroller.scrollTop < 2) break
          const before = top
          top = await move(0, 225)
          if (
            scroller.scrollHeight !== height ||
            scroller.scrollTop >= 2 ||
            before.length !== top.length ||
            (top.length && !same(before[0], top[0]))
          ) {
            height = scroller.scrollHeight
            stableSince = Date.now()
          }
        }
        if (top.length) messages = top
        else gap = true
        const firstIndex = messages.findIndex((m) => same(m, original[0]))
        const alreadyPresent = firstIndex >= 0 && original.every((m, i) => same(messages[firstIndex + i], m))
        if (!alreadyPresent || rest > scroller.clientHeight + 4) {
          // Overlap adjacent viewports so identical short replies are not globally deduplicated.
          let steps = 0
          while (scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2) {
            if (location.href !== initialURL || !scroller.isConnected) return { error: 'changed' }
            if (Date.now() >= end || ++steps > 160) {
              gap = true
              break
            }
            const previous = scroller.scrollTop
            const next = await move(previous + Math.max(1, scroller.clientHeight * 0.78), 115)
            if (scroller.scrollTop <= previous + 1) {
              gap = true
              break
            }
            append(next)
            if (next.length && same(next.at(-1), original.at(-1)) && rest <= scroller.clientHeight + 4) break
          }
        }
        if (messages.length < original.length) {
          messages = original
          gap = true
        }
      } finally {
        if (location.href === initialURL && scroller.isConnected)
          scroller.scrollTo({ top: scroller.scrollHeight - rest, behavior: 'instant' })
      }
      if (location.href !== initialURL || !scroller.isConnected) return { error: 'changed' }
    } else if (waitingForHistory()) gap = true
  }
  messages = messages.map(({ role, text }) => ({ role, text }))
  return {
    platform,
    title,
    messages,
    scanned: !!scan,
    capturedAt: new Date().toISOString(),
    partial:
      gap ||
      !!root.querySelector('[data-is-streaming="true"], [data-testid="stop-button"], .streaming-animation') ||
      messages[0].role !== 'user' ||
      !messages.some((m) => m.role === 'assistant'),
  }
}
