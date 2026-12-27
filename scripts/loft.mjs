// Render only the already-published projection. No platform access or account data here.
import {
  activityWindow,
  hours,
  platformNames,
  platforms,
  renderMarkdown,
  renderWebp,
  validateConfig,
} from 'game-activity-card'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const names = {
  'steam:2916700': '进击的巨人3',
  'steam:3681010': '仁王3',
  'steam:2909400': '最终幻想VII 重生',
  'switch:0100ff500e34a000': '异度神剑：终极版（Switch 2 版）',
}
const xml = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]
  )
const short = (s, n) => {
  const chars = [...s],
    size = (c) => (c.charCodeAt(0) < 128 ? 0.6 : 1)
  if (chars.reduce((sum, c) => sum + size(c), 0) <= n) return s
  let word = '',
    left = n - 1
  for (const c of chars) {
    left -= size(c)
    if (left < 0) break
    word += c
  }
  return word.trimEnd() + '…'
}
const formats = { jpg: 'jpeg', png: 'png', webp: 'webp' }
const text = (path) => readFile(path, 'utf8')
async function coverFor(row) {
  const stem = `${row.platform}-${row.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)
  for (const [ext, mime] of Object.entries(formats)) {
    const name = `${stem}.${ext}`
    try {
      const bytes = await readFile('assets/covers/' + name)
      return { name, uri: `data:image/${mime};base64,${bytes.toString('base64')}` }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return null
}

export function existingView(data, config, markdown) {
  const source = markdown.replaceAll('\r\n', '\n')
  const match = /计算时刻：([0-9TZ.:-]+)/.exec(source)
  if (!match || !Number.isFinite(Date.parse(match[1]))) throw Error('缺少已生成的活动时间')
  const options = { ...validateConfig(config), asOf: match[1] }
  if (renderMarkdown(data, options) !== source) throw Error('活动页与公开数据不一致，请先完成原有渲染')
  return activityWindow(data, options)
}

export function publicActivity(view, covers) {
  return {
    version: 1,
    asOf: view.asOf,
    day: view.today,
    totalMinutes: view.totalMinutes,
    platforms: platforms.map((id) => {
      const s = view.summaries[id]
      return { id, partial: !!s.partial, stale: !!s.stale, updated: s.collectedAt || null }
    }),
    recent: view.rows.slice(0, 7).map((row) => ({
      id: String(row.id),
      platform: row.platform,
      name: names[row.key] || row.title,
      minutes: row.minutes,
      total: row.totalMinutes ?? null,
      partial: !!row.partial,
      stale: !!row.stale,
      cover: covers[row.key]?.name || null,
    })),
  }
}

// GitHub sanitises arbitrary HTML. The same data is typeset separately at the two widths.
export function profileCard(data, covers, mobile) {
  const W = mobile ? 420 : 920
  const items = data.recent.slice(0, 3),
    rest = data.recent.slice(3)
  const end = mobile ? 100 + items.length * 104 : 344
  const H =
    (items.length ? end : 170) + (rest.length ? (mobile ? rest.length * 28 + 9 : 48) : 0) + (mobile ? 78 : 58)
  const white = '#fff3da',
    amber = '#ffca85',
    soft = '#c1c5de',
    ink = '#171c34'
  const rect = (x, y, w, h, fill, r = 0) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
  const t = (x, y, v, size, weight = 400, fill = white, align = 'start') =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${align}">${xml(v)}</text>`
  const date = data.day.replaceAll('-', '.')
  const pad = mobile ? 18 : 30
  let content = rect(0, 0, W, H, ink, 16)
  content +=
    '<defs><filter id="haze" x="-30%" y="-40%" width="160%" height="180%"><feGaussianBlur stdDeviation="9"/></filter></defs>'
  content += t(pad, mobile ? 38 : 45, '最近在玩', mobile ? 23 : 27, 750)
  content += t(mobile ? pad : 161, mobile ? 66 : 44, '近 14 天   /   ' + date, 13, 500, soft)
  content += t(
    W - pad,
    mobile ? 42 : 45,
    data.totalMinutes === null ? '暂无记录' : hours(data.totalMinutes) + ' h',
    mobile ? 25 : 28,
    680,
    amber,
    'end'
  )
  content += rect(pad, mobile ? 83 : 68, W - pad * 2, 1, '#383c55')
  if (!items.length) content += t(pad, 132, '这段时间没有可计入的游玩记录。', 16, 500, soft)
  items.forEach((it, i) => {
    const w = mobile ? 130 : 272,
      h = mobile ? 78 : 144,
      x = mobile ? pad : pad + 294 * i,
      y = mobile ? 101 + 104 * i : 91
    const left = mobile ? x + w + 15 : x,
      base = mobile ? y + 14 : y + h + 26
    const image = covers[it.platform + ':' + it.id]?.uri
    content += `<defs><clipPath id="c${i}">${rect(x, y, w, h, white, 9)}</clipPath></defs>`
    content += rect(x, y, w, h, '#292e4c', 9)
    if (image && it.platform !== 'steam') {
      content += `<g clip-path="url(#c${i})">
        <image x="${x - 16}" y="${y - 16}" width="${w + 32}" height="${h + 32}" xlink:href="${image}" opacity=".68" filter="url(#haze)" preserveAspectRatio="xMidYMid slice"/>
        <image x="${x}" y="${y}" width="${w}" height="${h}" xlink:href="${image}" preserveAspectRatio="xMidYMid meet"/>
      </g>`
    } else if (image)
      content += `<image x="${x}" y="${y}" width="${w}" height="${h}" xlink:href="${image}" preserveAspectRatio="xMidYMid slice" clip-path="url(#c${i})"/>`
    else content += t(x + w / 2, y + h * 0.6, '0' + (i + 1), 34, 700, amber, 'middle')
    const state = it.stale ? '上次记录' : it.partial ? '部分记录' : ''
    const version = it.platform === 'switch' && it.name.endsWith('（Switch 2 版）')
    content += t(
      left,
      base,
      (version ? 'Switch 2' : platformNames[it.platform]) + (state ? '   ·   ' + state : ''),
      12,
      580,
      soft
    )
    content += t(
      left,
      base + 28,
      short(version ? it.name.split('（Switch 2 版）')[0] : it.name, mobile ? 13 : 14),
      mobile ? 16 : 18,
      680
    )
    content += t(left, base + (mobile ? 59 : 61), hours(it.minutes) + ' h', mobile ? 19 : 22, 680, amber)
    content += t(
      mobile ? W - pad : x + w,
      base + (mobile ? 58 : 60),
      it.total == null ? '' : '累计  ' + hours(it.total) + ' h',
      13,
      400,
      soft,
      'end'
    )
  })
  if (rest.length) {
    content += rect(pad, end, W - pad * 2, 1, '#383c55')
    rest.forEach((it, i) => {
      const x = mobile ? pad : pad + i * 216,
        y = end + 29 + (mobile ? i * 28 : 0)
      content += t(x, y, short(it.name, mobile ? 20 : 9), 13, 550)
      content += t(mobile ? W - pad : x + 189, y, hours(it.minutes) + ' h', 13, 600, amber, 'end')
    })
  }
  content += rect(pad, H - (mobile ? 71 : 52), W - pad * 2, 1, '#383c55')
  const label = data.platforms
    .map(
      (p) => platformNames[p.id] + (!p.updated ? ' 未连接' : p.stale ? ' 上次数据' : p.partial ? ' 部分记录' : '')
    )
    .join('   /   ')
  content += t(pad, H - (mobile ? 44 : 20), label, 12, 400, soft)
  content += t(W - pad, H - (mobile ? 18 : 20), '平台记录合计   ·   完整时长与统计口径  →', 12, 550, amber, 'end')
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Noto Sans CJK SC, Noto Sans SC, Microsoft YaHei, sans-serif"><title>Llugaes · 近14天游戏记录</title>${content}</svg>\n`
}

async function main() {
  const data = JSON.parse(await text('data/activity.json'))
  const view = existingView(data, JSON.parse(await text('activity.config.json')), await text('docs/ACTIVITY.md'))
  const covers = {}
  for (const row of view.rows.slice(0, 7)) covers[row.key] = await coverFor(row)
  const summary = publicActivity(view, covers)
  const files = [['docs/now.json', JSON.stringify(summary, null, 2) + '\n']]
  for (const mobile of [false, true]) {
    const svg = profileCard(summary, covers, mobile),
      base = 'assets/player-log' + (mobile ? '-mobile' : '')
    files.push([base + '.svg', svg], [base + '.webp', await renderWebp(svg)])
  }
  for (const [file, body] of files) await writeFile(file, body)
  console.log('已生成主页两种宽度和小屋摘要，记录数', summary.recent.length)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main()
