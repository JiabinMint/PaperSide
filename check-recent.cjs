const assert = require('node:assert/strict')
module.exports = async ({ page, shot, start }) => {
  const records = [
    'E:\\论文\\域泛化\\阅读笔记.pdf',
    'E:\\论文\\目标检测\\阅读笔记.pdf',
    'E:\\文献库\\机器学习\\2026\\论文精读\\方法与实验分析\\' + 'Long title '.repeat(13) + '.pdf',
  ]
  const setup = (list) =>
    page.evaluate((recent) => {
      let pinned = []
      const render = (removed, pinChanged) =>
        window.dispatchEvent(
          new MessageEvent('native', { data: { action: 'history', recent, pinned, removed, pinChanged } }),
        )
      window.calls = []
      window.chrome.webview.postMessage = (m) => {
        window.calls.push(m)
        if (m.action === 'pinRecent' || m.action === 'unpinRecent') {
          if (m.action === 'pinRecent') pinned.unshift(m.path)
          else {
            pinned = pinned.filter((p) => p !== m.path)
            recent = [m.path, ...recent.filter((p) => p !== m.path)]
          }
          render(null, m.path)
        }
        if (m.action === 'removeRecent') {
          pinned = pinned.filter((p) => p !== m.path)
          recent = recent.filter((p) => p !== m.path)
          render(m.path)
        }
      }
      render()
    }, list)
  const rows = page.locator('.recentRow')
  const target = rows.nth(1)
  const remove = target.locator('.removeRecent')
  const state = () =>
    target.locator('.recentActions').evaluate((b) => {
      const r = b.parentNode.getBoundingClientRect(),
        d = b.getBoundingClientRect()
      return [getComputedStyle(b).opacity, Math.round(r.right - d.left), getComputedStyle(b).pointerEvents]
    })
  await setup(records)
  assert.deepEqual(await state(), ['0', 0, 'none'])
  await target.hover()
  await page.waitForTimeout(240)
  assert.deepEqual(await state(), ['1', 163, 'auto'])
  await remove.hover()
  await shot('recent-hover')
  await page.mouse.move(10, 100)
  await page.waitForTimeout(240)
  assert.deepEqual(await state(), ['0', 0, 'none'])
  await target.hover()
  await remove.click()
  assert.deepEqual(await page.evaluate(() => window.calls), [{ action: 'removeRecent', path: records[1] }])
  assert.deepEqual(await page.locator('.recent').evaluateAll((ns) => ns.map((n) => n.title)), [
    records[0],
    records[2],
  ])
  await rows.first().locator('.recent').click()
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), { action: 'recent', path: records[0] })
  await start()
  await page.setViewportSize({ width: 760, height: 625 })
  await setup(records)
  await target.hover()
  await target.locator('.pinRecent').click()
  assert.equal(await rows.first().locator('.recent').getAttribute('title'), records[1])
  assert.equal(await rows.first().locator('.pinRecent').textContent(), '取消置顶')
  await rows.first().hover()
  await page.waitForTimeout(240)
  await shot('recent-pinned')
  await rows.last().hover()
  await rows.last().locator('.pinRecent').click()
  assert.equal(await page.locator('.recentRow.pinned').count(), 2)
  await rows.first().hover()
  await rows.first().locator('.pinRecent').click()
  assert.equal(await page.locator('.recentRow.pinned').count(), 1)
  await rows.first().hover()
  await rows.first().locator('.removeRecent').click()
  assert.equal(await rows.count(), 2)
  assert.equal(await page.locator('.recentRow.pinned').count(), 0)
  await setup(records)
  await rows.last().locator('.recent').focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.className), 'pinRecent')
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), '取消置顶')
  await page.keyboard.press('Tab')
  await page.waitForTimeout(250)
  assert.equal(await page.evaluate(() => document.activeElement.className), 'removeRecent')
  await page.keyboard.press('Enter')
  assert.equal(await rows.count(), 2)
  for (let i = 0; i < 2; i++) {
    await rows.first().hover()
    await rows.first().locator('.removeRecent').click()
  }
  assert.equal(await page.locator('#recent > *').count(), 0)
  console.log('Recent hover, pin, unpin, removal, path isolation, open, keyboard and empty state OK')
}
