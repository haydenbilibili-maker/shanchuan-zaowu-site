/**
 * 品牌素材导出：全部在浏览器里生成，不经过服务器、不写云端
 */
import { SLATE_H, SLATE_W } from './slates.js'

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function downloadText(content, filename, type = 'text/plain') {
  saveBlob(new Blob([content], { type: `${type};charset=utf-8` }), filename)
}

export const downloadSvg = (svg, filename) => downloadText(svg, filename, 'image/svg+xml')

/** SVG → PNG。文字用本机字体渲染，装了思源字体的电脑导出最接近设计稿 */
export async function downloadPng(svg, filename, width = SLATE_W, height = SLATE_H) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = () => reject(new Error('画面渲染失败'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(img, 0, 0, width, height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('浏览器没有生成图片')
    saveBlob(blob, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}
