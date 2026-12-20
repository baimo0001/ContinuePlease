# ContinuePlease · AI 对话接力助手

AI 对话太长或额度用完时，用 ContinuePlease 把当前对话交给新窗口。支持在 ChatGPT、Claude 和 Gemini 之间接力。

- 导出当前对话的 Markdown 原文。长对话可以滚动补读。
- 提取个人要求、关键数据、已完成事项和下一步。已弃用方案单独标记，复制前可核对和编辑。
- 在浏览器内生成接力提示词和 JSON 备份。整理和生成过程均在本地完成。

## 下载与试用

| 下载 | 用途 |
| --- | --- |
| [ContinuePlease-0.1.4.zip](https://github.com/baimo0001/ContinuePlease/releases/download/v0.1.4/ContinuePlease-0.1.4.zip) | Safari 临时加载。Chrome 和 Edge 解压后用开发者模式加载。 |
| [ContinuePlease.html](https://github.com/baimo0001/ContinuePlease/releases/download/v0.1.4/ContinuePlease.html) | 下载后在浏览器打开，体验示例，或手动导入对话。 |

浏览器安装步骤、隐私说明和已知限制见 [本地试用说明](TESTING.md)，安装包校验文件见 [GitHub Release](https://github.com/baimo0001/ContinuePlease/releases/tag/v0.1.4)。

整理页和扩展弹窗的布局、颜色、字号与无障碍检查记录见 [设计说明](design.md)。

## 构建

使用 Node.js 22 或更新版本。首次运行安装依赖和对应的 Playwright 浏览器。

```sh
npm ci
npx playwright install chromium webkit
npm run package
```

- `npm run build` 输出可加载的 `dist/ContinuePlease/` 和单文件 `dist/ContinuePlease.html`。两者使用同一套整理逻辑，不依赖外部 CDN。
- `npm test` 运行核心逻辑和权限测试。`npm run test:ui` 使用构建产物运行浏览器测试。`npm run check` 先构建，再运行这两组测试。
- `npm run package` 在通过检查后创建 `outputs/` 目录中的本地试用包。在 macOS 上还使用 Command Line Tools 编译 WKWebExtension 检查程序，验证 ZIP、图标、弹窗和工作页。用 WKWebView 模拟新旧两种 ChatGPT 网页，再从弹窗经 activeTab 和 scripting 读取。此附加检查需要提供 WKWebExtension 的 macOS 15.4 或更新版本 SDK。
- 所有测试只使用虚构对话与隔离的测试浏览器。浏览器测试通过临时调试会话模拟点击扩展图标，检查 Markdown 实际下载。复制及目标地址采用测试替身记录参数，避免改写用户剪贴板和向平台发送聊天。整理页和离线页均禁止对外发起接口请求。

## 源码索引

| 模块 | 职责 |
| --- | --- |
| `src/manifest.json`、`src/capture.js` | MV3 权限、三个站点的选择器、分角色提取与可选滚动补读。注入函数必须自包含。 |
| `src/io.js` | 临时快照交接、导入导出、目标地址和剪贴板。快照只在弹窗和整理页之间传递。 |
| `src/relay.js` | 中文及基础英文分类、冲突过滤、精简和提示词。 |
| `src/popup.jsx`、`src/workspace.jsx` | 轻量弹窗与完整整理页，界面组件和样式位于同级文件。 |
| `tests/` | 核心逻辑、两种浏览器引擎、三站网页结构、空页面重试、虚拟列表和原生 WebKit 检查。 |

## ChatGPT 读取兼容性

部分 ChatGPT 页面将提问和回复放在同一个对话轮次下，旧的角色属性可能全部缺失。样例结构参考[跨浏览器页面记录](https://github.com/JoonJ14/ai-conversation-navigator/blob/main/DOM-REFERENCE.md#chatgpt)和[新版界面兼容性报告](https://github.com/steipete/oracle/issues/517)。测试内容均为虚构。读取时优先限制在活动对话区域内，通过消息气泡、回复正文或带角色的单元识别发言人。保留旧版属性支持，不按奇偶位置猜测角色。

平台图标来自 [Lobe Icons](https://github.com/lobehub/lobe-icons)，用于识别兼容平台。其他图标来自 Lucide。依赖许可随扩展附在 `NOTICES.txt`。

## 长对话与弹窗回归测试

`tests/scroll.js` 提供虚拟滚动和分批加载历史两种样例。后者共 68 轮、136 条消息，包含完全相同的回复。测试逐条核对原文、发言人和顺序，检查历史加载停滞时的缺失提示、扫描中切换网页以及恢复阅读位置。弹窗测试检查重新读取时按钮保持挂载、高度稳定、所选目标不变，补读后的刷新沿用补读模式。原生 WebKit 测试还会在模拟标签页增添发言后点击重新读取，核对更新前后的尺寸和消息数。
