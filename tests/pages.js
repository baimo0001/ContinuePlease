// The new layout groups a question and its reply under one turn key. Fixtures
// use invented content. Never copy a user's page, cookies or conversation IDs.
export const timeline = `<div data-app-action-timeline-scroll role="region">
  <div data-turn-key="pair-1">
    <div role="separator">周二</div>
    <div data-chatgpt-search-unit-key="t1:0:user">
      <div data-content-search-unit-key="t1:0:user">
        <h4 class="sr-only" data-conversation-role="user">你说：</h4>
        <div data-user-message-bubble="true"><div data-search-result-target>只住市中心。预算 400 元。</div></div>
        <div role="toolbar">excluded</div>
      </div>
    </div>
    <div data-chatgpt-search-unit-key="t1:2:assistant" data-content-search-unit-key="t1:2:assistant">
      <h4 data-conversation-role="assistant" class="sr-only">ChatGPT 说：</h4>
      <span hidden data-chatgpt-agent-turn-start></span>
      <div data-testid="thinking-block">excluded</div>
      <div data-response-body>
        <div data-markdown-copy><div data-dil-response data-dil-message-id="reply-1">
          <p>可选地铁。</p><button>excluded</button>
        </div></div>
      </div>
      <footer>excluded</footer>
    </div>
  </div>
  <div data-turn-key="pair-2">
    <div data-user-message-bubble="true">下一步请比较价格。放弃出租车。</div>
  </div>
  <form data-chatgpt-composer><div contenteditable="true" role="textbox">excluded</div></form>
</div>`
export const fixtures = {
  'https://chatgpt.com/c/example': [
    'ChatGPT',
    `<article data-turn="user"><div data-message-author-role="user"><div class="whitespace-pre-wrap">只住市中心。预算 400 元。</div></div></article>
    <div data-message-author-role="assistant"><div class="markdown"><p>可选地铁。</p><pre><code class="language-js">const x = 1\n  return x</code><button>copy code</button></pre></div></div>
    <div hidden data-message-author-role="user">excluded</div><div data-message-author-role="user">下一步请比较价格。放弃出租车。</div>`,
  ],
  'https://claude.ai/chat/example': [
    'Claude',
    `<div data-testid="user-message"><p class="font-user-message">只住市中心。预算 400 元。</p></div>
    <div data-is-streaming="false"><div class="font-claude-response"><div class="standard-markdown"><p>可选地铁。</p><button>excluded</button></div></div></div>
    <div class="font-user-message">下一步请比较价格。放弃出租车。</div>`,
  ],
  'https://gemini.google.com/app/example': [
    'Gemini',
    `<user-query><div class="query-text"><span class="cdk-visually-hidden">excluded</span><p class="query-text-line">只住市中心。预算 400 元。</p></div></user-query>
    <model-response><model-thoughts>excluded</model-thoughts><div class="response-content"><message-content>可选地铁。</message-content></div></model-response>
    <user-query><div class="query-text">下一步请比较价格。放弃出租车。</div></user-query>`,
  ],
  'https://claude.ai/chat/updated': [
    'Claude',
    `<div class="cds-user-message-body">只住市中心。预算 400 元。</div><assistant-message data-is-streaming="false"><div class="prose"><div class="standard-markdown">可选地铁。</div></div></assistant-message><div class="cds-user-message-body">下一步请比较价格。放弃出租车。</div>`,
  ],
  'https://chatgpt.com/c/alternate': [
    'ChatGPT',
    `<div data-turn="user">只住市中心。预算 400 元。</div><div data-turn="assistant">可选地铁。</div><div data-turn="user">下一步请比较价格。放弃出租车。</div>`,
  ],
  'https://gemini.google.com/app/alternate': [
    'Gemini',
    `<div class="query-text">只住市中心。预算 400 元。</div><div class="model-response-text">可选地铁。</div><div class="query-text">下一步请比较价格。放弃出租车。</div>`,
  ],
  'https://chatgpt.com/c/timeline': ['ChatGPT', timeline],
}
export const fixtureHTML = ([name, body]) =>
  '<!doctype html><meta charset="utf-8"><title>出行计划 - ' +
  name +
  '</title><nav>excluded</nav><main>' +
  body +
  '<form><textarea>excluded</textarea></form><aside><div class="query-text" data-testid="user-message" data-message-author-role="user">excluded</div></aside></main>'
