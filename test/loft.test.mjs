import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { activityWindow, renderWebp, renderMarkdown, validateConfig } from 'game-activity-card'
import { existingView, publicActivity, profileCard } from '../scripts/loft.mjs'
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))
test('小屋复用生成时间和精确分钟，拒绝交叉版本', async () => {
  const data = await json('data/activity.json'),
    config = validateConfig(await json('activity.config.json'))
  const md = await readFile('docs/ACTIVITY.md', 'utf8')
  const view = existingView(data, config, md)
  const next = publicActivity(view, {})
  assert.equal(next.totalMinutes, view.totalMinutes)
  assert.deepEqual(
    next.recent.map((r) => r.minutes),
    view.rows.slice(0, 7).map((r) => r.minutes)
  )
  assert.throws(() => existingView(data, config, md + '不一致'))
  const later = { ...config, asOf: new Date(Date.parse(view.asOf) + 18 * 86400000).toISOString() }
  const expired = publicActivity(existingView(data, config, renderMarkdown(data, later)), {})
  assert.equal(expired.totalMinutes, activityWindow(data, later).totalMinutes)
  assert.equal(
    expired.recent.some((r) => r.platform === 'steam'),
    false
  )
})
test('公开摘要只包含展示字段，两种宽度均能处理空记录、长标题、缺图和七条记录', async () => {
  const data = await json('data/activity.json'),
    config = validateConfig(await json('activity.config.json'))
  for (const n of [0, 1, 2, 3, 7]) {
    const view = activityWindow(data, config)
    view.rows = Array.from({ length: n }, (_, i) => ({
      platform: 'steam',
      id: String(i),
      key: 'steam:' + i,
      title: '超长 < & 测试'.repeat(20),
      totalMinutes: 800,
      minutes: 16 + i,
      account: 'private-test',
      imageUrl: 'private-test',
    }))
    const feed = publicActivity(view, {})
    assert.doesNotMatch(JSON.stringify(feed), /private-test|account|imageUrl/)
    for (const mobile of [false, true]) {
      const svg = profileCard(feed, {}, mobile)
      assert.doesNotMatch(svg, /undefined|NaN|private-test|超长 </)
      assert.equal((await renderWebp(svg)).subarray(8, 12).toString(), 'WEBP')
    }
  }
})
test('保留恰好两个可按提交更新的活动图链接', async () => {
  const doc = await readFile('README.md', 'utf8')
  assert.equal((doc.match(/(?:src|srcset)="[^"]+\/player-log(?:-mobile)?\.webp"/g) || []).length, 2)
})
