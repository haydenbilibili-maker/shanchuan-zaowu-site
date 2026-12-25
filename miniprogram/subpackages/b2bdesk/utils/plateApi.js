/**
 * 手绘图版 · 端上调用与上传（标本师处理页 / 超管审核页共用）
 * 原图走 uploadRaw：不压缩、不改尺寸；服务端会按字节数核对有没有传完整。
 */
const FN = 'manageHandPlates'

async function call(action, data) {
  let r = null
  try {
    const res = await wx.cloud.callFunction({ name: FN, data: Object.assign({ action }, data || {}) })
    r = (res && res.result) || {}
  } catch (e) {
    throw new Error('网络有点慢，请稍后再试')
  }
  if (!r.success) {
    const err = new Error(r.msg || '没有办成，请稍后再试')
    err.code = r.code
    throw err
  }
  return r.data || {}
}

function uploadRaw(no, kind, filePath, onProgress) {
  const ext = ((/\.(png|jpe?g)$/i.exec(filePath) || [])[1] || 'jpg').toLowerCase()
  const cloudPath = `hand-plates/${no}/${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
  return new Promise((resolve, reject) => {
    const task = wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: (r) => (r && r.fileID ? resolve(r.fileID) : reject(new Error('图片没传上去，请重试'))),
      fail: () => reject(new Error('图片没传上去，请重试'))
    })
    if (onProgress && task && task.onProgressUpdate) task.onProgressUpdate((p) => onProgress(p.progress || 0))
  })
}

/** 拍照 / 相册（原图）；取消返回 null */
function pickPhoto(source) {
  return new Promise((resolve) => {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['original'],
      sourceType: source ? [source] : ['camera', 'album'],
      success: (r) => {
        const f = (r.tempFiles || [])[0]
        resolve(f ? { path: f.tempFilePath, bytes: Number(f.size) || 0 } : null)
      },
      fail: () => resolve(null)
    })
  })
}

/** 微信聊天里的扫描件；取消返回 null */
function pickChatFile() {
  return new Promise((resolve) => {
    wx.chooseMessageFile({
      count: 1,
      type: 'all',
      extension: ['jpg', 'jpeg', 'png', 'JPG', 'JPEG', 'PNG'],
      success: (r) => {
        const f = (r.tempFiles || [])[0]
        resolve(f ? { path: f.path, bytes: Number(f.size) || 0, name: f.name || '' } : null)
      },
      fail: () => resolve(null)
    })
  })
}

/** 以磁盘上的真实字节数为准（选图回调的 size 个别机型不准） */
function fileBytes(path, fallback) {
  return new Promise((resolve) => {
    try {
      wx.getFileSystemManager().getFileInfo({ filePath: path, success: (r) => resolve(Number(r.size) || fallback || 0), fail: () => resolve(fallback || 0) })
    } catch (e) {
      resolve(fallback || 0)
    }
  })
}

function dayText(mmdd) {
  const s = String(mmdd || '')
  return s.length === 4 ? `${Number(s.slice(0, 2))} 月 ${Number(s.slice(2))} 日` : ''
}

module.exports = { call, uploadRaw, pickPhoto, pickChatFile, fileBytes, dayText }
