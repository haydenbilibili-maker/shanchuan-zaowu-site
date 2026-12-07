# app_skin_config · 节日皮肤配置

> 2026-12-07 多皮肤模式新增。超管在工作台「节日皮肤」页设置每套皮肤的开关与档期；
> 云函数 `getContentDisplayFlags` 读它并按**服务端北京时间**算出当前生效皮肤，随内容开关一起下发（`flags.skin`）。

## 权限

| 通道 | 权限 |
|---|---|
| 客户端（Web / 小程序） | ❌ 不可读、不可写（只经云函数 `getContentDisplayFlags`） |
| 云函数（服务端 SDK） | ✅ 读写 |

规则文件：`cloudbase/rules/app_skin_config.json` = `{ "read": false, "write": false }`

## 写入方（云函数）

- `getContentDisplayFlags`：`saveSkin`（仅超管，整份 `set`）；`get` 只读

**不混进 `content_display_flags`**：内容开关的保存是整份归一化覆盖，ERP / 店长端任何一次保存都会把混在里面的皮肤静默重置。

## 文档

只有一份：`_id = main`

- `skins`：`{ <皮肤 id>: { mode: 'off' | 'auto' | 'on', from: 'MM-DD', to: 'MM-DD' } }`
  - 只认云函数 `SKIN_REGISTRY` 登记过的 id（当前：`christmas`）；档期含首尾、可跨年；非法值回落默认档期
- `updatedBy` / `updateTime`

集合未创建时：读 → 全部关闭（默认皮肤）；写 → 提示先创建集合。
