import { useRef, useState } from 'preact/hooks'
import {
  Upload,
  BookOpen,
  Copy,
  FileText,
  ShieldCheck,
  ArrowUpRight,
  Trash2,
  Check,
  Ban,
  FileJson,
} from 'lucide-preact'
import { Modal } from './shared.jsx'
import { platforms, kinds, sections, charCount, cleanTitle } from './relay.js'
import { clipboard, parseInput } from './io.js'

export function ImportDialog({ onClose, onImport, onDemo, replacing, initialError }) {
  const [raw, set] = useState('')
  const [label, name] = useState('')
  const [platform, choose] = useState('其他')
  const [error, warn] = useState(initialError)
  const file = useRef()
  async function readFile(f) {
    if (!f) return
    try {
      if (f.size > 16 * 1024 * 1024) throw new Error('文件超过 16 MB，请先分段导入。')
      const source = await f.text()
      set(source)
      name(f.name)
      warn('')
    } catch (e) {
      warn(e.message)
    }
  }
  function submit(e) {
    e.preventDefault()
    try {
      onImport(parseInput(raw, label, platform))
    } catch (e) {
      warn(e.message)
    }
  }
  return (
    <Modal title="导入对话" onClose={onClose}>
      <form
        onSubmit={submit}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          readFile(e.dataTransfer.files[0])
        }}
      >
        <div class="import-actions">
          <button type="button" class="btn" onClick={() => file.current.click()}>
            <Upload size={16} />
            <span>{label || '选择文件'}</span>
          </button>
          <input
            ref={file}
            hidden
            type="file"
            accept=".md,.txt,.json"
            onChange={(e) => {
              readFile(e.target.files[0])
              e.target.value = ''
            }}
          />
          <select aria-label="对话来源" value={platform} onChange={(e) => choose(e.target.value)}>
            <option value="其他">自动识别来源</option>
            {Object.keys(platforms).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        <label>
          对话原文
          <textarea
            rows="9"
            value={raw}
            onInput={(e) => set(e.target.value)}
            placeholder={
              '可粘贴对话，也可以拖入 TXT、Markdown 或接力备份 JSON。\n\n我：我需要一份旅行计划。\nChatGPT：打算去哪些城市？\n我：取消里昂中转，改去巴黎。'
            }
          />
        </label>
        <p class="faint">用「我：」「助手：」区分发言。没有角色标签时，整段文字按你的发言处理。</p>
        {replacing && <p class="warning">导入或载入示例会替换本页内容，请先导出需要保留的备份。</p>}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button class="btn plain" type="button" onClick={onDemo}>
            <BookOpen size={16} />
            旅行示例
          </button>
          <button class="btn primary" disabled={!raw.trim()} type="submit">
            {replacing ? '替换并整理' : '导入并整理'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export function EditDialog({ item, onSave, onClose, onDelete }) {
  const [kind, choose] = useState(item.kind)
  const [text, set] = useState(item.text)
  return (
    <Modal title={onDelete ? '编辑要点' : '添加要点'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim())
            onSave({
              ...item,
              kind,
              text: text.trim(),
              manual: true,
              enabled: kind !== item.kind || !onDelete || item.enabled,
              conflict: false,
            })
        }}
      >
        <label>
          归类
          <select value={kind} onChange={(e) => choose(e.target.value)}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {sections[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          内容
          <textarea
            rows="5"
            autoFocus
            value={text}
            onInput={(e) => set(e.target.value)}
            placeholder="写下需要带到下一段对话的信息…"
          />
        </label>
        {kind === 'rejected' ? (
          <p class="faint">这条内容将列入请勿重提的清单。可以补充弃用原因。</p>
        ) : (
          <button type="button" class="btn plain warn-btn" onClick={() => choose('rejected')}>
            <Ban size={16} />
            标为已弃用
          </button>
        )}
        <footer>
          {onDelete && (
            <button type="button" class="btn plain warn-btn" onClick={onDelete}>
              <Trash2 size={16} />
              删除
            </button>
          )}
          <div class="row gap push">
            <button type="button" class="btn" onClick={onClose}>
              取消
            </button>
            <button disabled={!text.trim()} class="btn primary">
              保存
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  )
}
export function TitleDialog({ value, onSave, onClose }) {
  const [title, set] = useState(value)
  return (
    <Modal title="修改对话标题" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(cleanTitle(title))
        }}
      >
        <label>
          标题也会写进接力提示词
          <input autoFocus maxLength="150" type="text" value={title} onInput={(e) => set(e.target.value)} />
        </label>
        <footer>
          <button class="btn" type="button" onClick={onClose}>
            取消
          </button>
          <button class="btn primary" disabled={!title.trim()}>
            保存
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export function FullPrompt({ onClose, prompt, notify }) {
  const [error, warn] = useState('')
  const area = useRef()
  return (
    <Modal title="接力提示词" onClose={onClose} wide>
      <textarea ref={area} class="full-text" readOnly value={prompt} aria-label="完整提示词" />
      {error && <p role="alert">{error}</p>}
      <footer>
        <span class="muted">{charCount(prompt).toLocaleString()} 字</span>
        <button
          class="btn primary"
          onClick={async () => {
            try {
              await clipboard(prompt)
              onClose()
              notify('已复制接力提示词')
            } catch {
              area.current.select()
              warn('内容已选中，请按 ⌘C 或 Ctrl+C 复制。')
            }
          }}
        >
          <Copy size={16} />
          复制提示词
        </button>
      </footer>
    </Modal>
  )
}
export function Help({ onClose }) {
  return (
    <Modal title="使用 ContinuePlease" onClose={onClose}>
      <div class="help">
        <section>
          <h3>
            <FileText /> 读取与导出
          </h3>
          <p>
            打开 ChatGPT、Claude 或 Gemini 的对话，点击浏览器扩展图标。选择「导出原文」下载
            Markdown。扩展只能读取页面已加载的文字，可在弹窗点击「滚动补读」，尝试加载较早的对话。请检查首尾和顺序。图片、附件和其他分支需要另行保存。
          </p>
        </section>
        <section>
          <h3>
            <Check /> 核对要点
          </h3>
          <p>
            点击文字可编辑、重新归类或标为已弃用，取消勾选可从提示词中移除。点击消息编号能回看原文，也可以把原文直接添加到任意分类。较早且已有回复的问题默认不勾选。本地规则可能漏掉信息，特别是省略主语的句子和口语中的否定。
          </p>
        </section>
        <section>
          <h3>
            <ArrowUpRight /> 接力给另一个 AI
          </h3>
          <p>
            选好目标后，点击「复制并打开」，在新对话框用 ⌘V 或 Ctrl+V
            粘贴，核对后发送。原文不会随提示词一起发送。精简模式优先保留已弃用、手动编辑及最新待办，字数可能超过
            1,500。
          </p>
        </section>
        <section>
          <h3>
            <FileJson /> 保存进度
          </h3>
          <p>
            通过「导出」保存接力备份，之后可导入 JSON 继续编辑。备份包含完整原文和未勾选的项目，请妥善保管。
          </p>
        </section>
        <section>
          <h3>
            <ShieldCheck /> 隐私
          </h3>
          <p>
            整理和生成提示词都在浏览器内完成，不会自动发送对话。刷新或关闭页面会丢失未导出的修改。复制的内容可能保留在系统剪贴板中。
          </p>
        </section>
      </div>
      <footer>
        <button class="btn primary push" onClick={onClose}>
          知道了
        </button>
      </footer>
    </Modal>
  )
}
