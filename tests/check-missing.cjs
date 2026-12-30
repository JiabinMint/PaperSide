const fs = require('node:fs')
const assert = require('node:assert/strict')

module.exports = async ({ page, click, wait, start }) => {
  const dir = fs.mkdtempSync('tmp/deleted-')
  const path = dir + '/removed.pdf'
  const emit = (data) =>
    page.evaluate((data) => window.dispatchEvent(new MessageEvent('native', { data })), data)
  const active = async (key) => {
    await page.waitForSelector('.paperTab.current[data-tab="' + key + '"]', { state: 'attached' })
    await wait('.sheet canvas')
  }
  const add = async (key) => {
    await emit({
      action: 'open',
      key,
      name: key + '.pdf',
      url: key === 'removed' ? 'removed.pdf' : 'Margin.pdf',
      recent: [],
    })
    await active(key)
  }
  const close = () => page.keyboard.press('Control+w')
  const home = async () => {
    await page.waitForSelector('#home .solid', { timeout: 2000 })
    assert.equal(await page.locator('.paperTab').count(), 0)
  }
  fs.copyFileSync('bin/ui/Margin.pdf', path)
  await page.route('**/removed.pdf', (r) =>
    fs.existsSync(path) ? r.fulfill({ path }) : r.fulfill({ status: 404 }),
  )
  try {
    for (const key of ['removed', 'two', 'three', 'four']) await add(key)
    fs.unlinkSync(path)
    await close()
    await active('three')
    await close()
    await active('two')
    await close()
    await home()
    console.log('Deleted PDF: close across evicted tab OK')
    await start()
    await emit({ action: 'restoreSession', tabs: [{ key: 'removed', path, name: 'removed.pdf' }] })
    await add('active')
    await close()
    await emit({ action: 'openError', key: 'removed', missing: true, message: '文件已移除' })
    await home()
    console.log('Deleted PDF: restored tab OK')
  } finally {
    await page.unroute('**/removed.pdf')
    fs.rmSync(path, { force: true })
    fs.rmdirSync(dir)
  }
}
