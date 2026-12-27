import { readFile, writeFile, readdir } from 'node:fs/promises'

// Keep the offline file self-contained, including notices for bundled dependencies and type.
const directory = 'dist/public/'
const shell = await readFile(directory + 'index.html', 'utf8')
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const sections = ['# UA Signal Hub: third-party notices\n\nNotices for runtime packages and type.']
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev || pkg.devOptional || pkg.optional) continue
  const dir = await readdir(path)
  const license = dir.find((n) => /^licen[cs]e(\.|$)/i.test(n))
  const name = path.split('node_modules/').at(-1)
  const terms = license ? await readFile(path + '/' + license, 'utf8') : pkg.license
  sections.push('## ' + name + ' ' + pkg.version + '\n\n' + terms.trim())
}
// Build-time packages whose output is copied into the shipped stylesheet.
for (const path of ['node_modules/tailwindcss']) {
  const pkg = lock.packages[path]
  const terms = await readFile(path + '/LICENSE', 'utf8')
  sections.push('## tailwindcss ' + pkg.version + ' (base styles in the bundled stylesheet)\n\n' + terms.trim())
}
// Copied-in source: client/src/components/ui/* was adapted from the shadcn/ui "new-york" registry.
const shadcn = `MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`
sections.push('## shadcn/ui (adapted source in client/src/components/ui)\n\n' + shadcn)
const notices = sections.join('\n\n') + '\n'
const plain = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const page = shell.replace(
  '</body>',
  () => '<template id="third-party-notices"><pre>' + plain + '</pre></template>\n</body>',
)
await writeFile(directory + 'index.html', page)
await writeFile('THIRD-PARTY-NOTICES.md', notices)
