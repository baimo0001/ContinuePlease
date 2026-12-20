import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import { readFileSync as read, writeFileSync as write, mkdirSync, rmSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const path = 'dist/ContinuePlease'
rmSync(path, { recursive: true, force: true })
mkdirSync(path + '/icons', { recursive: true })
const svg = read('assets/mark.svg', 'utf8')
for (const width of [16, 32, 48, 64, 96, 128, 256, 512])
  write(
    path + '/icons/' + width + '.png',
    new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
  )
copyFileSync('src/manifest.json', path + '/manifest.json')
const licenses = [
  'node_modules/preact/LICENSE',
  'node_modules/lucide-preact/LICENSE',
  'assets/LobeIcons-LICENSE.txt',
]
  .map((file, i) => ['Preact', 'Lucide', 'Lobe Icons'][i] + '\n' + read(file, 'utf8'))
  .join('\n\n')
write(path + '/NOTICES.txt', licenses)
// Bundle relative CSS imports for both the extension and the single-file offline edition.
const css = (
  await build({
    entryPoints: ['src/style.css'],
    bundle: true,
    write: false,
    charset: 'utf8',
    target: ['chrome110', 'safari17'],
  })
).outputFiles[0].text
write(path + '/style.css', css)
const base =
  '<!doctype html>\n<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="description" content="在本地整理对话，核对要点，复制接力提示词。"><title>ContinuePlease · AI 对话接力助手</title>'
for (const name of ['popup', 'workspace']) {
  const result = await build({
    entryPoints: ['src/' + name + '.jsx'],
    write: false,
    bundle: true,
    minify: true,
    charset: 'utf8',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    target: ['chrome110', 'safari17'],
    loader: { '.svg': 'dataurl' },
    format: 'iife',
    legalComments: 'none',
  })
  const js = result.outputFiles[0].text
  const body =
    '</head><body class="' +
    name +
    '"><div id="app"></div><noscript>请启用 JavaScript，以便在本地整理对话。</noscript>'
  write(path + '/' + name + '.js', js)
  write(
    path + '/' + name + '.html',
    base +
      '<link rel="stylesheet" href="style.css"><link rel="icon" href="icons/32.png">' +
      body +
      '<script src="' +
      name +
      '.js"></script></body></html>\n'
  )
  if (name === 'workspace') {
    const icon = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
    write(
      'dist/ContinuePlease.html',
      base +
        `<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">` +
        '<link rel="icon" href="' +
        icon +
        '"><style>' +
        css +
        '</style>' +
        body +
        '<script>' +
        js.replace(/<\/script/gi, '<\\/script') +
        '</script><!--\n' +
        licenses.replaceAll('--', '- -') +
        '\n--></body></html>'
    )
  }
}
console.log('Built MV3 folder and offline HTML.')
