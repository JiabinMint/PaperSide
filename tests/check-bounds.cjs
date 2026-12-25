const assert = require('node:assert/strict')
module.exports = async ({ page, click, wait, shot, start, exportPdf, paste }) => {
  const sample = async () => {
    await click('[data-act=sample]')
    await wait('.sheet canvas')
    if ((await page.getAttribute('#noteModeBtn', 'aria-pressed')) !== 'true') await click('#noteModeBtn')
    await page.keyboard.press('Control+0')
    await wait('.katex')
    await page.evaluate(() => document.fonts.ready.then(() => true))
  }
  await sample()
  await page.mouse.dblclick(839, 680)
  await page.fill('.obj textarea', '## 测试\n$\\frac{a}{b}$')
  assert.equal(await page.locator('.draftPreview,.selected .content,.selected .katex').count(), 0)
  await page.fill('.obj textarea', '')
  await paste('.obj textarea', String.raw`Y[i,j] = (F * K)[i,j] = \sum_{m}\sum_{n} F[m,n] K[i-m,j-n]`)
  await wait('.selected .katex')
  const size = async () => page.locator('.selected').evaluate((n) => [n.offsetWidth, n.offsetHeight])
  const fits = async () => {
    const bounds = await page.locator('.selected').evaluate((n) => {
      const b = n.getBoundingClientRect(),
        k = n.querySelector('.katex-html').getBoundingClientRect()
      return [k.left - b.left, b.right - k.right, k.top - b.top, b.bottom - k.bottom]
    })
    console.log('Formula size and margins', await size(), bounds)
    assert.ok(bounds.every((x) => x >= 0))
  }
  const drag = async (selector, dx, dy) => {
    const b = await page.locator(selector).boundingBox()
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 7 })
    await page.mouse.up()
  }
  await fits()
  const initial = await size()
  await drag('.selected .grip.width', -160, 0)
  const narrow = await size()
  assert.ok(narrow[0] < initial[0] - 130)
  await fits()
  await drag('.selected .grip.height', 0, 28)
  const tall = await size()
  assert.ok(tall[1] > narrow[1] + 20 && tall[0] === narrow[0])
  await drag('.selected .grip:not([data-axis])', -26, -15)
  const small = await size()
  assert.ok(small[0] < tall[0] && small[1] < tall[1])
  await fits()
  await click('[title="文本框尺寸"]')
  await page.fill('#noteWidth', '246')
  await page.fill('#noteHeight', '84')
  await shot('resize-dialog')
  await click('#dialog .solid')
  assert.deepEqual(await size(), [246, 84])
  await fits()
  await shot('resized')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(550)
  await start()
  await sample()
  await click('.note:last-child')
  assert.deepEqual(await size(), [246, 84])
  await fits()
  await exportPdf('逐页扩展')
  await page.mouse.move(650, 365)
  const pan = async (d) => {
    await page.mouse.wheel(d, d)
    await page.waitForTimeout(150)
    return page.locator('#world').evaluate((e) => e.style.transform)
  }
  for (const direction of [1, -1]) {
    const a = await pan(50000 * direction)
    assert.equal(await pan(50000 * direction), a)
    console.log('pan limit', a)
  }
  await click('#zoom')
  await page.getByText('总览画布', { exact: true }).click()
  await page.waitForTimeout(220)
  await shot('board')
  const b = await page.locator('#board').boundingBox()
  assert.ok(b.x > 20)
  assert.ok(b.y > 54 && b.y + b.height < 870)
  await page.mouse.dblclick(8, 300)
  assert.equal(await page.locator('.obj textarea').count(), 0)
  console.log('Board and sizing OK')
}
