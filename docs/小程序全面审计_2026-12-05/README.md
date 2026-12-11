# 山海造物小程序 · 全面审计（2026-12-05）

> **对象**：`miniprogram/`（页面、分包、组件、utils、云函数）+ `cloudbase/rules/`。
> **基线**：`origin/main` @ `818688f`（`feat(礼赠): 敏感商品对齐主页敏感形态展示`）。PR #43（礼赠揭晓 / 分享卡 / AI 鉴定台）未合入，不在基线内。
> **方式**：只读。本地实测（守卫全量、分包体积估算、静态统计脚本）+ 代码抽读。未部署、未写库、未连线上环境。
> **证据分级**：`本地实测`（本轮跑命令）＞ `代码读到`（file:line）＞ `未验证`（写明缺什么）。
> **用途**：给后续开发定一个「现在在哪、先修什么、哪里不能再长」的基线。上一轮全仓审计见 `docs/全面审计_2026-09-17/`。
>
> **2026-12-11 复核**：见 `docs/交接_2026-12-11_小程序取回与后续开发基座.md`。
> 要点——主库已是最新（独立仓停更）；`check:fast` 207/207；主包回推荐线内（余 47 B）；
> `toggleWant` 目录已删（线上控制台是否已删仍未验证）；`purchase_intents` 读规则仍待点名。

---

## 0. 结论摘要

总体健康：守卫体系成熟（201 条，CI 在 main 上连续绿），主链路（电商、礼赠、注册登录、管理端）处于稳定期。
本轮没有发现 P0。主要风险集中在三处：**一个无鉴权的云函数写口**、**包体积贴线**、**几个巨型文件让改动成本越来越高**。

| # | 结论 | 证据 | 级别 |
|---|------|------|------|
| **S1** | `toggleWant` 云函数接受客户端传入的 `collection` + `productId`，对**任意集合的任意文档**执行 `wantCount: _.inc(1)`，无 openid 校验、无集合白名单、无去重。前端已零引用（死函数），但仍部署可调 | 代码读到：`cloudfunctions/toggleWant/index.js:8-15`；`grep toggleWant` 前端 0 命中 | **P1** |
| **S2** | `purchase_intents` 规则 `read` 仅要求「有 openid」，未限定 `doc._openid == auth.openid` → 任一小程序用户可拉全表（含姓名、手机号） | 代码读到：`cloudbase/rules/purchase_intents.json:2`；2026-09-17 审计 B4 已列，`update` 已收紧为 false，`read` 仍未收 | **P1** |
| **K1** | **主包 1,545,493 B，超出微信 1.5 MB 推荐线约 45 KB**（硬线 1.95 MB 内）。开发者工具「代码质量」会标红，每多加一点主包代码都是在红线外继续长 | 本地实测：主包统计脚本 | **P1** |
| **K2** | **两个分包余量已低于 150 KiB 预警线**：`manager` 1878 KiB（余 74.7 KiB）、`business` 1805 KiB（余 147.8 KiB）。按近两个月的增长速度，`manager` 大约再做 2–3 轮功能就会撞 2 MB 硬线 | 本地实测：`npm run check:subpackage-size` | **P1** |
| **M1** | 跨分包**完全相同的副本 67 组，冗余约 693 KB**。最大几组：`giftShareCard.js` 49 KB×3、`qrcodeGen.js` 55 KB×2、`careDefaults.js` 24 KB×3、`staffAuth.js` 24 KB×3、`storeLedger.js` 35 KB×2。这是分包无法跨包 require 的既定代价，但副本已明显超出 `duplicate-modules` 基线登记的 15 组 | 本地实测：md5 去重脚本 | **P2** |
| **M2** | 巨型文件：`managerPageConfig.js` 12,967 行、`manager/index.wxss` 6,632 行、`workspace/_subviews.wxml` 4,519 行、`pages/user/index.js` 3,256 行、`detail/index.js` 3,196 行、`UserVipCard` wxss 3,071 行。前两者同时是 `manager` 分包体积的主要来源 | 本地实测：行数统计 | **P2** |
| ~~**M3**~~ | **【第三轮复核撤回：误报】** 这 9 页是迁页后保留的**旧地址跳转页**，已在 `check:redirect-stubs` 台账登记保留理由（站内信 / messageHelper 历史映射 / 2027-03 后看访问量再下线），不是孤儿页。原判：9 个页面已注册但**零入站引用**：`extra/artisan/{concept,profile,commission}`、`extra/supplier/{catalog,buyer-cart,buyer-orders,orders,ship,settlement}`。从命名看已被 `b2bdesk` 和 `artisan-commission` 取代 | 本地实测：app.json 注册表 × 全仓 url 引用比对；**未验证**是否有外部入口（扫码、公众号菜单、ERP 跳转） | **P2** |
| **L1** | `app.js:532` 在每次启动 `console.log` 打印用户 openid，正式版也会输出 | 代码读到 | **P2** |
| **L2** | `getArticles` 的 `get_detail` 无鉴权自增阅读数，可被刷 | 代码读到 | **P3** |

---

## 1. 结构基线

| 项 | 数值 |
|---|---|
| 主包页面 | 6（含 5 个 tabBar 页） |
| 分包 / 分包页面 | 8 个 / 167 页：extra 53、feature 37、manager 25、business 23、b2bdesk 20、content 5、ai 3、plays 1 |
| preloadRule | 3 条 |
| lazyCodeLoading | `requiredComponents` ✓ |
| 自定义组件 | 17 |
| 云函数 | 151 个，约 21.96 万行 |
| 数据库规则文件 | 157 |
| 前端源文件 | js 530 / wxss 228 / wxml 217 |
| 图片 | png 126 张共 498 KB，无单张 > 100 KB ✓ |
| 音频 | mp3 17 个共 320 KB，全部在 `manager/assets/audio` |
| 近 30 天提交 | 127 次（`miniprogram/` 路径） |
| 文档 | `miniprogram/docs/` 145 篇、仓库 `docs/` 116 篇 |

## 2. 包体积

| 包 | 编译后估算 | 距 2 MB 硬线 | 状态 |
|---|---|---|---|
| 主包 | 1,545,493 B | 推荐线 1.5 MB 已超 45 KB；硬线 1.95 MB 余约 400 KB | ⚠ 推荐线外 |
| manager | 1878 KiB | 74.7 KiB | ⚠ |
| business | 1805 KiB | 147.8 KiB | ⚠ |
| feature | 1768 KiB | 280 KiB | 关注 |
| extra | 1466 KiB | 582 KiB | 正常 |
| b2bdesk | 545 KiB | — | 正常 |
| plays / content / ai | 167 / 160 / 104 KiB | — | 正常 |

> `feature`（源码 2317 KiB）与 `manager`（源码 2433 KiB）的**源码体积已超 2048 KiB**，目前靠编译压缩落在线内。
> 一旦哪次构建配置变化（比如关闭压缩调试），会直接上传失败。

## 3. 守卫基线（本地实测）

`node scripts/run-guards.mjs --jobs auto --retry-serial`：**201 条，191 通过，10 条失败**，墙钟 74 s。

10 条失败**全部是本地环境问题**，与代码无关（main 的 CI 最近 3 次均 success）：

| 守卫 | 原因 |
|---|---|
| `check:mp-const-assign`、`check:sfc-dev` | 缺 esbuild（本机 `npm ci` 被代理挡在 npmmirror 外） |
| `check:undefined-names` | 同上，回退解析器把 JSDoc 的 `{object\|array}` 当成变量（`config/shipping.js:546`、`cloudfunctions/makeOrder/shipping.js:541`） |
| `check:astro` | 官网类型检查依赖未装全 |
| `test:ai-identify-monitor`、`test:secure-data-read/write`、`test:module-search` | 缺 `@cloudbase/database` 等云端依赖 |
| `check:nav-sources`、`check:private-asset-integrity` | 依赖本机不存在的私有资源目录 |

**结论**：守卫在 CI 上可作为可信闸门；本地全绿需要先能装上 dev 依赖。

耗时 Top 3：`check:undefined-names` 18.0 s、`test:legacy-remap` 7.8 s、`check:wall-qr` 2.8 s。

## 4. 代码质量计数

| 指标 | 数值 | 说明 |
|---|---|---|
| `console.log` | 16 | 其中 `app.js:532` 打印 openid（L1） |
| `console.warn/error` | 598 | 正常的降级日志，量大但不影响体积 |
| TODO | 8 | 可控 |
| `wx.showToast` / `showLoading` / `showModal` | 1207 / 196 / 8 | 弹窗已被 `dialog-ratchet` 守住；toast 量很大，后续可统一走 `utils/toast` |
| `setInterval` / `clearInterval` | 19 / 25 | 逐文件比对未发现只设不清的页面 ✓ |
| 前端直连 `db.collection` | 114 处 | 读为主；写已大部分收归云函数 |
| `wx.cloud.callFunction` | 544 处 | |
| wxss 硬编码色值 / `var(--…)` | 4760 / 19327 | Token 化率约 80%；VI v1 落地后新页面基本走 token，旧页面仍有大量硬编码 |
| `!important` | 141 | |
| `onPageScroll` 内 `setData` | 4 页 | `pages/index`、`articles/detail`、`collection-detail`、`live/studio`。需确认有节流，否则滚动掉帧 |
| `http://` | 0 处真实请求 | 24 处全是注释 / 协议判断 ✓ |
| 主包页 `onShareAppMessage` | 仅首页 | category / atelier / cart / user 四个 tab 页没有自定义分享，右上角转发会用默认标题和截图 |

## 5. 安全面详情

**S1 · toggleWant**

```js
// cloudfunctions/toggleWant/index.js
const { productId, collection } = event
const targetCollection = collection || 'products'
await db.collection(targetCollection).doc(productId).update({ data: { wantCount: _.inc(1) } })
```

云函数以管理员身份写库，规则不生效。任何小程序用户都能对 `orders`、`users` 等集合里的任意文档加一个 `wantCount` 字段并无限自增。
破坏面有限（只能加一个数字字段），但它是**跨集合写口**，且前端早已不用。

**建议**：直接下线（删除云函数目录 + 控制台删除部署）。若要保留「想要」计数，改成固定集合白名单 + 按 openid 去重。

**S2 · purchase_intents 读规则**

把 `read` 改为 `"doc._openid == auth.openid"`；ERP 侧走云函数读。需确认 ERP 当前读法后再改（ERP 属稳定模块，改规则前要点名）。

其余 public-read / `write:false` 规则抽查无问题。

## 6. 孤儿页面（M3）—— 第三轮复核撤回

原判的 9 个「零入站引用」页面（`extra/artisan/{concept,profile,commission}`、`extra/supplier/*` 6 页）实为**迁页后的旧地址跳转页**：
每页只有一个 `onLoad` 原样带参 `redirectTo` 到新地址，供已发出的站内信、收藏入口和旧版本使用；
它们已登记在 `miniprogram/scripts/check-redirect-stubs.mjs` 的 `STUBS` 台账（守卫 R1–R3 保证目标存在、参数不丢、清单一致），
下线时机按台账：`producer` 类等来源清零，`recent` 类 2027-03 后看 We 分析访问量。**本轮不动。**
跳转页体积很小（每页 3 个文件），对 `extra` 余量无实质影响 —— 原报告「释放 80–120 KiB」的估计也一并撤回。

---|---|
| `extra/artisan/concept`、`profile`、`commission` | `b2bdesk/artisan/*`、`artisan-commission` |
| `extra/supplier/catalog`、`buyer-cart`、`buyer-orders`、`orders`、`ship`、`settlement` | `b2bdesk` 采购 / 供货台 |

下线前需确认三件事：

1. 没有小程序码或 scene 指向它们（`check:wall-qr` / 物料台账）；
2. 公众号菜单、ERP、短信里没有硬链；
3. 对应云函数是否仍被 b2bdesk 使用。

确认后可以从 `extra` 分包移除，预计能为 `extra` 释放约 80–120 KiB。

---

## 7. 路线图（建议顺序）

### 第一轮 · 止血（一个 PR，0.5 天）

> **进度（2026-12-05）**：1–4 已完成，分支 `batch/stop-bleed-round1`。待办：控制台手动删除已部署的 `toggleWant`、部署 `getArticles`。
> 施工中另见：`getArticles.get_detail` 不校验 `status`，未发布文章凭 id 可读（是否允许作者预览需产品确认，本轮未改）。

1. 下线 `toggleWant`（S1）。
2. 删 `app.js:532` 的 openid 打印（L1）。
3. `getArticles.get_detail` 浏览量只计有 OPENID 的调用、计数失败不影响读（L2；时间窗去重需新集合，暂缓）。
4. 新增守卫 `check:cf-client-collection`：禁止云函数把 `event.collection` 直接传给 `db.collection()`。防止 S1 这类写口再出现。

### 第二轮 · 体积（主包回到 1.5 MB 内，manager 余量回到 300 KiB 以上）

> **进度（2026-12-05，PR #45）**：1、3、4（giftShareCard）、5 已完成 —— 主包 1,545,493 → 1,479,135 B（#43 品牌分享封面又加回 23 KB 后，再把馆藏筛选面板改分包异步化，合并后 1,480,894 B）；manager 源码 −331.5 KiB（音频改云存储）；
> business 估算余量 147.8 → 197.4 KiB。2（拆 managerPageConfig）不减体积且属稳定期后台重构，转第三轮守则（只许变小）；
> 4 的 `qrcodeGen.js` 改异步会动自提码绘制（同步接口），未做。上线前须先 `npm run upload:work-notice-audio`，并用 `--measure` 重测分包基线。

1. **主包**：统计主包 `utils/` 中仅被分包引用的模块，下沉到分包；目标先回到 1.5 MB 以内。
2. **manager**：拆 `managerPageConfig.js`（12,967 行）。按功能分块后，只在主包外的 manager 页面里按需 require；`manager/index.wxss`（6,632 行）按子视图拆分。
3. **manager 音频**：17 个 mp3（320 KB）改为云存储按需下载，可直接释放约 300 KB。
4. **business**：`giftShareCard.js` / `qrcodeGen.js` 改走分包异步化（`require.async`）或独立分包共享。
5. `check:subpackage-size` 的预警线从 150 KiB 提到 250 KiB，提早报警。

### 第三轮 · 结构（并入日常功能 PR 逐步做）

> **进度（2026-12-05）**：
> 1 撤回（见 §6，是跳转页不是孤儿页）；
> 2 完成 —— 21 份未登记的逐字节副本（customHelper ×3、petMemorialHelper ×3、CouponPrintMint、mp-html、pageNav、care-common 等）登记进 `subpackage-mirrors.json`，`check:subpackage-refs` 从此拦漂移；
> 3 以守卫落地 —— 新增 `check:giant-files`：8 个巨型文件行数只许变小（余地 +30），新文件 > 2500 行即红；真正拆分随各模块功能改动做；
> 4 依赖 PR #43 的 `brandShareCard`，待 #43 合入后补；
> 5 完成 —— 4 页中只有 `content/collection-detail` 每个滚动事件都 setData（还带着模板没用到的 `headerOpacity`），已改为取整去重、头图滚出视口后停止更新；其余 3 页已有节流 / 状态比较 / 不 setData。

1. 孤儿页面确认后下线（M3）。
2. 副本收敛：把 67 组重复文件纳入 `duplicate-modules` 基线并加同步校验，至少保证副本之间不漂移。
3. 巨型页面拆组件：`pages/user/index.js`、`detail/index.js`、`workspace/_subviews.wxml`。新功能不再往这几个文件里加。
4. 四个 tab 页补 `onShareAppMessage`，复用 `utils/brandShareCard.js`（PR #43 引入）。
5. 4 个 `onPageScroll` 页面核查节流。

### 第四轮 · 规则（需点名稳定模块后做）

1. `purchase_intents` 读规则收紧（S2），ERP 改走云函数读。

---

## 8. 后续开发守则（基于本次基线）

- **主包冻结**：在回到 1.5 MB 以内之前，主包只减不增。新功能一律进分包。
- **manager / business 限增**：余量回到 300 KiB 之前，新功能优先放 `feature`、`extra` 或新开分包。
- **不再往巨型文件里加代码**：上面 M2 列出的 6 个文件，新增逻辑写成独立模块或组件。
- **云函数不接受客户端指定集合名**。
- **新页面走 VI v1 token**，不再写硬编码色值（`check:mp-contrast` 已覆盖对比度，硬编码色值数量建议后续加棘轮）。

## 附：本轮未覆盖

- 线上真机性能（启动耗时、首屏 setData 体积）：需要开发者工具性能面板或 We 分析数据。
- 云函数运行时错误率、冷启动：需要 CloudBase 控制台监控权限。
- 内容安全 openapi 权限是否已在控制台勾选（2026-09-17 审计 C5 的遗留项）。
