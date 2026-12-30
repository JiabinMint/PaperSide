const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync: run } = require('node:child_process')
const { version } = require('../package.json')
const test = process.argv.includes('--test')
const release = process.argv.includes('--release')
const output = release ? 'dist/PaperSide-win-x64.exe' : test ? 'bin/Test.exe' : 'bin/Margin.exe'
function ps(command) {
  run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem;" + command,
    ],
    { stdio: 'inherit' },
  )
}
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase()

async function build() {
  if (!fs.existsSync('sdk/lib/net462/Microsoft.Web.WebView2.Core.dll')) {
    ps(fs.readFileSync('scripts/sdk.ps1', 'utf8').replace(/^\uFEFF/, ''))
  }
  fs.mkdirSync('tmp', { recursive: true })
  fs.mkdirSync(path.dirname(output), { recursive: true })
  const stage = fs.mkdtempSync('tmp/build-')
  const payload = stage + '/payload'
  try {
    await require('./assets.cjs')(payload)
    const libs = ['Core', 'WinForms'].map((name) => 'Microsoft.Web.WebView2.' + name + '.dll')
    for (const file of libs) fs.copyFileSync('sdk/lib/net462/' + file, payload + '/' + file)
    fs.copyFileSync('sdk/build/native/x64/WebView2Loader.dll', payload + '/WebView2Loader.dll')
    fs.copyFileSync('使用说明.txt', payload + '/使用说明.txt')
    const manifest = fs
      .readdirSync(payload, { recursive: true })
      .sort()
      .filter((f) => fs.statSync(path.join(payload, f)).isFile())
      .map((f) => hash(path.join(payload, f)) + ' ' + f.split(path.sep).join('/'))
    fs.writeFileSync(stage + '/files.txt', manifest.join('\n'))
    ps("[IO.Compression.ZipFile]::CreateFromDirectory('" + payload + "','" + stage + "/app.zip')")
    fs.writeFileSync(
      stage + '/version.cs',
      '[assembly: System.Reflection.AssemblyVersion("' + version + '.0")]',
    )
    run(
      path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),
      [
        '/nologo',
        '/codepage:65001',
        '/platform:x64',
        '/target:winexe',
        '/optimize+',
        '/out:' + output,
        '/r:System.Web.Extensions.dll',
        '/r:Microsoft.VisualBasic.dll',
        '/r:System.IO.Compression.dll',
        '/win32manifest:native/app.manifest',
        '/win32icon:native/margin.ico',
        '/resource:' + stage + '/app.zip,payload',
        '/resource:' + stage + '/files.txt,files',
        ...libs.map((f) => '/r:' + payload + '/' + f),
        ...(test ? ['/define:TEST', 'tests/NativeTests.cs'] : []),
        'native/Host.cs',
        'native/Windows.cs',
        'native/TabGhost.cs',
        'native/Bundle.cs',
        'native/NoteStorage.cs',
        stage + '/version.cs',
      ].map((arg) => (arg.endsWith('.cs') ? path.normalize(arg) : arg)),
      { stdio: 'inherit' },
    )
    if (release) {
      fs.writeFileSync('dist/SHA256SUMS.txt', hash(output) + '  ' + path.basename(output) + '\n')
    } else fs.cpSync(payload + '/ui', 'bin/ui', { recursive: true })
    console.log(output, fs.statSync(output).size, 'bytes', manifest.length, 'resources')
  } finally {
    fs.rmSync(stage, { recursive: true, force: true })
  }
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
