# calendar_films · 博物日历一分钟影片

> 2026-12-26 新增（产品负责人：视频节目版本的博物日历在小程序博物日历里体现与融合）。
> 视频本身在本馆视频号（与小程序同主体），这里只登记「哪天放哪一条」。一天一份文档，`_id` = `mmdd`（如 `0101`）。

## 权限

| 通道 | 权限 |
|---|---|
| 客户端（Web / 小程序） | ❌ 不可读、不可写 |
| 云函数（服务端 SDK） | ✅ `manageCalendarFilms` 读写（保存记 `staff_audit_logs`） |

规则文件：`cloudbase/rules/calendar_films.json` = `{ "read": false, "write": false }`

## 字段

- `feedId`：视频号助手里这条视频的 ID
- `finder`：视频号 ID（`sph` 开头），固定为本馆视频号
- `updatedAt` / `updatedBy`

撤下某天 = 删除那一份。集合没建时：读 → 当作没有影片；第一次保存自动创建。

顾客端 `calendar` 动作：`days` 是已登记的全部日子（月历标记），`films` 只含已到日子（北京时间）的视频参数。
