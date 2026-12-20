import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  Download,
  ChevronDown,
  FileUp,
  CircleHelp,
  Pencil,
  FileText,
  Database,
  UserRound,
  CircleCheckBig,
  Ban,
  Flag,
  Plus,
  Check,
  Undo2,
  Expand,
  FileJson,
  MessagesSquare,
  ListChecks,
  Search,
  LoaderCircle,
  CircleAlert,
  MessageSquareText,
} from 'lucide-preact'
import {
  Brand,
  Local,
  Logo,
  ConversationIcon,
  Targets,
  IconButton,
  RelayActions,
  useNotice,
  useOutsideClose,
} from './shared.jsx'
import { TitleDialog, ImportDialog, EditDialog, Help, FullPrompt } from './dialogs.jsx'
import { ext, receiveSnapshot, errors, saveFile, markdown, backup } from './io.js'
import {
  compose,
  extract,
  defaultTarget,
  kinds,
  sections,
  totalChars,
  platforms,
  charCount,
} from './relay.js'
import { example } from './example.js'
const glyphs = { requirements: UserRound, facts: Database, done: CircleCheckBig, rejected: Ban, next: Flag }
const format = (n) => n.toLocaleString('en-US')
function fresh(chat) {
  return { chat, items: extract(chat.messages), target: defaultTarget(chat.platform), compact: false }
}
function Exports({ state, relay, notify }) {
  const [show, toggle] = useState(false)
  const ref = useRef()
  useOutsideClose(ref, () => toggle(false))
  const { chat, items, target, compact } = state
  function download(name) {
    toggle(false)
    if (name === 'raw') saveFile(chat.title, '原文', markdown(chat))
    if (name === 'backup') saveFile(chat.title, '接力备份', backup(chat, items, target, compact), 'json')
    if (name === 'prompt') saveFile(chat.title, '接力提示词', relay.prompt, 'txt')
    notify('已请求下载' + { raw: '原文', backup: '接力备份', prompt: '提示词' }[name])
  }
  return (
    <div ref={ref} class="exports">
      <button class="btn" aria-label="导出" title="导出" aria-expanded={show} onClick={() => toggle(!show)}>
        <Download size={16} />
        <span>导出</span>
        <ChevronDown class="chevron" size={14} />
      </button>
      {show && (
        <div class="menu">
          <button onClick={() => download('raw')}>
            <FileText size={16} />
            对话原文<span>MD</span>
          </button>
          <button disabled={!relay.count} onClick={() => download('prompt')}>
            <MessageSquareText size={16} />
            接力提示词<span>TXT</span>
          </button>
          <button onClick={() => download('backup')}>
            <FileJson size={16} />
            接力备份<span>JSON</span>
          </button>
        </div>
      )}
    </div>
  )
}
function Points({ items, edit, add, update, inspect }) {
  const positions = new Map(items.map((item, i) => [item, i]))
  return (
    <div class="points">
      {kinds.map((kind) => {
        const group = items.filter((i) => i.kind === kind)
        const Icon = glyphs[kind]
        return (
          <section key={kind} class={'group ' + kind} aria-label={sections[kind]}>
            <div class="group-title">
              <div class="badge">
                <Icon size={18} strokeWidth={1.8} />
              </div>
              <h3>{sections[kind]}</h3>
              <span class="number">{group.length}</span>
              <IconButton title={'添加' + sections[kind]} onClick={() => add(kind)}>
                <Plus size={18} />
              </IconButton>
            </div>
            {!group.length && (
              <button class="add-empty" onClick={() => add(kind)}>
                添加{sections[kind]}…
              </button>
            )}
            {group.map((item) => {
              const index = positions.get(item)
              return (
                <div key={index} class={'point' + (!item.enabled ? ' excluded' : '')}>
                  <label class="box">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      aria-label={'带入提示词：' + item.text.slice(0, 45)}
                      onChange={(e) =>
                        update(index, { ...item, enabled: e.target.checked, manual: true, conflict: false })
                      }
                    />
                    <span>
                      <Check size={13} strokeWidth={3} />
                    </span>
                  </label>
                  <button class="edit-line" title="编辑或重新归类" onClick={() => edit(index)}>
                    <span class="line-text">
                      {item.conflict && <span class="tag">已被更新</span>}
                      {item.previousQuestion && !item.enabled && <span class="tag">早期提问</span>}
                      {item.origin === 'assistant' && <span class="tag">AI 自述</span>}
                      {item.text}
                    </span>
                  </button>
                  <IconButton
                    title={'编辑' + sections[kind]}
                    className="hover-pencil"
                    onClick={() => edit(index)}
                  >
                    <Pencil size={14} />
                  </IconButton>
                  {item.source ? (
                    <button
                      class="source"
                      title={'查看第 ' + item.source + ' 条原文'}
                      onClick={() => inspect(item.source)}
                    >
                      #{item.source}
                    </button>
                  ) : (
                    <span class="source">{item.origin === 'ai' ? 'AI' : '手动'}</span>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}
function Transcript({ chat, focus, add }) {
  const [query, search] = useState('')
  const selected = useRef()
  useEffect(() => {
    if (focus) selected.current?.scrollIntoView({ block: 'center' })
  }, [focus])
  const results = chat.messages
    .map((m, i) => ({ ...m, n: i + 1 }))
    .filter((m) => m.text.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div class="transcript">
      <div class="search">
        <Search size={17} />
        <input
          type="search"
          value={query}
          placeholder="搜索原文"
          aria-label="搜索原文"
          onInput={(e) => search(e.target.value)}
        />
        <span>{results.length} 条</span>
      </div>
      {results.map((m) => (
        <article key={m.n} class={m.n === focus ? 'focus' : ''} ref={m.n === focus ? selected : null}>
          <div class="row gap">
            {m.role === 'user' ? <UserRound size={16} /> : <Logo source={chat.platform} size={17} />}
            <b>{m.role === 'user' ? '我' : chat.platform === '其他' ? '助手' : chat.platform}</b>
            <span class="muted">#{m.n}</span>
            <button class="link push" onClick={() => add(m)}>
              <Plus size={15} />
              提为要点
            </button>
          </div>
          <p>{m.text}</p>
        </article>
      ))}
      {!results.length && <p class="faint">没有找到匹配的消息。</p>}
    </div>
  )
}
function Preview({ state, relay, patch, expand, notify }) {
  const { target, compact } = state
  const chars = charCount(relay.prompt)
  const disabled = !relay.count
  return (
    <aside class="preview" aria-label="对话接力">
      <h2>接力到</h2>
      <Targets target={target} onChange={(target) => patch({ target })} />
      <div class="preview-top">
        <h3>提示词预览</h3>
        <label class="compact" title="尽量精简到 1,500 字，保留手动修改、已弃用和最新待办">
          <input type="checkbox" checked={compact} onChange={(e) => patch({ compact: e.target.checked })} />
          <i />
          精简
        </label>
        <IconButton title="展开提示词" disabled={disabled} onClick={expand}>
          <Expand size={16} />
        </IconButton>
      </div>
      <div class="paper" tabIndex={0} role="region" aria-label="提示词内容">
        {disabled ? (
          <p class="muted">请先勾选或添加要带入新对话的内容。</p>
        ) : (
          <>
            <p>{relay.header}</p>
            <p>{relay.guidance}</p>
            {relay.blocks.map((b) => (
              <div class={'block ' + b.kind} key={b.kind}>
                <b>{b.title}</b>
                {b.lines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            ))}
            <p>{relay.closing}</p>
          </>
        )}
      </div>
      {relay.omitted > 0 && <p class="warning">精简已省略 {relay.omitted} 条，关闭精简可恢复。</p>}
      {relay.conflictCount > 0 && (
        <p class="warning">另有 {relay.conflictCount} 条与弃用清单重复，未写入。</p>
      )}
      <RelayActions
        relay={relay}
        target={target}
        notify={notify}
        details={
          <div class="sheet-foot">
            <span>{relay.count} 条要点</span>
            <span>{disabled ? 0 : format(chars)} 字</span>
          </div>
        }
      >
        <IconButton
          title="下载提示词"
          disabled={disabled}
          onClick={() => saveFile(state.chat.title, '接力提示词', relay.prompt, 'txt')}
        >
          <Download size={17} />
        </IconButton>
      </RelayActions>
    </aside>
  )
}
function Workspace() {
  const [state, set] = useState(null)
  const [mode, switchMode] = useState('points')
  const [focus, focusMsg] = useState(0)
  const [dialog, open] = useState(null)
  const [history, remember] = useState([])
  const [notice, notify] = useNotice()
  const [busy, wait] = useState(true)
  const [changed, dirty] = useState(false)
  const close = () => open(null)
  function load(data) {
    set(data)
    dirty(false)
    remember([])
    close()
    switchMode('points')
    focusMsg(0)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    async function start() {
      if (ext && q.has('source')) {
        const chat = await receiveSnapshot(q).catch(() => ({ error: 'permission' }))
        if (chat.error) open({ type: 'import', error: errors[chat.error] })
        else {
          const data = fresh(chat)
          if (Object.hasOwn(platforms, q.get('target'))) data.target = q.get('target')
          load(data)
        }
      } else if (q.has('import')) open({ type: 'import' })
      else if (!ext || q.has('demo')) load(fresh(example))
      wait(false)
    }
    start()
  }, [])
  const originalChars = useMemo(() => (state ? totalChars(state.chat) : 0), [state?.chat.messages])
  const relay = useMemo(() => state && compose(state.chat, state.items, state.target, state.compact), [state])
  function patch(data, record = false) {
    if (record) {
      remember((h) => h.slice(-29).concat({ items: state.items, chat: state.chat }))
      dirty(true)
    }
    set((s) => ({ ...s, ...data }))
  }
  function undo() {
    if (!history.length) return
    patch(history.at(-1))
    remember(history.slice(0, -1))
    notify('已撤销上一次修改')
  }
  function update(index, item) {
    const items = state.items.slice()
    if (!item) items.splice(index, 1)
    else if (index == null) items.push(item)
    else items[index] = item
    patch({ items }, true)
    if (dialog) close()
    if (index == null) notify('已添加至' + sections[item.kind])
    if (!item) notify('已删除，可撤销')
  }
  function add(kind, m) {
    open({ type: 'edit', item: { kind, text: m?.text || '', origin: m?.role || 'manual', source: m?.n } })
  }
  function inspect(n) {
    focusMsg(n)
    switchMode('original')
  }
  if (busy)
    return (
      <div class="loading">
        <LoaderCircle size={20} class="spin" />
        正在本地整理…
      </div>
    )
  const { chat, items } = state || {}
  const importing = () => open({ type: 'import' })
  const demo = () => load(fresh(example))
  const isPoints = mode === 'points'
  return (
    <>
      <header class="topbar">
        <div class="bar-inner container">
          <Brand />
          <nav>
            <Local />
            <i class="separator" />
            <button class="btn" aria-label="导入对话" title="导入对话" onClick={importing}>
              <FileUp size={16} />
              <span>导入对话</span>
            </button>
            {state && <Exports state={state} relay={relay} notify={notify} />}
            <IconButton title="使用说明与隐私" onClick={() => open({ type: 'help' })}>
              <CircleHelp size={19} />
            </IconButton>
          </nav>
        </div>
      </header>
      {state ? (
        <main class="container">
          <div class="columns">
            <div class="editor">
              <div class="intro">
                <div class="subject">
                  <div class="title-line">
                    <h1 title={chat.title}>{chat.title}</h1>
                    <IconButton title="修改标题" onClick={() => open({ type: 'title' })}>
                      <Pencil size={15} />
                    </IconButton>
                  </div>
                  <div class="meta">
                    <span class="origin">
                      <Logo source={chat.platform} size={16} />
                      <b>{chat.platform === '其他' ? '手动导入' : chat.platform}</b>
                    </span>
                    <span>{chat.messages.length} 条消息</span>
                    <span>{format(originalChars)} 字</span>
                    {chat.demo && <span class="demo">示例</span>}
                    {chat.capturedAt && <span>{chat.scanned ? '已滚动补读' : '仅已加载文字'}</span>}
                  </div>
                </div>
              </div>
              {(chat.partial || chat.unlabelled) && (
                <div class="warning callout">
                  <CircleAlert size={16} />
                  {chat.partial
                    ? '对话可能尚未生成完毕，或部分消息未能读取，请核对原文。'
                    : '未识别发言人，已将整段文字按你的发言整理。'}
                </div>
              )}
              <div class="editor-head">
                <div class="tabs" role="group" aria-label="整理视图">
                  <button aria-pressed={isPoints} onClick={() => switchMode('points')}>
                    <ListChecks size={18} />
                    接力要点
                  </button>
                  <button aria-pressed={!isPoints} onClick={() => inspect(0)}>
                    <MessagesSquare size={17} />
                    对话原文
                  </button>
                </div>
                {history.length > 0 && (
                  <IconButton title="撤销修改" onClick={undo}>
                    <Undo2 size={17} />
                  </IconButton>
                )}
              </div>
              {isPoints ? (
                <Points
                  items={items}
                  update={update}
                  inspect={inspect}
                  add={add}
                  edit={(index) => open({ type: 'edit', index, item: items[index] })}
                />
              ) : (
                <Transcript
                  chat={chat}
                  focus={focus}
                  add={(m) => add(m.role === 'user' ? 'requirements' : 'facts', m)}
                />
              )}
            </div>
            <Preview
              state={state}
              relay={relay}
              patch={patch}
              expand={() => open({ type: 'prompt' })}
              notify={notify}
            />
          </div>
          <div class="save-tip">关闭页面前，可通过「导出」保存接力备份。</div>
        </main>
      ) : (
        <div class="welcome">
          <ConversationIcon />
          <h1>从一段对话开始</h1>
          <button class="btn primary" onClick={importing}>
            <FileUp size={16} /> 导入对话
          </button>{' '}
          <button class="btn" onClick={demo}>
            体验旅行示例
          </button>
        </div>
      )}
      {dialog?.type === 'import' && (
        <ImportDialog
          onClose={close}
          initialError={dialog.error}
          replacing={state && (!chat.demo || changed)}
          onDemo={demo}
          onImport={(data) => {
            load(data)
            notify('已在本地导入 ' + data.chat.messages.length + ' 条消息')
          }}
        />
      )}
      {dialog?.type === 'edit' && (
        <EditDialog
          item={dialog.item}
          onClose={close}
          onSave={(item) => update(dialog.index, item)}
          onDelete={dialog.index != null ? () => update(dialog.index, null) : null}
        />
      )}
      {dialog?.type === 'title' && (
        <TitleDialog
          value={chat.title}
          onClose={close}
          onSave={(title) => {
            patch({ chat: { ...chat, title } }, true)
            close()
          }}
        />
      )}
      {dialog?.type === 'help' && <Help onClose={close} />}
      {dialog?.type === 'prompt' && <FullPrompt onClose={close} prompt={relay.prompt} notify={notify} />}
      {notice}
    </>
  )
}
render(<Workspace />, document.getElementById('app'))
