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
const notices = sections.join('\n\n') + '\n'
const plain = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const page = shell.replace(
  '</body>',
  () => '<template id="third-party-notices"><pre>' + plain + '</pre></template>\n</body>',
)
await writeFile(directory + 'index.html', page)
await writeFile('THIRD-PARTY-NOTICES.md', notices)
