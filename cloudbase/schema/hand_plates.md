# hand_plates · 博物日历手绘图版

> 2026-12-25 新增（产品负责人：手绘由标本师在标本师工作台上传与初步处理，超管审核；原作即标本产品，会出售；版权归工作室）。
> 一件原作一份文档，`_id` = 编号 `SH-P-0001`（商品、证书、图版共用）。

## 权限

| 通道 | 权限 |
|---|---|
| 客户端（Web / 小程序） | ❌ 不可读、不可写 |
| 云函数（服务端 SDK） | ✅ `manageHandPlates` 读写（写动作记 `staff_audit_logs`） |

规则文件：`cloudbase/rules/hand_plates.json` = `{ "read": false, "write": false }`

## 状态

`sketch` 待交草图 → `sketchReview` 草图待核对 → `paint` 待拍手绘 → `plateReview` 待终审 → `mount` 可以装裱 → `finished` 待排期 → `live` 已上线；`library` 已入图库（自主上传的，通过了但没排上日历）；`void` 已作废。

自主上传从 `paint` 开始，终审通过直接到 `live` 或 `library`。

## 字段

- `mmdd` / `nameZh` / `nameLatin` / `guarded`：日历上的一天与物种（自主上传没对上日历时 `mmdd` 为空）；`guarded` = 提示受保护，派单时须确认已核对标本来源
- `origin`：`assign` 派单 | `self` 标本师自主上传（2026-12-25 以前的没有这个字段，按派单算）
- `sourceChecked`：自主上传的受保护物种，终审时已核对来源
- `framerId` / `artistOpenid` / `artistName`：执笔标本师
- `brief` 派单要求；`reject` 最近一次退回原因
- `sketch` / `original` / `plate` / `work`：`{ fileID, bytes, width, height, type, alpha }`（草图 / 原图 / 日签用图 / 装裱后成品照）
- `from`：`photo` 手机拍摄 | `scan` 扫描件
- `medium` 画材、`sizeText` 尺寸、`memo` 手记（≤ 30 字）、`source` 参考来源
- `productId`：对应商品（可空）；在售与否跟着商品库存走，不在这里另存
- `log`：最近 40 条流转 `{ at, by, to, note }`；`rev`：条件更新用的版本号
- `createdBy` / `createdAt` / `updatedAt`

不登记买家信息，买家只留在订单里。

## 云存储

`hand-plates/<编号>/{sketch,original,plate,work}_*`。日签与成品照要给顾客看，保持可读；`original_*` 与 `sketch_*` 建议在控制台存储权限里设为不可公开读（工作台用云函数签发的临时链接，不受影响）。
