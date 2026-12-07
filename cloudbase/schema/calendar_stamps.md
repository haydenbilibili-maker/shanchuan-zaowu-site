# calendar_stamps · 博物日历集章册

> 2026-12-07 博物日历 2.0 新增。用户在**当天**（北京时间，服务端判定）打开日签 = 盖一枚日戳；集章册按日收集。

## 权限

| 通道 | 权限 |
|---|---|
| 客户端（Web / 小程序） | ❌ 不可读、不可写（只经云函数 `manageAtlas` 读写） |
| 云函数（服务端 SDK） | ✅ 读写 |

规则文件：`cloudbase/rules/calendar_stamps.json` = `{ "read": false, "write": false }`

## 写入方（云函数）

- `manageAtlas`：`collectCalendarDay`（盖戳，日期只认服务端）、`calendarStamps`（只读本人一份）

## 幂等 / 防重

一人一年一份文档：`_id = <openid>_2027`；同一天再打开不重复写（`days[MMDD]` 已有即跳过）。
集合未创建时云函数静默跳过盖戳，**不影响**点亮图鉴。

## 字段

- `_id`：`<openid>_2027`
- `_openid`
- `year`：2027
- `days`：`{ MMDD: 盖戳时间戳(ms) }`
- `createdAt` / `updatedAt`：时间戳(ms)
