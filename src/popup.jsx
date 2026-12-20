import { render } from 'preact'
import { useState, useEffect } from 'preact/hooks'
import { Download, ListChecks, FileUp, RotateCcw, BookOpen, LoaderCircle } from 'lucide-preact'
import {
  Brand,
  Local,
  Logo,
  ConversationIcon,
  Targets,
  IconButton,
  RelayActions,
  useNotice,
} from './shared.jsx'
import { compose, extract, defaultTarget, totalChars } from './relay.js'
import { isSite, ext, readTab, errors, goWorkspace, openSnapshot, saveFile, markdown } from './io.js'

function Popup() {
  const [state, set] = useState({})
  const [operation, setOperation] = useState('')
  const [target, choose] = useState('Claude')
  const [notice, notify] = useNotice()
  const { chat, id, items, error } = state
  const busy = !!operation
  const scanning = operation === 'scan'
  async function load(withHistory = false) {
    if (busy) return
    // Keep the current popover and its focused button mounted: removing them
    // shrinks Safari's popover while the injected script is running.
    setOperation(withHistory ? 'scan' : 'read')
    function fail(reason) {
      if (chat && reason !== 'changed' && reason !== 'unsupported')
        return notify('仍显示上次结果。' + errors[reason], true)
      set({ error: reason })
    }
    try {
      let tabId = id
      if (!chat) {
        const [tab] = await ext.tabs.query({ active: true, currentWindow: true })
        if (!isSite(tab?.url)) return fail('unsupported')
        tabId = tab.id
      }
      const result = await readTab(tabId, withHistory)
      if (result.error) return fail(result.error)
      if (!chat) choose(defaultTarget(result.platform))
      set({ id: tabId, chat: result, items: extract(result.messages) })
      if (chat) {
        const status = withHistory ? (result.partial ? '补读可能不完整' : '滚动补读结束') : '已重新读取'
        notify(status + '，共 ' + result.messages.length + ' 条消息')
      }
    } catch {
      fail('permission')
    } finally {
      setOperation('')
    }
  }
  useEffect(() => {
    load()
  }, [])
  const retry = error === 'empty' || error === 'changed'
  const relay = chat && compose(chat, items, target)
  const open = (q) => goWorkspace(q).catch(() => notify('无法打开整理页，请重试。', true))
  return (
    <div class="popup-shell" aria-busy={busy}>
      <header>
        <Brand />
        <Local />
      </header>
      {chat ? (
        <>
          <div class="capture">
            <h1>{chat.title}</h1>
            <div class="meta">
              <span class="origin">
                <Logo source={chat.platform} size={16} />
                <b>{chat.platform}</b>
              </span>
              <span>{chat.messages.length} 条消息</span>
              <span>{totalChars(chat).toLocaleString()} 字</span>
              <IconButton title="重新读取" aria-disabled={busy} onClick={() => load(!!chat.scanned)}>
                <RotateCcw size={15} class={busy ? 'spin' : ''} />
              </IconButton>
            </div>
            <div class="capture-help">
              <span role="status" class={!busy && chat.partial ? 'attention' : ''}>
                {scanning
                  ? '正在补读，请保持弹窗打开…'
                  : busy
                    ? '正在重新读取…'
                    : chat.partial
                      ? '可能缺少部分消息，请核对原文。'
                      : chat.scanned
                        ? '已补读，请检查首尾消息。'
                        : '仅读取页面已加载的文字。'}
              </span>
              <button
                class="link"
                aria-disabled={busy}
                onClick={() => load(true)}
                title="自动滚动当前对话，尝试加载更早的消息"
              >
                滚动补读
              </button>
            </div>
            <div class="pair" inert={busy || undefined}>
              <button
                class="btn"
                onClick={() => {
                  saveFile(chat.title, '原文', markdown(chat))
                  notify('已请求下载 Markdown 原文')
                }}
              >
                <Download size={16} />
                导出原文
              </button>
              <button
                class="btn soft"
                onClick={() =>
                  openSnapshot(chat, target, id).catch(() => open('source=' + id + '&target=' + target))
                }
              >
                <ListChecks size={17} /> 核对 {relay.count} 条要点
              </button>
            </div>
          </div>
          <section inert={busy || undefined}>
            <h2>接力到</h2>
            <Targets target={target} onChange={choose} />
            <RelayActions relay={relay} target={target} notify={notify} />
          </section>
        </>
      ) : error ? (
        <div class="empty">
          <ConversationIcon small />
          <h1>{retry ? (error === 'empty' ? '还没读到消息' : '对话已切换') : '让新对话接着聊'}</h1>
          <p>{errors[error]}</p>
          {retry && (
            <button class="btn primary" disabled={busy} onClick={() => load()}>
              <RotateCcw size={16} />
              {busy ? '正在检测…' : '重新检测'}
            </button>
          )}
          <button class={retry ? 'btn plain' : 'btn primary'} onClick={() => open('import=1')}>
            <FileUp size={17} />
            导入对话
          </button>
          {!retry && (
            <button class="btn plain" onClick={() => open('demo=1')}>
              <BookOpen size={16} />
              体验旅行示例
            </button>
          )}
        </div>
      ) : (
        <p class="loading">
          <LoaderCircle class="spin" size={19} />
          读取对话中…
        </p>
      )}
      {notice}
    </div>
  )
}
render(<Popup />, document.getElementById('app'))
