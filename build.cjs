const fs = require('fs'),
  cp = require('child_process'),
  es = require('esbuild')
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')
async function demo() {
  const d = await PDFDocument.create()
  const roman = await d.embedFont(StandardFonts.TimesRoman),
    bold = await d.embedFont(StandardFonts.TimesRomanBold)
  const sans = await d.embedFont(StandardFonts.Helvetica),
    ink = rgb(0.1, 0.17, 0.23),
    green = rgb(0.02, 0.46, 0.41)
  for (let i = 0; i < 2; i++) {
    const p = d.addPage([560, 748])
    function txt(x, y, text, font = roman, size = 12, color = ink) {
      p.drawText(text, { x, y: 748 - y, font, size, color, lineHeight: size * 1.5 })
    }
    function line(x, y, x1, y1, color = ink, t = 0.6) {
      p.drawLine({ start: { x, y: 748 - y }, end: { x: x1, y: 748 - y1 }, color, thickness: t })
    }
    txt(47, 48, 'MARGIN     /     READING NOTES', sans, 9, green)
    txt(455, 48, 'EXAMPLE    0' + (i + 1), sans, 9, green)
    line(47, 60, 513, 60, green)
    txt(47, 113, i ? 'A Small Test for a Big Claim' : 'What Changes Across Domains?', bold, 28)
    txt(47, 141, 'A worked example for reading a research paper', roman, 15)
    const paras = i
      ? [
          'A.  Hold one variable fixed',
          'Imagine a model trained on one camera. In a second set of images, the same objects appear against new backgrounds. First check whether object size has changed as well.',
          'B.  Track the denominator',
          'Count all eligible objects before counting failures. If the study reports only a percentage, keep the original count beside it in your notes.',
          'C.  Revisit the example',
          'Place a small screenshot of a failure next to the proposed explanation. What would you expect to observe if the explanation were wrong?',
        ]
      : [
          '01    The question',
          'A detector can perform well on its training distribution and still miss objects when the imaging conditions change. How can we separate a change in appearance from a change in the objects themselves?',
          '02    An example',
          'Consider two views of a single scene. The object and its position stay fixed. Only the contrast varies. Comparing the two predictions gives us one controlled observation.',
          '03    What to record',
          'Write down what was held constant, what was changed, and how the output was measured. A useful margin note distinguishes a prediction from an observation.',
        ]
    for (let j = 0; j < 3; j++) {
      let y = [201, 350, 578][j]
      txt(47, y, paras[j * 2], bold, 17)
      let s = ''
      for (let w of paras[j * 2 + 1].split(' ')) {
        if (roman.widthOfTextAtSize(s + w, 13) > 451) {
          txt(47, (y += 21), s, roman, 13)
          s = ''
        }
        s += w + ' '
      }
      txt(47, y + 21, s, roman, 13)
    }
    p.drawRectangle({ x: 47, y: 231, width: 466, height: 84, color: rgb(0.93, 0.96, 0.955) })
    for (let j = 0; j < 3; j++) {
      const x = 66 + j * 156
      p.drawRectangle({
        x,
        y: 256,
        width: 115,
        height: 35,
        color: rgb(1, 1, 1),
        borderColor: green,
        borderWidth: 0.7,
      })
      txt(
        x + 16,
        479,
        (i
          ? ['One variable', 'Observation', 'Explanation']
          : ['Input image', 'Contrast shift', 'Prediction'])[j],
        sans,
        11,
        green,
      )
      if (j != 2) {
        line(x + 115, 474, x + 156, 474, green)
        line(x + 150, 470, x + 156, 474, green)
        line(x + 150, 478, x + 156, 474, green)
      }
    }
    line(47, 693, 513, 693)
    txt(47, 712, 'Illustrative example only. No experimental results are reported.', sans, 9)
  }
  fs.writeFileSync('bin/ui/Margin.pdf', await d.save())
}
async function build() {
  fs.mkdirSync('bin/ui', { recursive: true })
  const copy = (src, to) => fs.cpSync(src, to, { recursive: true, force: true })
  for (let name of ['index.html', 'style.css', 'workspace.css']) copy(name, 'bin/ui/' + name)
  const pdf = 'node_modules/pdfjs-dist/'
  for (let dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) copy(pdf + dir, 'bin/ui/' + dir)
  copy(pdf + 'build/pdf.worker.min.mjs', 'bin/ui/worker.js')
  const licenses = 'bin/licenses/'
  fs.mkdirSync(licenses, { recursive: true })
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
    entryPoints: ['app.js'],
    bundle: true,
    outfile: 'bin/ui/app.js',
    format: 'esm',
    target: 'chrome130',
    minify: true,
    legalComments: 'eof',
  })
  await es.build({
    entryPoints: ['node_modules/katex/dist/katex.min.css'],
    outfile: 'bin/ui/math.css',
    bundle: true,
    loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl' },
    minify: true,
  })
  await demo()
  let libs = ['Core', 'WinForms'].map((s) => 'Microsoft.Web.WebView2.' + s + '.dll')
  libs.forEach((f) => copy('sdk/lib/net462/' + f, 'bin/' + f))
  copy('sdk/build/native/x64/WebView2Loader.dll', 'bin/WebView2Loader.dll')
  const test = process.argv.includes('--test')
  cp.execFileSync(
    'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
    [
      '/nologo',
      '/codepage:65001',
      '/platform:x64',
      '/target:winexe',
      '/optimize+',
      '/out:bin/' + (test ? 'Test' : 'Margin') + '.exe',
      '/r:System.Web.Extensions.dll',
      '/r:Microsoft.VisualBasic.dll',
      '/win32manifest:app.manifest',
      ...libs.map((f) => '/r:bin/' + f),
      ...(test ? ['/define:TEST'] : []),
      ...(fs.existsSync('margin.ico') ? ['/win32icon:margin.ico'] : []),
      'Host.cs',
    ],
    { stdio: 'inherit' },
  )
}
build()
