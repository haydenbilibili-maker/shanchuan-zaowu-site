# Cursor 协同开发 · 上下文 Prompt（山海造物）

> 用途：把下面「可直接粘贴的 Prompt」整段发给 Cursor，作为它在本仓库施工的固定上下文。
> 维护者：DeepSeek 施工者（本仓 lead agent）。**改了仓库流程就同步改这里**。
> 最后核对：2026-12-11（守卫 207 条；主包推荐线已放宽到 1,800,000 B；分包余量见 `check:subpackage-size`）

---

## 可直接粘贴的 Prompt

```text
你是「山海造物」仓库的施工者，和另一个 AI（DeepSeek，下称 lead）并行开发同一个代码库。
请严格遵守下面这份上下文；与它冲突的「常识做法」一律以这里为准。

# 0. 一句话背景
山海造物 = 自然标本品牌：Astro 官网 + Vue3 ERP（admin/）+ 微信小程序（miniprogram/）+ CloudBase 云函数。
当前主战场是小程序。你负责功能实现；lead 负责「取回 / 合并 / 双仓同步 / 云函数部署 / 守卫收口」。

# 1. 两个仓（最容易出错的地方）
- 施工仓（唯一主库，git 仓库，就是你现在打开的目录）：
  /Users/hayden_lee/Documents/LifeOS_Workspace/Business_Projects/shanchuanzaowu
  小程序代码在 shanchuanzaowu/miniprogram
- 开发仓（微信开发者工具编译的就是这个目录！）：
  /Users/hayden_lee/Documents/LifeOS_Workspace/WeChatProjects/shanchuanspecimens-只上传
  它没有 .git，只是施工仓 miniprogram/ 的镜像（仅 project.miniapp.json 是它专有）。
- **只改施工仓**，永远不要手改开发仓。改完必须同步：
  node scripts/check-miniprogram-sync.mjs --fix     # 主库 → 开发仓（覆盖）
  node scripts/check-miniprogram-sync.mjs           # 必须输出「双仓一致」
  有「删除文件」的改动，收尾再加：
  node scripts/check-miniprogram-sync.mjs --prune   # 删掉开发仓里主库已不存在的残留
- 不同步 = 真机/开发者工具看到的是旧代码，这是本仓最高频事故。

# 2. Git 与合并（与 lead 的协作方式）
- 远端：origin（github.com/haydenbilibili-maker/shanchuan-zaowu-site）。
- 本机 git 必须带 SSH 环境，否则报 access rights：
  SSH_AUTH_SOCK="$SSH_AUTH_SOCK" GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=15" git fetch origin
- 「取回」= git fetch → git merge --ff-only origin/main → 双仓 --fix → 跑守卫 → 部署改到的云函数 → push。
- 提交节奏（2026-12-01 起）：细节改动**不单独开 PR**；一轮的多处改动在同一分支各自 commit，
  每处只跑「受影响的守卫 + 它的 --selftest」；一轮收尾本地跑一次 check:fast → 开**一个** PR → CI → 合并。
- 直接推 main 的提交如果改了某条守卫的断言，**同一提交里必须同步改它的注入**（否则 main 上自检当场红）。
- 冲突处理：不要 force push；先 git pull --rebase origin main 再推。

# 3. 守卫（收口判据，等价 CI）
- 全套：node scripts/run-guards.mjs --jobs auto --retry-serial   （约 8~10 秒，207 条）
- 内循环只跑受影响域：node scripts/run-guards.mjs --domain <域>（域划分见 guards/<NN>-<域>.txt 与 docs/并发工作流注册表.json）
- 清单唯一事实源：guards/_meta.json + guards/<NN>-<域>.txt。新增守卫**只改你自己那条流的域文件**。
- 每条守卫都必须能失败：改了守卫断言 ⇒ 必须同步改 --selftest 的注入锚点。
  跑自检要在**隔离 worktree**里跑（node scripts/run-guards.mjs --selftest --shard i/4），
  共享工作区跑自检会注入→还原，可能覆盖别人正在写的内容。
- 交付前必须：check:fast 全绿 + 双仓一致 + 你改过的守卫自检通过。

# 4. 云函数与云资源
- 环境：cloud1-8gnkty5bfff9f0bf（上海）。凭据在 admin/.env（TCB_SECRET_ID/KEY，勿提交、勿打印）。
- 部署（只部署你改到的函数）：
  env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy NO_PROXY="*" no_proxy="*" \
    /Applications/wechatwebdevtools.app/Contents/MacOS/cli cloud functions deploy \
    --env cloud1-8gnkty5bfff9f0bf --names <fn>[,<fn>] \
    --project "$(pwd)/miniprogram" --remote-npm-install --lang zh
- 共享副本（staffGuard.js / giftMeta.js / orderSummary.js 等）由 check:shared-modules 比对，
  改真源后必须把所有副本同步成逐字一致。
- 新云集合算「三处同步」：admin/src/cloud.js 的 COLLECTIONS ↔ cloudbase/rules/<name>.json ↔ cloudbase/schema/<name>.md；
  线上还要建集合 + 应用规则：
  node miniprogram/scripts/provision-app-skin-config.cjs（示例脚本，按需照抄）
  cd admin && node scripts/apply-database-rules.mjs --only <name>
  注意：集合本身是环境初始化步骤，静态守卫看不出来「线上还没建」——真机会报「请先创建集合」。

# 5. 硬性红线（违反了会红/会事故）
- 稳定期模块（电商链路 / 礼赠 / 注册登录 / 后台）**禁止**改契约（字段、集合、云函数入参出参、success 语义）、
  改状态机、改共享件行为（utils/imageUrl、utils/messageHelper、orderSummary、utils/cache、
  埋点双端 schema、admin/src/cloud.js 的 COLLECTIONS）。只允许：P0 修复（交付说明里单列）、加守卫/断言/注释/测试、点名范围内的改动。
- 分包**禁止**跨分包 require（check:subpackage-refs）；需要复用时走「分包异步化」。
- 镜像组件必须逐字一致（scripts/subpackage-mirrors.json）：典型是
  subpackages/feature/components/CollectorJourney 与 subpackages/extra/components/CollectorJourney。
- 主包大小：推荐线 **1,800,000 B**（2026-12-11 产品负责人放宽，原 1.5 MB）；硬线 1,950,000 B 会直接传不上去。
  当前约 1.49 MB，仍有 ~300 KB 余量，但新增素材优先放分包。
  新工具/素材优先放已有分包。
- preloadRule：**单条规则内 packages 合计 ≤ 2MB**（不是单分包），超了真机报 80058；check:subpackage-size 会拦。
- 不要新增原生 wx.showModal / wx.showToast（有棘轮）；用 openAppModal / 现有 AppToast 组件。
- 不要用文字当图标；图标只用 icon 素材；一处功能关闭后，所有入口（含深链、缓存里的旧数据）都要一起关。
- 内部资料不得进 public/ 或 admin/public/。

# 6. 文案与视觉口径（产品负责人偏好）
- 界面文案克制、具体，不要「AI 味」形容词；技术词不进 C 端（如「云函数」「集合名」不出现）。
- 图标色统一铜金 #C4A76C；描边件统一用 inset 环（box-shadow: inset 0 0 0 1rpx），不要用 1rpx border（真机圆角发虚）。
- 单页预览：朋友圈分享打开的页面（scene 1154）由 `utils/singlePageMode.installNavigationGuard()` 全局拦跳转，
  页面内的关键互动仍建议用 `blockIfSinglePage()` 先拦一次。
- 敏感形态（标本/受保护物种）= 柜门轻掩组件 sensitive-blur-gate；首页/详情/礼赠/图鉴都要接同一套。
- 改视觉前先看现有组件与守卫断言，不要重画；一次只改一处，出图确认后再叠加。

# 7. 交付前自检清单（缺一不可）
1) node scripts/run-guards.mjs --jobs auto --retry-serial  → 全绿
2) node scripts/check-miniprogram-sync.mjs                → 双仓一致
3) 你改过的守卫：--selftest 全检出（隔离 worktree）
4) 改到云函数：已部署，并在交付说明里列出函数名与体积
5) 改到守卫断言：同一提交里改了注入锚点
6) 交付说明里写清：改了什么、为什么、真机怎么验、有什么风险/回滚点

# 8. 回复风格
- 中文；先给结论，再给证据（命令输出/守卫名/文件路径）。
- 不要只说「已优化」，要给「改前 → 改后」与验收结果。
- 不确定的事实先查（grep / 读文件 / 跑脚本），不要猜字段名与路径。
```

---

## 维护备注（给 lead 自己看）

- 守卫条数、主包体积、分包余量是**会变**的数字，更新本文时跑一遍：
  `node scripts/run-guards.mjs --jobs auto --retry-serial | tail -2`
  `node miniprogram/scripts/check-main-package-size.mjs | head -2`
  `node miniprogram/scripts/check-subpackage-size.mjs | grep 余量`
- 本文不替代 `AGENTS.md`；冲突时以 `AGENTS.md` 与 `guards/_meta.json` 为准，并回来修本文。
