import { chromium, webkit } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { fixtures, fixtureHTML, timeline } from './pages.js'
import { scrollUrl, scrollPage, pageHistory } from './scroll.js'
import { captureConversation } from '../src/capture.js'
import { platforms } from '../src/relay.js'
const shots = 'artifacts/'
mkdirSync(shots, { recursive: true })
const path = resolve('dist/ContinuePlease')
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
const count = async (loc) => loc.count()
const logs = []
const errors = (page) => page.on('pageerror', (e) => logs.push(e.message))

// The browser may change appearance while a document is open. Check the first
// frame as well as the initial one, including text inside transparent controls.
async function checkReadingContrast(page) {
  const ratios = await page.evaluate(() => {
    function luminance(rgb) {
      const [r, g, b] = rgb.match(/\d+/g).map((n) => {
        const c = Number(n) / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return r * 0.2126 + g * 0.7152 + b * 0.0722
    }
    const controls = ['.edit-line', '.meta', '.paper', '.relay-actions .primary', '.hint', '.targets button']
    return controls.map((selector) => {
      let el = document.querySelector(selector)
      const text = luminance(getComputedStyle(el).color)
      while (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)') el = el.parentElement
      const fill = luminance(getComputedStyle(el).backgroundColor)
      return [selector, (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05)]
    })
  })
  for (const [selector, ratio] of ratios) assert.ok(ratio >= 4.5, selector + ' contrast ' + ratio)
}

async function popupShot(browserSession, base, name) {
  const { targetInfos } = await browserSession.send('Target.getTargets')
  const t = targetInfos.find((t) => t.url === base + '/popup.html')
  if (!t) throw Error('Missing popup target')
  const { sessionId } = await browserSession.send('Target.attachToTarget', { targetId: t.targetId })
  const msg = new Promise((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error('Popup screenshot timeout')), 3500)
    const receive = (e) => {
      if (e.sessionId !== sessionId) return
      const payload = JSON.parse(e.message)
      if (payload.id !== 1) return
      clearTimeout(limit)
      browserSession.off('Target.receivedMessageFromTarget', receive)
      if (payload.error) reject(Error(payload.error.message))
      else resolve(payload.result.data)
    }
    browserSession.on('Target.receivedMessageFromTarget', receive)
  })
  await browserSession.send('Target.sendMessageToTarget', {
    sessionId,
    message: JSON.stringify({
      id: 1,
      method: 'Page.captureScreenshot',
      params: { captureBeyondViewport: true },
    }),
  })
  writeFileSync(shots + name + '.png', Buffer.from(await msg, 'base64'))
  await browserSession.send('Target.detachFromTarget', { sessionId })
}
async function extension() {
  // Temporary browser profile and local fixtures only. No test attaches to a user's browser.
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--enable-unsafe-extension-debugging',
      '--disable-extensions-except=' + path,
      '--load-extension=' + path,
    ],
    viewport: { width: 1400, height: 958 },
  })
  ctx.setDefaultTimeout(6000)
  try {
    ctx.on('page', errors)
    const cdp = await ctx.browser().newBrowserCDPSession()
    const { extensions } = await cdp.send('Extensions.getExtensions')
    const entry = extensions.find((e) => e.path === path)
    assert.ok(entry?.enabled)
    const { id } = entry
    const base = 'chrome-extension://' + id
    const app = await ctx.newPage()
    await app.goto(base + '/workspace.html?demo=1')
    await app.locator('.editor').waitFor()
    assert.doesNotMatch(await app.locator('body').innerText(), /摘要|API 密钥/)
    await app.screenshot({ path: shots + 'workspace.png', fullPage: true })
    const outgoing = []
    await ctx.route(/^https?:/, (route) => {
      const url = route.request().url()
      if (url === 'https://chatgpt.com/c/loading')
        return route.fulfill({ contentType: 'text/html;charset=UTF-8', body: '<main></main>' })
      if (url === scrollUrl)
        return route.fulfill({ contentType: 'text/html;charset=UTF-8', body: scrollPage(true) })
      if (fixtures[url])
        return route.fulfill({ contentType: 'text/html;charset=UTF-8', body: fixtureHTML(fixtures[url]) })
      outgoing.push(url)
      return route.fulfill({ contentType: 'text/html', body: '<title>test</title>' })
    })
    const page = await ctx.newPage()
    async function open(url) {
      await page.goto(url)
      await page.bringToFront()
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] })
      const tab = targetInfos.find((t) => t.url === url)
      await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId })
      await app.waitForFunction(() =>
        chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('.capture,.empty')
      )
      return app.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0].document.body.innerText)
    }
    for (const [url, [platform]] of Object.entries(fixtures).filter(
      ([url]) => url.endsWith('/example') || url.endsWith('/timeline')
    )) {
      const text = await open(url)
      assert.match(text, /3 条消息/)
      assert.ok(text.includes(platform))
      if (platform === 'ChatGPT' && url.endsWith('/example')) {
        await popupShot(cdp, base, 'popup')
        const downloads = resolve(shots, 'downloads')
        mkdirSync(downloads, { recursive: true })
        await cdp.send('Browser.setDownloadBehavior', {
          behavior: 'allowAndName',
          downloadPath: downloads,
          eventsEnabled: true,
        })
        const download = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error('No extension export received')), 4500)
          cdp.on('Browser.downloadProgress', (e) => {
            if (e.state === 'completed') {
              clearTimeout(timeout)
              resolve(e.guid)
            }
          })
        })
        await app.evaluate(() =>
          chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('.pair .btn').click()
        )
        const raw = readFileSync(resolve(downloads, await download), 'utf8')
        assert.match(raw, /const x/)
        assert.doesNotMatch(raw, /excluded/)
      }
      const [editor] = await Promise.all([
        ctx.waitForEvent('page'),
        app.evaluate(() =>
          chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('.pair .soft').click()
        ),
      ])
      await editor.locator('.editor').waitFor()
      assert.equal(await editor.locator('h1').textContent(), '出行计划')
      assert.ok((await editor.locator('.meta').innerText()).includes(platform))
      assert.match(await editor.locator('.rejected.group').innerText(), /出租车/)
      await click(editor, '对话原文')
      assert.equal(await count(editor.locator('article')), 3)
      assert.doesNotMatch((await editor.locator('article').allTextContents()).join(''), /excluded/)
      await editor.close()
      console.log('✓ Extension action, activeTab, popup and review tab · ' + platform)
    }
    const empty = await open('https://chatgpt.com/c/loading')
    assert.match(empty, /重新检测/)
    assert.match(empty, /导入对话/)
    await popupShot(cdp, base, 'popup-retry')
    await page.locator('main').evaluate((el, html) => {
      el.innerHTML = html
    }, timeline)
    await app.evaluate(() =>
      chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('.empty .primary').click()
    )
    await app.waitForFunction(() =>
      chrome.extension
        .getViews({ type: 'popup' })[0]
        ?.document.querySelector('.capture .meta')
        ?.innerText.includes('3 条消息')
    )
    // Delay the page response. A Safari popover must not lose its triggering
    // button or resize to a loading-only view while the action is in flight.
    await page.locator('main').evaluate((el) => {
      el.replaceChildren()
    })
    const before = await app.evaluate(() => {
      const win = chrome.extension.getViews({ type: 'popup' })[0]
      const doc = win.document
      doc.querySelector('.targets button:last-child').click()
      win.refreshButton = doc.querySelector('[aria-label="重新读取"]')
      win.refreshButton.click()
      return doc.querySelector('.popup-shell').offsetHeight
    })
    await app.waitForFunction(() => {
      const doc = chrome.extension.getViews({ type: 'popup' })[0]?.document
      return !!doc?.querySelector('[aria-busy="true"], .loading')
    })
    const during = await app.evaluate(() => {
      const win = chrome.extension.getViews({ type: 'popup' })[0]
      const doc = win.document
      return [doc.querySelector('.popup-shell').offsetHeight, win.refreshButton.isConnected]
    })
    assert.deepEqual(during, [before, true], 'The popover must keep its size and the refresh control')
    await page.locator('main').evaluate((el, html) => {
      el.innerHTML = html
      el.querySelector('[role="region"]').insertAdjacentHTML(
        'beforeend',
        '<div data-response-body>已更新</div>'
      )
    }, timeline)
    await app.waitForFunction(() =>
      chrome.extension
        .getViews({ type: 'popup' })[0]
        ?.document.querySelector('.meta')
        ?.innerText.includes('4 条消息')
    )
    assert.equal(
      await app.evaluate(() => {
        const win = chrome.extension.getViews({ type: 'popup' })[0]
        return (
          win.refreshButton.isConnected &&
          win.document.querySelector('.targets button:last-child').getAttribute('aria-pressed') === 'true'
        )
      }),
      true
    )
    await app.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0].close())
    console.log('✓ ChatGPT timeline, empty-page retry without reopening popup')
    assert.match(await open(scrollUrl), /4 条消息/)
    await app.evaluate(() =>
      chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('.capture-help button').click()
    )
    await app.waitForFunction(() =>
      chrome.extension.getViews({ type: 'popup' })[0]?.document.body.innerText.includes('22 条消息')
    )
    assert.equal(await page.locator('main').evaluate((e) => e.scrollTop), 1740)
    await app.evaluate(() => {
      const doc = chrome.extension.getViews({ type: 'popup' })[0].document
      doc.querySelector('[aria-label="重新读取"]').click()
    })
    await app.waitForFunction(
      () => !!chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('[aria-busy="true"]')
    )
    await app.waitForFunction(
      () => !chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('[aria-busy="true"]')
    )
    assert.equal(
      await app.evaluate(() =>
        chrome.extension
          .getViews({ type: 'popup' })[0]
          .document.querySelector('.meta')
          .innerText.includes('22 条消息')
      ),
      true,
      'refreshing after a scan must not drop back to the last four messages'
    )
    assert.equal(await page.locator('main').evaluate((e) => e.scrollTop), 1740)
    const [review] = await Promise.all([
      ctx.waitForEvent('page'),
      app.evaluate(() =>
        chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('.pair .soft').click()
      ),
    ])
    await review.locator('.editor').waitFor()
    assert.match(await review.locator('.meta').innerText(), /22 条消息/)
    assert.match(await review.locator('.group.facts').innerText(), /6000/)
    assert.equal(await count(review.locator('.callout')), 0)
    await click(review, '对话原文')
    assert.equal(await count(review.locator('article')), 22)
    await review.close()
    console.log('✓ Virtualized 22-message thread, repeated answers, position restored and ephemeral snapshot')
    assert.deepEqual(outgoing, [])
    assert.match(await open('https://example.invalid/'), /导入对话/)
    await popupShot(cdp, base, 'popup-empty')
    await app.bringToFront()
    await app.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (s) => (window.copied = s) },
      })
      chrome.tabs.create = async ({ url }) => {
        window.destination = url
      }
    })
    for (const [name, url] of Object.entries(platforms)) {
      await click(app, name)
      await click(app, '复制并打开 ' + name)
      assert.equal(await app.evaluate(() => window.destination), url)
      assert.match(await app.evaluate(() => window.copied), /已弃用方案，请勿重提/)
    }
    console.log('✓ No outgoing requests in local mode, unsupported site fallback, all 3 destinations')
  } finally {
    await ctx.close()
  }
}

async function checkChatGPT(page) {
  await page.goto('https://chatgpt.com/c/timeline')
  const expected = [
    { role: 'user', text: '只住市中心。预算 400 元。' },
    { role: 'assistant', text: '可选地铁。' },
    { role: 'user', text: '下一步请比较价格。放弃出租车。' },
  ]
  const initial = await page.content()
  assert.deepEqual((await page.evaluate(captureConversation)).messages, expected)
  assert.equal(await page.content(), initial)
  // A page transition can leave an old timeline or a second main in the DOM.
  await page.setContent(`<main hidden>${timeline}</main><main>
      <div data-app-action-timeline-scroll role="presentation"><div data-response-body>excluded</div></div>
      <nav><div data-user-message-bubble="true">excluded</div></nav>
      <div data-message-author-role="user">excluded</div>${timeline}</main>`)
  assert.deepEqual((await page.evaluate(captureConversation)).messages, expected)
  await page.setContent(`<main>
      <div data-turn="user"><div data-message-author-role="user">A</div></div>
      <div data-chatgpt-search-unit-key="t:2:assistant"><div data-response-body><p>B</p>
        <pre><code class="language-js">1+1</code></pre></div><button>excluded</button></div>
      <div data-content-search-unit-key="t2:0:user"><span class="sr-only">excluded</span>C</div>
      <div data-message-role="assistant">D</div>
      <div data-turn-key="t3"><div data-user-message-bubble="true">E</div><div data-response-body>F</div></div>
      <div data-turn="user" aria-hidden="true">excluded</div>
      <section role="dialog"><div data-user-message-bubble="true">excluded</div></section>
      <form><div data-user-message-bubble="true">excluded</div></form>
      <div contenteditable="true"><div data-response-body>excluded</div></div>
      </main>`)
  const mixed = await page.evaluate(captureConversation)
  assert.deepEqual(
    mixed.messages.map((m) => m.role),
    ['user', 'assistant', 'user', 'assistant', 'user', 'assistant']
  )
  assert.deepEqual(
    mixed.messages.map((m) => m.text),
    ['A', 'B\n\n```js\n1+1\n```', 'C', 'D', 'E', 'F']
  )
  await page.setContent(`<main><div data-thread-find-target="conversation">
      <div data-turn-key="t1"><div data-user-message-bubble>A</div>
      <h4 data-conversation-role="assistant">ChatGPT 说：</h4>
      <div data-markdown-text-style="assistant-message">B</div></div>
      <div data-turn-key="t2"><div data-user-message-bubble>C</div>
      <div data-response-body><div data-dil-response>D</div></div></div>
      </div></main>`)
  assert.deepEqual((await page.evaluate(captureConversation)).messages, [
    { role: 'user', text: 'A' },
    { role: 'assistant', text: 'B' },
    { role: 'user', text: 'C' },
    { role: 'assistant', text: 'D' },
  ])
  await page.setContent(`<main><div data-message-role="user">stale</div>
     <div data-app-action-timeline-scroll role="region"></div></main>`)
  await page.evaluate((html) => {
    setTimeout(() => {
      document.body.innerHTML = '<main>' + html + '</main>'
    }, 300)
  }, timeline)
  assert.deepEqual((await page.evaluate(captureConversation)).messages, expected)
  await page.setContent('<main></main>')
  await page.evaluate((html) => {
    setTimeout(() => {
      history.replaceState(null, '', '/c/other')
      document.querySelector('main').innerHTML = html
    }, 60)
  }, timeline)
  assert.deepEqual(await page.evaluate(captureConversation), { error: 'changed' })
  await page.setContent(`<nav>${timeline}</nav><main>
    <div inert>${timeline}</div><form><textarea>excluded</textarea></form>
    <h4 class="sr-only" data-conversation-role="assistant">ChatGPT 说：</h4>
    <div class="markdown">excluded</div><div contenteditable="true">excluded</div></main>`)
  assert.equal((await page.evaluate(captureConversation)).error, 'empty')
}

async function checkPagedHistory(page) {
  await page.setContent(pageHistory())
  const result = await page.evaluate(captureConversation, true)
  assert.equal(result.messages.length, 136, 'all older pages must be included')
  assert.deepEqual(
    result.messages,
    Array.from({ length: 68 }, (_, i) => [
      { role: 'user', text: '问题 ' + (i + 1) },
      { role: 'assistant', text: '已收到' },
    ]).flat()
  )
  assert.equal(result.partial, false)
  assert.equal(
    await page.locator('main').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
    0
  )

  await page.setContent(pageHistory(true))
  const stalled = await page.evaluate(captureConversation, true)
  assert.equal(stalled.messages.length, 16)
  assert.equal(stalled.partial, true, 'stalled history must not be reported as complete')
  assert.equal(
    await page.locator('main').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
    0
  )

  await page.setContent(pageHistory(true))
  await page.evaluate(() => {
    document
      .querySelector('main')
      .addEventListener('scroll', () => history.replaceState(null, '', '/c/another-chat'), { once: true })
  })
  assert.equal((await page.evaluate(captureConversation, true)).error, 'changed')
}

async function browserRun(type) {
  const browser = await type.launch()
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 920 } })
  const requests = []
  ctx.on('page', errors)
  ctx.setDefaultTimeout(4800)
  try {
    await ctx.route(/^https?:/, (r) => {
      const u = r.request().url()
      if (u === scrollUrl) return r.fulfill({ contentType: 'text/html;charset=UTF-8', body: scrollPage() })
      if (fixtures[u])
        return r.fulfill({ contentType: 'text/html;charset=UTF-8', body: fixtureHTML(fixtures[u]) })
      requests.push(r.request())
      return r.abort()
    })
    const p = await ctx.newPage()
    for (const [url, [platform]] of Object.entries(fixtures)) {
      await p.goto(url)
      const result = await p.evaluate(captureConversation)
      assert.equal(result.platform, platform)
      assert.equal(result.title, '出行计划')
      assert.deepEqual(
        result.messages.map((m) => m.role),
        ['user', 'assistant', 'user']
      )
      assert.doesNotMatch(JSON.stringify(result), /excluded/)
      assert.match(result.messages[1].text, /可选地铁/)
    }
    await checkChatGPT(p)
    await p.goto(scrollUrl)
    const scan = await p.evaluate(captureConversation, true)
    assert.equal(scan.messages.length, 22)
    assert.equal(scan.partial, false)
    assert.equal(await p.locator('main').evaluate((e) => e.scrollTop), 1740)
    await checkPagedHistory(p)
    console.log(
      '✓ ' + type.name() + ' · 136 messages in order, delayed and stalled history, navigation guard'
    )
    console.log(
      '✓ ' +
        type.name() +
        ' · ' +
        Object.keys(fixtures).length +
        ' DOM fixtures, ChatGPT regressions and virtualized scroll'
    )
    await p.goto(pathToFileURL('dist/ContinuePlease.html').href)
    await p.locator('.editor').waitFor()
    assert.equal(await count(p.locator('.point')), 10)
    await checkReadingContrast(p)
    await p.setViewportSize({ width: 1280, height: 800 })
    assert.ok(
      await p.locator('.relay-actions').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight)
    )
    const paper = p.locator('.paper')
    await paper.focus()
    await p.keyboard.press('End')
    await p.waitForFunction(() => {
      const el = document.querySelector('.paper')
      return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1
    })
    await paper.evaluate((el) => {
      el.scrollTop = 0
      el.blur()
    })
    await p.setViewportSize({ width: 320, height: 720 })
    for (const size of ['16px', '32px']) {
      await p.evaluate((value) => {
        document.documentElement.style.fontSize = value
      }, size)
      assert.ok(
        await p
          .locator('.bar-inner, .point, .preview, .targets button, .relay-actions .primary')
          .evaluateAll((els) =>
            els.every(
              (el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth
            )
          )
      )
    }
    await p.evaluate(() => {
      document.documentElement.style.removeProperty('font-size')
    })
    await p.setViewportSize({ width: 390, height: 844 })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.screenshot({ path: shots + type.name() + '-mobile.png', fullPage: true })
    await p.setViewportSize({ width: 1340, height: 900 })
    await p.emulateMedia({ colorScheme: 'dark' })
    await checkReadingContrast(p)
    await p.screenshot({ path: shots + type.name() + '-dark.png', fullPage: true })
    await p.emulateMedia({ colorScheme: 'light' })
    await click(p, '导入对话')
    await p.keyboard.press('Escape')
    await p.locator('dialog').waitFor({ state: 'detached' })
    await p.locator('.facts .source').first().click()
    assert.match(await p.locator('article.focus').innerText(), /预算/)
    await p.getByLabel('搜索原文').fill('自驾')
    assert.equal(await count(p.locator('article')), 1)
    await click(p, '提为要点')
    await p.locator('dialog textarea').fill('避免夜间行车')
    await click(p, '保存')
    await click(p, '接力要点')
    assert.match(await p.locator('.paper').innerText(), /避免夜间行车/)
    await click(p, '撤销修改')
    await p.locator('.requirements .edit-line').last().click()
    await click(p, '标为已弃用')
    await click(p, '保存')
    assert.equal(await count(p.locator('.group.rejected .point')), 3)
    await click(p, '撤销修改')
    await p.locator('.facts input').last().uncheck()
    assert.doesNotMatch(await p.locator('.paper').innerText(), /35,000/)
    await click(p, '添加关键数据')
    await p.locator('dialog textarea').fill('预算 9000 元')
    await click(p, '保存')
    assert.match(await p.locator('.paper').innerText(), /9000/)
    await click(p, '展开提示词')
    assert.match(await p.locator('dialog textarea').inputValue(), /9000/)
    await click(p, '关闭')
    await click(p, 'Gemini')
    await p.getByLabel('精简').check()
    await click(p, '导出')
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      p.locator('.menu button').last().click(),
    ])
    const data = readFileSync(await download.path(), 'utf8')
    assert.equal(JSON.parse(data).target, 'Gemini')
    await click(p, '导入对话')
    await p.locator('dialog textarea').fill('我：请订机票。\nGemini：不确定价格。\n我：已经完成预订。')
    await click(p, '替换并整理')
    assert.match(await p.locator('.group.done').innerText(), /已.*完成预订/)
    await click(p, '导入对话')
    await p
      .locator('input[type=file]')
      .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(data) })
    await click(p, '替换并整理')
    assert.match(await p.locator('.paper').innerText(), /9000/)
    assert.equal(await button(p, 'Gemini').getAttribute('aria-pressed'), 'true')
    assert.equal(await count(p.locator('input[type=url],input[type=password]')), 0)
    assert.match(await p.locator('.paper').innerText(), /取消里昂/)
    await click(p, '使用说明与隐私')
    assert.match(await p.locator('dialog').innerText(), /浏览器内完成/)
    assert.doesNotMatch(await p.locator('body').innerText(), /摘要|API 密钥/)
    await click(p, '知道了')
    assert.deepEqual(requests, [])
    console.log(
      '✓ ' +
        type.name() +
        ' · local editor, responsive, search, edits, undo, transfer, JSON and no external requests'
    )
  } catch (e) {
    const p = ctx.pages()[0]
    if (p) console.error((await p.locator('body').innerText()).slice(-600))
    throw e
  } finally {
    await browser.close()
  }
}
await extension()
for (const type of [chromium, webkit]) await browserRun(type)
assert.deepEqual(logs, [])
console.log('✓ No page errors')
