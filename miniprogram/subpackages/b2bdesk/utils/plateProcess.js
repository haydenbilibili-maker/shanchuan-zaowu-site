/**
 * 手绘图版 · 初步处理（纯计算，不碰 wx；同一份在 Node 里做自检）
 *
 * 顺序：找纸的四个角 → 拉平 → 按纸白校色（顺带压平明暗不匀）→ 找手绘主体、裁成方图 → 去纸底。
 * 只调颜色与透明度，不改线条、不补画。原图另存，处理坏了随时能重来。
 *
 * 去底：从图边往里「漫」，只漫过接近纸白的像素 —— 被墨线围住的白花瓣、白翅面不会被误去掉；
 * 漫错或漏掉的地方由标本师用「擦掉 / 找回」改（mask：1 擦掉，2 找回，0 按自动结果）。
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a || 1), 0, 1)
  return t * t * (3 - 2 * t)
}

/** 默认取景：四边各让 3% */
function defaultCorners() {
  return [{ x: 0.03, y: 0.03 }, { x: 0.97, y: 0.03 }, { x: 0.97, y: 0.97 }, { x: 0.03, y: 0.97 }]
}

/**
 * 找纸的四个角（传缩小后的图，长边 ≤ 240 即可）。纸比桌面亮才找得到；找不到给默认取景，由人拖。
 * @returns {{ corners: {x,y}[], found: boolean }} 归一化坐标，左上起顺时针
 */
function detectCorners(data, w, h) {
  const n = w * h
  const lum = new Uint8Array(n)
  const hist = new Array(256).fill(0)
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const v = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8
    lum[i] = v
    hist[v] += 1
  }
  // 大津法分亮暗
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wb = 0
  let sb = 0
  let best = -1
  let cut = 128
  let gap = 0
  for (let i = 0; i < 256; i++) {
    wb += hist[i]
    if (!wb || wb === n) continue
    sb += i * hist[i]
    const mb = sb / wb
    const mf = (sum - sb) / (n - wb)
    const v = wb * (n - wb) * (mb - mf) * (mb - mf)
    if (v > best) { best = v; cut = i; gap = mf - mb }
  }
  const none = { corners: defaultCorners(), found: false }
  if (gap < 40) return none
  // 最大的一块亮区 = 纸
  const seen = new Uint8Array(n)
  const stack = new Int32Array(n)
  let paper = null
  for (let s = 0; s < n; s++) {
    if (seen[s] || lum[s] <= cut) continue
    let top = 0
    stack[top++] = s
    seen[s] = 1
    const b = { area: 0, tl: null, tr: null, br: null, bl: null }
    while (top) {
      const i = stack[--top]
      const x = i % w
      const y = (i - x) / w
      b.area += 1
      if (!b.tl || x + y < b.tl.k) b.tl = { k: x + y, x, y }
      if (!b.br || x + y > b.br.k) b.br = { k: x + y, x, y }
      if (!b.tr || x - y > b.tr.k) b.tr = { k: x - y, x, y }
      if (!b.bl || x - y < b.bl.k) b.bl = { k: x - y, x, y }
      if (x > 0 && !seen[i - 1] && lum[i - 1] > cut) { seen[i - 1] = 1; stack[top++] = i - 1 }
      if (x < w - 1 && !seen[i + 1] && lum[i + 1] > cut) { seen[i + 1] = 1; stack[top++] = i + 1 }
      if (y > 0 && !seen[i - w] && lum[i - w] > cut) { seen[i - w] = 1; stack[top++] = i - w }
      if (y < h - 1 && !seen[i + w] && lum[i + w] > cut) { seen[i + w] = 1; stack[top++] = i + w }
    }
    if (!paper || b.area > paper.area) paper = b
  }
  if (!paper || paper.area < n * 0.2) return none
  const pts = [paper.tl, paper.tr, paper.br, paper.bl].map((p) => ({ x: p.x / (w - 1), y: p.y / (h - 1) }))
  // 四角围出的面积要和亮区对得上，否则是反光或杂物
  let area = 0
  pts.forEach((p, i) => { const q = pts[(i + 1) % 4]; area += p.x * q.y - q.x * p.y })
  area = Math.abs(area) / 2
  if (area < 0.2 || Math.abs(area - paper.area / n) > 0.18) return none
  // 向内收 0.8%，不带进桌边
  const cx = pts.reduce((a, p) => a + p.x, 0) / 4
  const cy = pts.reduce((a, p) => a + p.y, 0) / 4
  return { corners: pts.map((p) => ({ x: p.x + (cx - p.x) * 0.016, y: p.y + (cy - p.y) * 0.016 })), found: true }
}

/** 四个角要是凸四边形，且不能太小 */
function cornersOk(c) {
  if (!c || c.length !== 4) return false
  let sign = 0
  let area = 0
  for (let i = 0; i < 4; i++) {
    const a = c[i]
    const b = c[(i + 1) % 4]
    const d = c[(i + 2) % 4]
    const z = (b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x)
    if (!z || (sign && sign * z < 0)) return false
    sign = z
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) / 2 > 0.04
}

/** 单位方形 → 四边形的透视矩阵 */
function squareToQuad(q) {
  const [p0, p1, p2, p3] = q
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const sx = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const sy = p0.y - p1.y + p2.y - p3.y
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9
  const g = (sx * dy2 - dx2 * sy) / den
  const h = (dx1 * sy - sx * dy1) / den
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h]
}

/**
 * 画面真实的宽高比（宽 / 高）。斜着拍时直接量四条边会偏好几个百分点，物种比例会走样，
 * 所以按透视反推：先由四角估镜头焦距，估不稳（几乎正对着拍）就用手机主摄的常见值。
 */
function trueAspect(corners, w, h) {
  const m = squareToQuad(corners.map((c) => ({ x: (c.x - 0.5) * w, y: (c.y - 0.5) * h })))
  const long = Math.max(w, h)
  const a = [m[0], m[3], m[6]]
  const b = [m[1], m[4], m[7]]
  let f2 = (0.75 * long) ** 2
  if (Math.abs(a[2]) > 0.05 && Math.abs(b[2]) > 0.05) {
    const est = -(a[0] * b[0] + a[1] * b[1]) / (a[2] * b[2])
    if (est > (0.5 * long) ** 2 && est < (3 * long) ** 2) f2 = est
  }
  const len = (v) => Math.sqrt((v[0] * v[0] + v[1] * v[1]) / f2 + v[2] * v[2])
  return len(a) / (len(b) || 1e-9)
}

/** 拉平后的宽高（长边 = maxEdge，不放大） */
function rectSize(corners, w, h, maxEdge) {
  const d = (a, b) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h)
  const long = Math.max(d(corners[0], corners[1]), d(corners[3], corners[2]), d(corners[0], corners[3]), d(corners[1], corners[2]))
  const edge = Math.min(maxEdge, long)
  const r = clamp(trueAspect(corners, w, h), 0.1, 10)
  return r >= 1
    ? { width: Math.round(edge), height: Math.max(8, Math.round(edge / r)) }
    : { width: Math.max(8, Math.round(edge * r)), height: Math.round(edge) }
}

function rectify(src, w, h, corners, ow, oh) {
  const m = squareToQuad(corners.map((c) => ({ x: c.x * (w - 1), y: c.y * (h - 1) })))
  const out = new Uint8ClampedArray(ow * oh * 4)
  let o = 0
  for (let j = 0; j < oh; j++) {
    const v = (j + 0.5) / oh
    for (let i = 0; i < ow; i++) {
      const u = (i + 0.5) / ow
      const z = m[6] * u + m[7] * v + 1
      const x = clamp((m[0] * u + m[1] * v + m[2]) / z, 0, w - 1.001)
      const y = clamp((m[3] * u + m[4] * v + m[5]) / z, 0, h - 1.001)
      const x0 = x | 0
      const y0 = y | 0
      const fx = x - x0
      const fy = y - y0
      const p = (y0 * w + x0) * 4
      const q = p + w * 4
      const a = (1 - fx) * (1 - fy)
      const b = fx * (1 - fy)
      const c = (1 - fx) * fy
      const d = fx * fy
      out[o] = src[p] * a + src[p + 4] * b + src[q] * c + src[q + 4] * d
      out[o + 1] = src[p + 1] * a + src[p + 5] * b + src[q + 1] * c + src[q + 5] * d
      out[o + 2] = src[p + 2] * a + src[p + 6] * b + src[q + 2] * c + src[q + 6] * d
      out[o + 3] = 255
      o += 4
    }
  }
  return out
}

/**
 * 按纸白校色：分块取每块最亮的纸色，画满颜料的块用邻近纸色补，再双线性铺开相除。
 * 结果里纸 ≈ 纯白，偏黄的灯光和一侧发暗都一起去掉。就地修改。
 */
function whiten(data, w, h) {
  const N = 12
  const cols = Math.min(N, w)
  const rows = Math.min(N, h)
  const cell = []
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]
  const step = Math.max(1, Math.round(Math.sqrt((w * h) / 200000)))
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      hist.forEach((x) => x.fill(0))
      let n = 0
      for (let y = Math.floor((r * h) / rows); y < Math.floor(((r + 1) * h) / rows); y += step) {
        for (let x = Math.floor((c * w) / cols); x < Math.floor(((c + 1) * w) / cols); x += step) {
          const p = (y * w + x) * 4
          hist[0][data[p]] += 1
          hist[1][data[p + 1]] += 1
          hist[2][data[p + 2]] += 1
          n += 1
        }
      }
      cell.push(hist.map((x) => {
        let left = n * 0.2
        let v = 255
        while (v > 0 && left - x[v] > 0) { left -= x[v]; v -= 1 }
        return Math.max(1, v)
      }))
    }
  }
  // 全图纸色：各块亮度的 70 分位；比它暗太多或颜色差太多的块视作画面，用周围的纸补
  const lumOf = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
  const ref = cell.slice().sort((a, b) => lumOf(a) - lumOf(b))[Math.floor(cell.length * 0.7)]
  const tint = (c) => [c[0] / lumOf(c), c[2] / lumOf(c)]
  const rt = tint(ref)
  let good = cell.map((c) => {
    const t = tint(c)
    return lumOf(c) > lumOf(ref) * 0.72 && Math.abs(t[0] - rt[0]) < 0.07 && Math.abs(t[1] - rt[1]) < 0.09 ? c : null
  })
  for (let pass = 0; pass < N && good.some((c) => !c); pass++) {
    good = good.map((c, i) => {
      if (c) return c
      const x = i % cols
      const y = (i - x) / cols
      const near = []
      ;[[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => {
        const q = good[(y + dy) * cols + x + dx]
        if (x + dx >= 0 && x + dx < cols && y + dy >= 0 && y + dy < rows && q) near.push(q)
      })
      return near.length ? [0, 1, 2].map((k) => near.reduce((a, q) => a + q[k], 0) / near.length) : null
    })
  }
  good = good.map((c) => c || ref)
  const col = new Array(w)
  for (let x = 0; x < w; x++) {
    const g = clamp(((x + 0.5) / w) * cols - 0.5, 0, cols - 1)
    const a = Math.min(cols - 1, Math.floor(g))
    col[x] = [a, Math.min(cols - 1, a + 1), g - a]
  }
  for (let y = 0; y < h; y++) {
    const g = clamp(((y + 0.5) / h) * rows - 0.5, 0, rows - 1)
    const r0 = Math.min(rows - 1, Math.floor(g))
    const r1 = Math.min(rows - 1, r0 + 1)
    const fy = g - r0
    const line = []
    for (let c = 0; c < cols; c++) line.push([0, 1, 2].map((k) => good[r0 * cols + c][k] * (1 - fy) + good[r1 * cols + c][k] * fy))
    let p = y * w * 4
    for (let x = 0; x < w; x++, p += 4) {
      const t = col[x]
      const A = line[t[0]]
      const B = line[t[1]]
      const f = t[2]
      data[p] = (data[p] * 252) / (A[0] * (1 - f) + B[0] * f)
      data[p + 1] = (data[p + 1] * 252) / (A[1] * (1 - f) + B[1] * f)
      data[p + 2] = (data[p + 2] * 252) / (A[2] * (1 - f) + B[2] * f)
    }
  }
  return data
}

const offWhite = (data, p) => 255 - Math.min(data[p], data[p + 1], data[p + 2])

/** 手绘主体所在的方框（归一化到长边之外也可能出界，由 cropSquare 补白） */
function contentBox(data, w, h) {
  const xs = new Uint32Array(w)
  const ys = new Uint32Array(h)
  let n = 0
  const mx = Math.round(w * 0.015)
  const my = Math.round(h * 0.015)
  for (let y = my; y < h - my; y++) {
    for (let x = mx; x < w - mx; x++) {
      if (offWhite(data, (y * w + x) * 4) > 60) { xs[x] += 1; ys[y] += 1; n += 1 }
    }
  }
  const full = { cx: w / 2, cy: h / 2, size: Math.min(w, h) }
  if (n < w * h * 0.002) return full
  const span = (arr) => {
    const skip = n * 0.002
    let a = 0
    let b = arr.length - 1
    let s = 0
    while (a < b && s + arr[a] < skip) s += arr[a++]
    s = 0
    while (b > a && s + arr[b] < skip) s += arr[b--]
    return [a, b]
  }
  const [x0, x1] = span(xs)
  const [y0, y1] = span(ys)
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0, 8) * 1.12 }
}

/** 从拉平的图里裁一块方图（面积平均缩小、双线性放大；出界处补纸白） */
function cropSquare(src, w, h, box, out) {
  const res = new Uint8ClampedArray(out * out * 4)
  const k = box.size / out
  const x0 = box.cx - box.size / 2
  const y0 = box.cy - box.size / 2
  const sub = k > 1.3 ? 2 : 1
  let o = 0
  for (let j = 0; j < out; j++) {
    for (let i = 0; i < out; i++, o += 4) {
      let r = 0
      let g = 0
      let b = 0
      for (let sj = 0; sj < sub; sj++) {
        for (let si = 0; si < sub; si++) {
          const x = x0 + (i + (si + 0.5) / sub) * k - 0.5
          const y = y0 + (j + (sj + 0.5) / sub) * k - 0.5
          if (x < 0 || y < 0 || x > w - 1 || y > h - 1) { r += 255; g += 255; b += 255; continue }
          const xi = Math.min(w - 2, x | 0)
          const yi = Math.min(h - 2, y | 0)
          const fx = x - xi
          const fy = y - yi
          const p = (yi * w + xi) * 4
          const q = p + w * 4
          const wa = (1 - fx) * (1 - fy)
          const wb = fx * (1 - fy)
          const wc = (1 - fx) * fy
          const wd = fx * fy
          r += src[p] * wa + src[p + 4] * wb + src[q] * wc + src[q + 4] * wd
          g += src[p + 1] * wa + src[p + 5] * wb + src[q + 1] * wc + src[q + 5] * wd
          b += src[p + 2] * wa + src[p + 6] * wb + src[q + 2] * wc + src[q + 6] * wd
        }
      }
      const s = sub * sub
      res[o] = r / s
      res[o + 1] = g / s
      res[o + 2] = b / s
      res[o + 3] = 255
    }
  }
  return res
}

/**
 * 去纸底 + 明暗冷暖。
 * @param {Uint8ClampedArray} src 校过色的方图（纸 ≈ 白）
 * @param {{ light?: number, warm?: number, cut?: number }} opt  light / warm -50…50；cut 0…100，越大去得越多
 * @param {Uint8Array} mask 人工改动：1 擦掉，2 找回
 */
function cutout(src, n, opt, mask) {
  const o = opt || {}
  const total = n * n
  const lo = 8 + clamp(o.cut == null ? 35 : o.cut, 0, 100) * 0.44
  const hi = lo + 26
  const dist = new Uint8Array(total)
  for (let i = 0, p = 0; i < total; i++, p += 4) dist[i] = offWhite(src, p)
  const bg = new Uint8Array(total)
  const stack = new Int32Array(total)
  let top = 0
  const push = (i) => { if (!bg[i] && dist[i] < hi) { bg[i] = 1; stack[top++] = i } }
  for (let i = 0; i < n; i++) { push(i); push((n - 1) * n + i); push(i * n); push(i * n + n - 1) }
  while (top) {
    const i = stack[--top]
    const x = i % n
    if (x > 0) push(i - 1)
    if (x < n - 1) push(i + 1)
    if (i >= n) push(i - n)
    if (i < total - n) push(i + n)
  }
  const gamma = Math.pow(2, -clamp(o.light || 0, -50, 50) / 60)
  const wk = clamp(o.warm || 0, -50, 50) / 50
  const curve = (gain) => {
    const t = new Uint8ClampedArray(256)
    for (let v = 0; v < 256; v++) t[v] = 255 * Math.pow(v / 255, gamma) * gain
    return t
  }
  const R = curve(1 + wk * 0.08)
  const G = curve(1)
  const B = curve(1 - wk * 0.12)
  const out = new Uint8ClampedArray(total * 4)
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const m = mask ? mask[i] : 0
    let a = m === 1 ? 0 : m === 2 ? 1 : bg[i] ? smooth(lo, hi, dist[i]) : 1
    if (a <= 0.004) continue
    let r = src[p]
    let g = src[p + 1]
    let b = src[p + 2]
    if (a < 1) {
      // 半透明边缘把纸白减掉，放到宣纸底上不留白边
      r = clamp((r - 255 * (1 - a)) / a, 0, 255)
      g = clamp((g - 255 * (1 - a)) / a, 0, 255)
      b = clamp((b - 255 * (1 - a)) / a, 0, 255)
    }
    out[p] = R[r | 0]
    out[p + 1] = G[g | 0]
    out[p + 2] = B[b | 0]
    out[p + 3] = a * 255
  }
  return out
}

/** 圆笔刷：1 擦掉 / 2 找回 */
function brush(mask, n, x, y, radius, mode) {
  const r2 = radius * radius
  for (let j = Math.max(0, Math.floor(y - radius)); j <= Math.min(n - 1, Math.ceil(y + radius)); j++) {
    for (let i = Math.max(0, Math.floor(x - radius)); i <= Math.min(n - 1, Math.ceil(x + radius)); i++) {
      if ((i - x) * (i - x) + (j - y) * (j - y) <= r2) mask[j * n + i] = mode
    }
  }
}

/**
 * 点一下擦掉一整块没去干净的纸（两根枝条之间围住的白）。
 * 点到有颜色的地方不动，返回 0；返回擦掉的像素数。
 */
function erasePatch(src, mask, n, x, y, cut) {
  const hi = 8 + clamp(cut == null ? 35 : cut, 0, 100) * 0.44 + 26
  const s = Math.round(y) * n + Math.round(x)
  if (s < 0 || s >= n * n || offWhite(src, s * 4) >= hi) return 0
  const stack = [s]
  const seen = new Uint8Array(n * n)
  seen[s] = 1
  let count = 0
  while (stack.length) {
    const i = stack.pop()
    mask[i] = 1
    count += 1
    const px = i % n
    const near = [px > 0 ? i - 1 : -1, px < n - 1 ? i + 1 : -1, i - n, i + n]
    for (let k = 0; k < 4; k++) {
      const q = near[k]
      if (q >= 0 && q < n * n && !seen[q] && offWhite(src, q * 4) < hi) { seen[q] = 1; stack.push(q) }
    }
  }
  return count
}

module.exports = {
  defaultCorners, detectCorners, cornersOk, trueAspect, rectSize, rectify, whiten, contentBox, cropSquare, cutout, brush, erasePatch
}
