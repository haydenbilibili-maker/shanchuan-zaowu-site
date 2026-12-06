/**
 * 刻版线描 → canvas 2d（2026-12-07）
 *
 * 为什么不直接 drawImage(svg)：真机 canvas 的 createImage 对 SVG data URI 支持参差（部分安卓空白），
 * 分享卡 / 海报 / 集章册长图又必须带图。图版只用到 SVG 的一个小子集（path 的 M L H V C Q T A Z 及小写、
 * circle / ellipse / rect、<g transform>），这里逐条翻成 canvas 调用，和页面上的 <image> 是同一份 SVG。
 */

const NUM = /-?\d*\.?\d+(?:e-?\d+)?/gi

function attrs(tag) {
  const o = {}
  const re = /([a-z-]+)="([^"]*)"/gi
  let m
  while ((m = re.exec(tag))) o[m[1]] = m[2]
  return o
}

function applyTransform(ctx, t) {
  if (!t) return
  const re = /(translate|scale|matrix|rotate)\(([^)]*)\)/g
  let m
  while ((m = re.exec(t))) {
    const v = (m[2].match(NUM) || []).map(Number)
    if (m[1] === 'translate') ctx.translate(v[0] || 0, v[1] || 0)
    else if (m[1] === 'scale') ctx.scale(v[0], v.length > 1 ? v[1] : v[0])
    else if (m[1] === 'matrix') ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5])
    else if (m[1] === 'rotate') {
      const a = ((v[0] || 0) * Math.PI) / 180
      if (v.length >= 3) {
        ctx.translate(v[1], v[2])
        ctx.rotate(a)
        ctx.translate(-v[1], -v[2])
      } else ctx.rotate(a)
    }
  }
}

/** 圆弧（图版里只有 rx = ry 的情形）：端点式 → 圆心式 */
function arcTo(ctx, x0, y0, rx, ry, large, sweep, x, y) {
  const r = Math.max(rx, ry)
  const dx = (x - x0) / 2, dy = (y - y0) / 2
  const d2 = dx * dx + dy * dy
  if (!d2) return
  const rr = Math.max(r, Math.sqrt(d2))
  let h = Math.sqrt(Math.max(0, rr * rr - d2)) / Math.sqrt(d2)
  if (large === sweep) h = -h
  const cx = x0 + dx - h * dy, cy = y0 + dy + h * dx
  const a0 = Math.atan2(y0 - cy, x0 - cx), a1 = Math.atan2(y - cy, x - cx)
  ctx.arc(cx, cy, rr, a0, a1, !sweep)
}

function tracePath(ctx, d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/gi) || []
  let i = 0
  let cmd = ''
  let x = 0, y = 0, sx = 0, sy = 0
  let qx = null, qy = null // 上一段二次曲线控制点（T 用）
  let cxp = null, cyp = null // 上一段三次曲线控制点（S 用）
  const num = () => Number(toks[i++])
  ctx.beginPath()
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++]
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    if (C === 'Z') {
      ctx.closePath()
      x = sx; y = sy
      qx = qy = cxp = cyp = null
      continue
    }
    if (C === 'M') {
      x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num()
      ctx.moveTo(x, y)
      sx = x; sy = y
      cmd = rel ? 'l' : 'L'
      qx = qy = cxp = cyp = null
    } else if (C === 'L') {
      x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num()
      ctx.lineTo(x, y)
      qx = qy = cxp = cyp = null
    } else if (C === 'H') {
      x = (rel ? x : 0) + num()
      ctx.lineTo(x, y)
    } else if (C === 'V') {
      y = (rel ? y : 0) + num()
      ctx.lineTo(x, y)
    } else if (C === 'C') {
      const ox = rel ? x : 0, oy = rel ? y : 0
      const a = ox + num(), b = oy + num(), c = ox + num(), e = oy + num()
      x = ox + num(); y = oy + num()
      ctx.bezierCurveTo(a, b, c, e, x, y)
      cxp = c; cyp = e; qx = qy = null
    } else if (C === 'Q') {
      const ox = rel ? x : 0, oy = rel ? y : 0
      qx = ox + num(); qy = oy + num()
      x = ox + num(); y = oy + num()
      ctx.quadraticCurveTo(qx, qy, x, y)
      cxp = cyp = null
    } else if (C === 'T') {
      const nqx = qx == null ? x : 2 * x - qx, nqy = qy == null ? y : 2 * y - qy
      const nx = (rel ? x : 0) + num(), ny = (rel ? y : 0) + num()
      ctx.quadraticCurveTo(nqx, nqy, nx, ny)
      qx = nqx; qy = nqy; x = nx; y = ny
    } else if (C === 'A') {
      const rx = num(), ry = num()
      num()
      const large = num(), sweep = num()
      const nx = (rel ? x : 0) + num(), ny = (rel ? y : 0) + num()
      arcTo(ctx, x, y, rx, ry, large, sweep, nx, ny)
      x = nx; y = ny
    } else {
      i++ // 未知命令：跳过一个数，避免死循环
    }
  }
}

function paint(ctx, a, st) {
  const fill = a.fill != null ? a.fill : st.fill
  const stroke = a.stroke != null ? a.stroke : st.stroke
  const sw = a['stroke-width'] != null ? Number(a['stroke-width']) : st.sw
  if (fill && fill !== 'none') {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke && stroke !== 'none' && sw > 0) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = sw
    ctx.stroke()
  }
}

/**
 * 在 (x, y) 处画 size×size 的图版
 * @param ctx  canvas 2d context
 * @param svg  plateSvg() 的输出
 */
function drawPlate(ctx, svg, x, y, size) {
  if (!svg) return
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 120, size / 120)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const rootA = attrs((svg.match(/<svg[^>]*>/) || [''])[0])
  const stack = [{ fill: rootA.fill || 'none', stroke: rootA.stroke || '#5A4426', sw: Number(rootA['stroke-width'] || 1.1) }]
  const re = /<(\/?)(g|path|circle|ellipse|rect)\b([^>]*?)(\/?)>/g
  let m
  while ((m = re.exec(svg))) {
    const closing = m[1] === '/'
    const tag = m[2]
    const a = attrs(m[3])
    const st = stack[stack.length - 1]
    if (tag === 'g') {
      if (closing) {
        stack.pop()
        ctx.restore()
        continue
      }
      ctx.save()
      applyTransform(ctx, a.transform)
      stack.push({
        fill: a.fill != null ? a.fill : st.fill,
        stroke: a.stroke != null ? a.stroke : st.stroke,
        sw: a['stroke-width'] != null ? Number(a['stroke-width']) : st.sw
      })
      if (m[4] === '/') {
        stack.pop()
        ctx.restore()
      }
      continue
    }
    if (closing) continue
    ctx.save()
    applyTransform(ctx, a.transform)
    if (tag === 'path') tracePath(ctx, a.d || '')
    else if (tag === 'circle') {
      ctx.beginPath()
      ctx.arc(Number(a.cx), Number(a.cy), Number(a.r), 0, Math.PI * 2)
    } else if (tag === 'ellipse') {
      ctx.beginPath()
      const rx = Number(a.rx), ry = Number(a.ry)
      ctx.save()
      ctx.translate(Number(a.cx), Number(a.cy))
      ctx.scale(1, ry / rx)
      ctx.arc(0, 0, rx, 0, Math.PI * 2)
      ctx.restore()
    } else if (tag === 'rect') {
      ctx.beginPath()
      ctx.rect(Number(a.x), Number(a.y), Number(a.width), Number(a.height))
    }
    paint(ctx, a, st)
    ctx.restore()
  }
  ctx.restore()
}

module.exports = { drawPlate }
