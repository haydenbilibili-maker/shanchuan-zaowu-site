const { account } = require('../../utils/careChecks')

const LABELS = { pending: '待回复', replied: '已回复', resolved: '已处理', archived: '已归档', unknown: '状态待确认' }
function dateText(ts) {
  if (!Number.isFinite(ts) || ts <= 0 || ts > 8640000000000000 - 28800000) return ''
  return new Date(ts + 28800000).toISOString().slice(0, 16).replace('T', ' ')
}

function ticketView(ticket) {
  const events = []
  const add = (label, at, body) => events.push({ index: events.length, label, at, date: dateText(at), body: body || '' })
  add('提交留言', ticket.created, ticket.message)
  for (const reply of ticket.replies) add('专员回复', reply.at, reply.content)
  if (ticket.resolved) add('标记已处理', ticket.resolved)
  if (ticket.archived) add('归档', ticket.archived)
  if (ticket.reopened) add('重新受理', ticket.reopened)
  events.sort((a, b) => (a.at || 0) - (b.at || 0) || a.index - b.index)
  const latest = ticket.replies[ticket.replies.length - 1]
  return {
    id: ticket.id, suffix: ticket.id.slice(-6).toUpperCase(), date: dateText(ticket.created),
    product: ticket.product || (ticket.repair ? '修复咨询' : '标本养护'),
    type: ticket.repair ? '修复咨询' : '养护留言',
    status: ticket.status, label: LABELS[ticket.status] || LABELS.unknown,
    summary: latest ? '专员回复　' + latest.content : ticket.message,
    events
  }
}

Page({
  data: { loading: true, rows: [], more: false, error: '', pending: false, single: false, expanded: '', warning: '' },

  onLoad(options) {
    wx.hideShareMenu()
    this._ticket = options && options.ticketId || ''
    this.setData({ single: !!this._ticket })
  },
  onShow() { return this.reload() },
  onHide() {
    this._task = null
    this.setData({ rows: [], loading: true, more: false, warning: '' })
  },
  onUnload() { this._task = null },

  reload() {
    this._task = null
    this._offset = 0
    const owner = account()
    if (owner !== this._owner) this.setData({ expanded: '' })
    this._owner = owner
    this.setData({ rows: [], more: false, warning: '', error: '' })
    return this.load()
  },

  async load() {
    if (this._task) return
    const owner = account()
    if (owner !== this._owner) return this.reload()
    if (!owner) {
      this.setData({ loading: false, error: '请先在「我的」登录，再查看自己的养护留言。' })
      return
    }
    const task = this._task = {}
    this.setData({ loading: true, error: '' })
    try {
      const payload = { action: 'careTickets', offset: this._offset, pending: this.data.pending }
      if (this._ticket) payload.ticketId = this._ticket
      const { result } = await wx.cloud.callFunction({ name: 'getCareSpecimens', data: payload })
      if (task !== this._task) return
      if (owner !== account()) return this.reload()
      const data = result && result.data
      // 旧版云函数对未知 action 返回已签收藏品，不能把它当作空留言。
      if (!result || !result.success || !data || data.kind !== 'careTickets' || !Array.isArray(data.items) ||
        (data.more && (!Number.isSafeInteger(data.next) || data.next <= this._offset))) throw Error('unavailable')
      const rows = this.data.rows.slice()
      const seen = new Set(rows.map(row => row.id))
      for (const item of data.items) {
        if (!item.id || seen.has(item.id) || (this._ticket && this._ticket !== item.id)) continue
        rows.push(ticketView(item))
        seen.add(item.id)
      }
      this._offset = data.next
      this.setData({ rows, more: !!data.more, expanded: this._ticket || this.data.expanded })
    } catch (_) {
      if (task !== this._task) return
      if (owner !== account()) return this.reload()
      this.setData({ error: '暂时无法读取进度，可到「山海有信」查看回执与回复。' })
    } finally {
      if (task === this._task) {
        this._task = null
        this.setData({ loading: false })
      }
    }
  },
  select(e) {
    const pending = e.currentTarget.dataset.mode === 'pending'
    if (!this._ticket && pending === this.data.pending) return
    this._ticket = ''
    this.setData({ pending, single: false, expanded: '' })
    return this.reload()
  },
  toggle(e) {
    if (account() !== this._owner) return this.reload()
    const id = e.currentTarget.dataset.id
    this.setData({ expanded: id === this.data.expanded ? '' : id })
  },
  openCare() {
    const pages = getCurrentPages()
    const previous = pages[pages.length - 2]
    if (previous && previous.route === 'subpackages/extra/user/care-log/index') return wx.navigateBack()
    wx.navigateTo({ url: '/subpackages/extra/user/care-log/index',
      fail: () => this.setData({ warning: '暂时打不开养护记录，请稍后再试' }) })
  }
})
