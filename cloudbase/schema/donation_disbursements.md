# donation_disbursements · 1% 捐赠登记

> 2026-12-27 新增（产品负责人：1% 捐赠年底承诺，超管上传捐款证明，可选择发私信、在捐赠页展示）。
> 一笔真实捐款一份文档。应捐金额不存这里，每次由订单现算（口径见 `getMyDonations/donationLedger.js`）。

## 权限

| 通道 | 权限 |
|---|---|
| 客户端（Web / 小程序） | ❌ 不可读、不可写 |
| 云函数（服务端 SDK） | ✅ `manageDonations` 读写（仅超管，写操作记 `staff_audit_logs`）；`getMyDonations` 只读 `showOnPage = true` 的 |

规则文件：`cloudbase/rules/donation_disbursements.json` = `{ "read": false, "write": false }`

## 字段

- `year`：捐赠年度（对应哪一年的 1%，不一定等于捐款发生的年份）
- `recipient`：受捐机构全称；`amountFen`：金额（分）；`paidDate`：捐出日期 `YYYY-MM-DD`；`note`：说明
- `proofs`：捐款证明图片 fileID，最多 9 张，存 `donation-proofs/<年月>/`
- `showOnPage`：是否在顾客「我的捐赠」页展示；`sendLetter`：是否发送私信
- `letterStartedAt` / `letterDoneAt` / `letterSent`：私信进度。开始发送后，年度、机构、金额、日期不能再改，也不能删除
- `createdAt` / `createdBy` / `updatedAt` / `updatedBy`

集合没建时：读 → 当作没有登记；第一次保存自动创建。

私信写入 `user_messages`，`_id` = `donation_report_<捐款 id>_<openid>`，同一笔捐款每人只有一封。
