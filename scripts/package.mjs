import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { zipSync, unzipSync } from 'fflate'
import { example } from '../src/example.js'
import { markdown } from '../src/io.js'
import { compose, extract } from '../src/relay.js'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const output = 'outputs'
const from = 'dist/ContinuePlease'
const version = JSON.parse(readFileSync('package.json')).version
const zip = output + '/ContinuePlease-' + version + '.zip'
mkdirSync(output, { recursive: true })
mkdirSync(output + '/预览', { recursive: true })
mkdirSync(output + '/示例', { recursive: true })
const entries = {}
function collect(dir, prefix = '') {
  for (const file of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = prefix + file.name
    if (file.name.startsWith('.')) continue
    if (file.isDirectory()) collect(dir + '/' + file.name, name + '/')
    else entries[name] = new Uint8Array(readFileSync(dir + '/' + file.name))
  }
}
collect(from)
assert.equal(JSON.parse(readFileSync(from + '/manifest.json')).version, version)
writeFileSync(zip, zipSync(entries, { level: 9, mtime: new Date(2026, 11, 18) }))
const contents = unzipSync(new Uint8Array(readFileSync(zip)))
assert.deepEqual(Object.keys(contents), Object.keys(entries))
for (const [name, data] of Object.entries(contents)) assert.deepEqual(data, entries[name])
console.log('ZIP round trip OK, ' + Object.keys(entries).length + ' files')
if (process.platform === 'darwin') {
  const bin = 'artifacts/WebKitCheck'
  execFileSync(
    'xcrun',
    [
      'clang',
      '-fobjc-arc',
      '-mmacosx-version-min=15.4',
      '-framework',
      'AppKit',
      '-framework',
      'WebKit',
      'tests/WebKitCheck.m',
      '-o',
      bin,
    ],
    { stdio: 'inherit' }
  )
  execFileSync(bin, [resolve(zip)], { stdio: 'inherit' })
}
cpSync(from, output + '/ContinuePlease', { recursive: true })
copyFileSync('dist/ContinuePlease.html', output + '/ContinuePlease.html')
for (const [name, label] of [
  ['workspace', '整理页'],
  ['popup', '扩展弹窗'],
  ['webkit-dark', '深色模式'],
]) {
  copyFileSync('artifacts/' + name + '.png', output + '/预览/' + label + '.png')
}
const prompt = compose(example, extract(example.messages), 'Claude').prompt
writeFileSync(output + '/示例/旅行对话.md', markdown(example))
writeFileSync(output + '/示例/旅行接力提示词.txt', prompt + '\n')
copyFileSync('TESTING.md', output + '/本地试用说明.md')
const hashes = [zip, output + '/ContinuePlease.html'].map(
  (file) =>
    createHash('sha256').update(readFileSync(file)).digest('hex') + '  ' + file.slice(output.length + 1)
)
writeFileSync(output + '/SHA256SUMS.txt', hashes.join('\n') + '\n')
console.log(hashes.join('\n'))
