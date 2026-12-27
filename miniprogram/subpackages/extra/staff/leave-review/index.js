const { reviewPage } = require('../utils/reviewPage')

Page(reviewPage({
  permission: 'leaveReview',
  listAction: 'leavePendingList',
  reviewAction: 'leaveReview',
  mapRow: (row) => ({
    rangeText: row.startKey === row.endKey ? (row.startKey || '') : `${row.startKey || ''} 至 ${row.endKey || ''}`,
    durationLabel: row.durationLabel || ''
  }),
  confirmText: (row) => [row.staffName || '同事', row.leaveTypeLabel, row.rangeText, row.durationLabel].filter(Boolean).join(' · ')
}))
