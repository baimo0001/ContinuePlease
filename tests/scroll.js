// Render only the messages near the viewport, as a long conversation may do.
export const scrollUrl = 'https://chatgpt.com/c/scroll-demo'
export const scrollPage = (
  paired = false
) => `<!doctype html><meta charset="utf-8"><title>补读测试 - ChatGPT</title>
<main ${paired ? 'data-app-action-timeline-scroll role="region"' : ''} style="height:240px;overflow-y:auto"><div id="spacer" style="height:1980px;position:relative"></div></main>
<script>
const pane=document.querySelector('main')
function draw() {
  const first = Math.max(0,Math.floor(pane.scrollTop / 90) - 1)
  const spacer=document.getElementById('spacer')
  spacer.replaceChildren()
  for (let i=first;i<Math.min(22,first+6);i++) {
    const node=document.createElement('div')
    node.style.cssText='position:absolute;top:'+i*90+'px;height:90px'
    if (${paired}) {
      node.dataset.turnKey='pair-'+Math.floor(i/2)
      if(i%2) node.dataset.responseBody=''
      else node.dataset.userMessageBubble='true'
    } else {
      node.dataset.messageAuthorRole=i%2?'assistant':'user'
      node.dataset.messageId='m'+i
    }
    node.textContent=i%2?'已收到':i===0?'预算 6000 元':i===20?'请继续整理费用':'行程 '+i
    spacer.append(node)
  }
}
pane.addEventListener('scroll',draw)
pane.scrollTop=1740
draw()
</script>`

// Older messages arrive after the first two scroll samples. The page keeps the
// viewport anchored and virtualizes entire question/answer pairs, like ChatGPT.
export const pageHistory = (stalled = false) => `<!doctype html><meta charset="utf-8">
<main data-app-action-timeline-scroll role="region" style="height:360px;overflow-y:auto;overflow-anchor:none">
<div style="position:relative" id="history"></div></main>
<script>
;(() => {
const region = document.querySelector('main')
const list = document.getElementById('history')
let start = 60
let waiting = false
function draw() {
  list.style.height = (68-start)*144+'px'
  list.replaceChildren()
  const begin = Math.max(0,Math.floor(region.scrollTop/144)-1)
  if (start > 0 && region.scrollTop < 2) {
    const status = document.createElement('div')
    status.setAttribute('role','status')
    status.textContent = 'Loading older messages…'
    list.append(status)
    if (!waiting && !${stalled}) {
      waiting = true
      setTimeout(()=>{
        const count = Math.min(start,30)
        start -= count
        list.style.height = (68-start)*144+'px'
        region.scrollTop += count*144
        waiting = false
        draw()
      }, start === 60 ? 1050 : 540)
    }
  }
  for(let i=begin; i<Math.min(68-start,begin+5); i++){
    const turn = document.createElement('div')
    turn.dataset.turnKey = 'pair-'+(start+i)
    turn.style.cssText='position:absolute;height:144px;top:'+i*144+'px'
    turn.innerHTML='<div data-user-message-bubble>问题 '+(start+i+1)+'</div><div data-response-body>已收到</div>'
    list.append(turn)
  }
}
list.style.height = (68-start)*144+'px'
region.scrollTop = region.scrollHeight
region.addEventListener('scroll',draw)
draw()
})()
</script>`
