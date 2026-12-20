import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { MessagesSquare, ShieldCheck, Check, X, ArrowUpRight, Copy, AlertCircle } from 'lucide-preact'
import gpt from '@lobehub/icons-static-svg/icons/openai.svg'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import mark from '../assets/mark.svg'
import { platforms } from './relay.js'
import { launch, clipboard } from './io.js'

const icons = { ChatGPT: gpt, Claude: claude, Gemini: gemini }
export function Logo({ source, size = 20 }) {
  return icons[source] ? (
    <img alt="" width={size} height={size} class={'platform ' + source} src={icons[source]} />
  ) : (
    <MessagesSquare size={size} />
  )
}
export function Brand() {
  return (
    <div class="brand">
      <img width="34" height="34" alt="" src={mark} />
      ContinuePlease
    </div>
  )
}
export function Local() {
  return (
    <span class="local">
      <ShieldCheck size={16} />
      本地整理
    </span>
  )
}
export function IconButton({ title, children, className = '', ...props }) {
  return (
    <button type="button" title={title} aria-label={title} class={'icon-btn ' + className} {...props}>
      {children}
    </button>
  )
}
export function ConversationIcon({ small = false }) {
  return (
    <MessagesSquare aria-hidden="true" class="conversation-icon" size={small ? 36 : 44} strokeWidth={1.5} />
  )
}
export function Targets({ target, onChange }) {
  return (
    <div role="group" class="targets" aria-label="接力目标">
      {Object.keys(platforms).map((p) => (
        <button type="button" key={p} onClick={() => onChange(p)} aria-pressed={target === p}>
          <Logo source={p} size={20} />
          {p}
        </button>
      ))}
    </div>
  )
}
export function useNotice() {
  const [msg, set] = useState(null)
  const timer = useRef()
  function notify(text, error = false) {
    clearTimeout(timer.current)
    set({ text, error })
    timer.current = setTimeout(() => set(null), error ? 6000 : 2800)
  }
  const notice = msg && (
    <div class={'toast' + (msg.error ? ' bad' : '')} role="status">
      {msg.error ? <AlertCircle size={17} /> : <Check size={17} />} {msg.text}
    </div>
  )
  return [notice, notify]
}
export function RelayActions({ target, relay, notify, details, children }) {
  const disabled = !relay.count
  async function copy(open) {
    try {
      if (open) await launch(target, relay.prompt)
      else await clipboard(relay.prompt)
      notify(open ? '已复制，在 ' + target + ' 新对话中粘贴即可' : '已复制接力提示词')
    } catch (e) {
      notify(e.message, true)
    }
  }
  const copyButton = (
    <IconButton title="仅复制提示词" disabled={disabled} onClick={() => copy(false)}>
      <Copy size={17} />
    </IconButton>
  )
  return (
    <>
      {details && (
        <div class="preview-tools">
          {details}
          {copyButton}
          {children}
        </div>
      )}
      <div class="relay-actions">
        <button class="btn primary" disabled={disabled} onClick={() => copy(true)}>
          复制并打开 {target} <ArrowUpRight size={18} />
        </button>
        {!details && copyButton}
      </div>
      <div class="hint">在新对话中粘贴后发送，内容由你确认</div>
    </>
  )
}
export function Modal({ title, onClose, children, wide = false }) {
  const dialog = useRef()
  // Move focus and enable Escape before the first frame that follows the click.
  useLayoutEffect(() => {
    const d = dialog.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      class={wide ? 'wide' : ''}
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose()
      }}
    >
      <div class="modal-inner">
        <div class="modal-top">
          <h2>{title}</h2>
          <IconButton title="关闭" onClick={onClose}>
            <X size={19} />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function useOutsideClose(ref, onClose) {
  useEffect(() => {
    const outside = (e) => {
      if (!ref.current?.contains(e.target)) onClose()
    }
    const escape = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [onClose])
}
