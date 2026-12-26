const fs = require('fs'),
  es = require('esbuild')
module.exports = async function build(dir) {
  fs.mkdirSync(dir + '/ui', { recursive: true })
  const copy = (src, to) => fs.cpSync(src, to, { recursive: true, force: true })
  for (let name of ['index.html', 'style.css', 'workspace.css', 'desk.css'])
    copy('src/' + name, dir + '/ui/' + name)
  const pdf = 'node_modules/pdfjs-dist/'
  for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) copy(pdf + folder, dir + '/ui/' + folder)
  copy(pdf + 'build/pdf.worker.min.mjs', dir + '/ui/worker.js')
  const licenses = dir + '/licenses/'
  fs.mkdirSync(licenses, { recursive: true })
  copy('LICENSE', licenses + 'PaperSide-MIT.txt')
  for (let name of [
    'pdfjs-dist',
    'pdf-lib',
    'marked',
    'katex',
    'dompurify',
    'lucide',
    '@pdf-lib/standard-fonts',
    '@pdf-lib/upng',
    'pako',
    'tslib',
    'commander',
  ]) {
    let dir = 'node_modules/' + name
    if (fs.existsSync(dir))
      for (let f of fs.readdirSync(dir).filter((f) => /^(license|notice|copyright)/i.test(f)))
        copy(dir + '/' + f, licenses + name.replace('/', '-') + '-' + f)
  }
  for (let name of ['LICENSE', 'NOTICE']) copy('sdk/' + name + '.txt', licenses + 'WebView2-' + name + '.txt')
  await es.build({
    entryPoints: ['src/app.js'],
    bundle: true,
    outfile: dir + '/ui/app.js',
    format: 'esm',
    target: 'chrome130',
    minify: true,
    legalComments: 'eof',
  })
  await es.build({
    entryPoints: ['node_modules/katex/dist/katex.min.css'],
    outfile: dir + '/ui/math.css',
    bundle: true,
    loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl' },
    minify: true,
  })
  await require('./sample.cjs')(dir + '/ui/Margin.pdf')
}
