const { reviewPage } = require('../utils/reviewPage')

Page(reviewPage({
  permission: 'reimburseReview',
  listAction: 'reimbursePendingList',
  reviewAction: 'reimburseReview',
  mapRow: (row) => ({
    amountDisplay: Number(row.amount || 0).toFixed(2),
    images: (row.images || []).filter(Boolean)
  }),
  confirmText: (row) => `${row.staffName || '店员'} · ${row.category || '报销'} · ¥${row.amountDisplay}`
}))
