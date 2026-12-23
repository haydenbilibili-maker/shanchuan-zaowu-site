/**
 * 事件注册表 — 新增埋点须在此登记 action / module / 说明
 * 看板与 PRD 以本文件为单一事实来源
 */
const { MODULE } = require('./constants')

/** @type {Record<string, { module: string, desc: string, targetType?: string }>} */
const EVENTS = {
  // —— 系统 / 页面 ——
  page_view: { module: MODULE.SYSTEM, desc: '页面曝光', targetType: 'page' },
  page_leave: { module: MODULE.SYSTEM, desc: '页面离开', targetType: 'page' },
  tab_switch: { module: MODULE.SYSTEM, desc: '底部 Tab 切换', targetType: 'tab' },
  app_launch: { module: MODULE.SYSTEM, desc: '小程序启动', targetType: 'app' },

  // —— 探索 ——
  explore_store_card_click: { module: MODULE.EXPLORE, desc: '探索页门店卡片点击', targetType: 'store' },
  // 首页「为你推荐」（2026-09-27）：targetId=依据 interest/personal/wall/cold；点击另经 product_view 上报带标签的浏览
  home_reco_expose: { module: MODULE.EXPLORE, desc: '首页为你推荐曝光（每页一次；properties.ids/page）', targetType: 'reco' },
  home_reco_click: { module: MODULE.EXPLORE, desc: '首页为你推荐点击（properties.pos/mode/chip）', targetType: 'product' },

  // —— 馆藏 / 百科 ——
  encyclopedia_content_click: { module: MODULE.ENCYCLOPEDIA, desc: '百科内容点击', targetType: 'wiki' },
  encyclopedia_product_click: { module: MODULE.ENCYCLOPEDIA, desc: '百科关联藏品点击', targetType: 'product' },
  wiki_to_product: { module: MODULE.ENCYCLOPEDIA, desc: '百科跳商详', targetType: 'product' },
  // 2026-09-17 注册门禁：百科详情页未登录态整页模糊 + 原地一键注册（step: show/success）
  wiki_register_gate: { module: MODULE.ENCYCLOPEDIA, desc: '百科注册门禁漏斗（step: show/success）', targetType: 'wiki' },

  // —— 电商 ——
  view: { module: MODULE.COMMERCE, desc: '藏品浏览（legacy）', targetType: 'product' },
  collect: { module: MODULE.COMMERCE, desc: '收藏（legacy）', targetType: 'product' },
  share: { module: MODULE.COMMERCE, desc: '分享（legacy）', targetType: 'product' },
  search: { module: MODULE.COMMERCE, desc: '搜索（legacy）', targetType: 'keyword' },
  calendar_day_view: { module: MODULE.EXPLORE, desc: '博物日签阅读', targetType: 'calendar' },
  calendar_action: { module: MODULE.EXPLORE, desc: '日签主动探索', targetType: 'calendar' },
  calendar_stamp_result: { module: MODULE.EXPLORE, desc: '日戳同步结果', targetType: 'calendar' },
  product_click: { module: MODULE.COMMERCE, desc: '探索商品点击', targetType: 'product' },
  identify_page_ready: { module: MODULE.IDENTIFY, desc: '鉴定页面可用', targetType: 'identification' },
  product_view: { module: MODULE.COMMERCE, desc: '商详浏览', targetType: 'product' },
  product_add_cart: { module: MODULE.COMMERCE, desc: '加入购物车', targetType: 'product' },
  cart_view: { module: MODULE.COMMERCE, desc: '购物车页浏览', targetType: 'cart' },
  checkout_extra_add: { module: MODULE.COMMERCE, desc: '结账台加购（顺手件/凑单）', targetType: 'product' },
  // 2026-11-30 审计 B：结算页曝光与支付结果（step: success/pending/cancel/unavailable/fail）；order_submit 自本日起由结算页真实上报
  checkout_view: { module: MODULE.COMMERCE, desc: '结算页浏览', targetType: 'checkout' },
  order_submit: { module: MODULE.COMMERCE, desc: '提交订单', targetType: 'order' },
  pay_result: { module: MODULE.COMMERCE, desc: '支付结果（step: success/pending/cancel/unavailable/fail）', targetType: 'order' },

  // —— 门店 ——
  store_tab_enter: { module: MODULE.STORE, desc: '进入这有店门店页', targetType: 'store_tab' },
  store_switch: { module: MODULE.STORE, desc: '切换门店', targetType: 'store' },
  store_lbs_switch: { module: MODULE.STORE, desc: 'LBS 建议切店', targetType: 'store' },
  store_zone_view: { module: MODULE.STORE, desc: '展陈卡片曝光', targetType: 'zone' },
  store_zone_detail: { module: MODULE.STORE, desc: '展陈详情浏览', targetType: 'zone' },
  store_zone_to_product: { module: MODULE.STORE, desc: '展陈跳商详', targetType: 'product' },
  store_zone_to_wiki: { module: MODULE.STORE, desc: '展陈跳百科', targetType: 'wiki' },
  store_navigate_map: { module: MODULE.STORE, desc: '门店导航', targetType: 'store' },
  store_call: { module: MODULE.STORE, desc: '门店拨号', targetType: 'store' },
  store_booking_click: { module: MODULE.STORE, desc: '门店页发起预约', targetType: 'store' },
  store_checkin: { module: MODULE.STORE, desc: '到店签到', targetType: 'store' },

  // —— 预约 ——
  booking_page_enter: { module: MODULE.BOOKING, desc: '进入预约页', targetType: 'booking' },
  booking_submit: { module: MODULE.BOOKING, desc: '提交预约', targetType: 'booking' },
  booking_store_switch: { module: MODULE.BOOKING, desc: '预约页切换门店', targetType: 'store' },

  // —— AI 鉴定 ——
  identify_entry_click: { module: MODULE.IDENTIFY, desc: '鉴定入口点击', targetType: 'identification' },
  identify_start: { module: MODULE.IDENTIFY, desc: '开始识别', targetType: 'identification' },
  identify_upload_fail: { module: MODULE.IDENTIFY, desc: '鉴定图片上传失败（记错误码，便于定位网络/权限）', targetType: 'identification' },
  identify_success: { module: MODULE.IDENTIFY, desc: '识别成功', targetType: 'identification' },
  identify_reused: { module: MODULE.IDENTIFY, desc: '同图复用既有记录（未重复调用模型）', targetType: 'identification' },
  identify_fail: { module: MODULE.IDENTIFY, desc: '识别失败', targetType: 'identification' },
  identify_result_view: { module: MODULE.IDENTIFY, desc: '结果页浏览', targetType: 'identification' },
  identify_save_atlas: { module: MODULE.IDENTIFY, desc: '保存图鉴', targetType: 'identification' },
  identify_save_atlas_gate: { module: MODULE.IDENTIFY, desc: '保存图鉴注册引导漏斗（step: show/go_register/dismiss/resume_success）', targetType: 'identification' },
  identify_result_gate: { module: MODULE.IDENTIFY, desc: '看结果注册引导漏斗（step: show/go_register/dismiss/resume_success）', targetType: 'identification' },
  identify_feedback_submit: { module: MODULE.IDENTIFY, desc: '提交纠错', targetType: 'identification' },
  identify_share_poster: { module: MODULE.IDENTIFY, desc: '分享海报', targetType: 'identification' },
  identify_share_link: { module: MODULE.IDENTIFY, desc: '转发/朋友圈分享（channel: wechat/timeline）', targetType: 'identification' },
  identify_retake_click: { module: MODULE.IDENTIFY, desc: '低置信重拍', targetType: 'identification' },
  identify_expert_cta: { module: MODULE.IDENTIFY, desc: '联系专员', targetType: 'identification' },
  identify_to_product: { module: MODULE.IDENTIFY, desc: '鉴定跳商详', targetType: 'product' },
  identify_to_wiki: { module: MODULE.IDENTIFY, desc: '鉴定跳百科', targetType: 'wiki' },
  identify_to_gallery: { module: MODULE.IDENTIFY, desc: '鉴定跳图鉴', targetType: 'category' },

  // —— 山海图鉴 / 采集 ——
  atlas_view: { module: MODULE.ATLAS, desc: '打开图鉴', targetType: 'atlas' },
  atlas_card_open: { module: MODULE.ATLAS, desc: '打开图鉴卡片', targetType: 'species' },
  atlas_collect: { module: MODULE.ATLAS, desc: '采集解锁', targetType: 'species' },
  atlas_scan: { module: MODULE.ATLAS, desc: '扫描馆内印记', targetType: 'spot' },
  atlas_log_view: { module: MODULE.ATLAS, desc: '查看采集日志', targetType: 'journal' },
  atlas_to_product: { module: MODULE.ATLAS, desc: '图鉴跳商详', targetType: 'product' },
  atlas_to_gallery: { module: MODULE.ATLAS, desc: '图鉴跳馆藏', targetType: 'category' },

  // —— 定制 / 伴宠 ——
  custom_enter: { module: MODULE.CUSTOM, desc: '进入标制定制', targetType: 'source' },
  custom_hub_enter: { module: MODULE.CUSTOM, desc: '定制中心', targetType: 'from' },
  custom_hub_select: { module: MODULE.CUSTOM, desc: '选择定制类型', targetType: 'type' },
  custom_step_view: { module: MODULE.CUSTOM, desc: '定制步骤', targetType: 'step' },
  custom_ar_preview: { module: MODULE.CUSTOM, desc: 'AR 预览', targetType: 'mode' },
  custom_book_store: { module: MODULE.CUSTOM, desc: '定制预约到店', targetType: 'draft' },
  custom_order_submit: { module: MODULE.CUSTOM, desc: '定制下单', targetType: 'product' },
  custom_inquiry_enter: { module: MODULE.CUSTOM, desc: '企业询价进入', targetType: 'type' },
  custom_inquiry_submit: { module: MODULE.CUSTOM, desc: '企业询价提交', targetType: 'type' },
  framer_recruit_enter: { module: MODULE.CUSTOM, desc: '标本师招募进入', targetType: 'from' },
  framer_recruit_cta: { module: MODULE.CUSTOM, desc: '标本师招募 CTA', targetType: 'channel' },
  framer_recruit_submit: { module: MODULE.CUSTOM, desc: '标本师合作申请提交', targetType: 'channel' },
  custom_orders_enter: { module: MODULE.CUSTOM, desc: '定制订单列表', targetType: 'from' },
  pet_memorial_enter: { module: MODULE.CUSTOM, desc: '伴宠进入', targetType: 'from' },
  pet_memorial_step_view: { module: MODULE.CUSTOM, desc: '伴宠步骤', targetType: 'step' },
  pet_memorial_submit: { module: MODULE.CUSTOM, desc: '伴宠提交', targetType: 'order' },
  pet_memorial_list_enter: { module: MODULE.CUSTOM, desc: '伴宠列表', targetType: 'from' },
  pet_memorial_quote_confirm: { module: MODULE.CUSTOM, desc: '伴宠报价确认', targetType: 'order' },
  pet_intake_book: { module: MODULE.CUSTOM, desc: '伴宠预约交接', targetType: 'order' },

  // —— 养护 ——
  care_hub_enter: { module: MODULE.CARE, desc: '养护中心', targetType: 'from' },
  care_guide_view: { module: MODULE.CARE, desc: '养护指南', targetType: 'category' },
  care_escalation_support: { module: MODULE.CARE, desc: '养护升级专员', targetType: 'category' },
  care_tip_message_open: { module: MODULE.CARE, desc: '养护提醒消息打开', targetType: 'order' },

  // —— 消息 ——
  message_filter: { module: MODULE.MESSAGE, desc: '消息分类筛选', targetType: 'category' },
  message_read: { module: MODULE.MESSAGE, desc: '消息已读', targetType: 'message' },
  message_action: { module: MODULE.MESSAGE, desc: '消息行动按钮', targetType: 'message' },
  message_mark_all_read: { module: MODULE.MESSAGE, desc: '全部已读', targetType: 'category' },
  message_delete: { module: MODULE.MESSAGE, desc: '删除消息', targetType: 'message' },

  // —— 专员 ——
  support_topic_select: { module: MODULE.SUPPORT, desc: '选择咨询主题', targetType: 'topic' },
  support_order_pick: { module: MODULE.SUPPORT, desc: '选择咨询的订单', targetType: 'topic' },
  support_call: { module: MODULE.SUPPORT, desc: '专员拨号', targetType: 'phone' },
  support_wechat_contact: { module: MODULE.SUPPORT, desc: '微信联系专员', targetType: 'topic' },
  support_ticket_submit: { module: MODULE.SUPPORT, desc: '提交工单', targetType: 'topic' },

  // —— 礼赠 ——
  // 这 15 个事件此前已在页面调用但从未登记，且 constants.js 缺 gift_ 前缀映射，
  // 导致全部被 inferModule 兜底成 system（污染模块分布）。2026-09-16 补登记。
  gift_entry_click: { module: MODULE.GIFT, desc: '礼赠入口点击', targetType: 'product' },
  gift_hub_enter: { module: MODULE.GIFT, desc: '进入礼赠场景页', targetType: 'hub' },
  gift_scene_select: { module: MODULE.GIFT, desc: '选择礼赠场景', targetType: 'scene' },
  gift_scene_product_tap: { module: MODULE.GIFT, desc: '礼赠场景商品点击', targetType: 'product' },
  gift_compose_enter: { module: MODULE.GIFT, desc: '进入礼笺撰写', targetType: 'gift' },
  gift_note_preset: { module: MODULE.GIFT, desc: '礼笺使用预设文案', targetType: 'note' },
  gift_voice_record: { module: MODULE.GIFT, desc: '录制礼赠语音', targetType: 'voice' },
  gift_pay_click: { module: MODULE.GIFT, desc: '礼赠下单支付点击', targetType: 'order' },
  gift_compose_step: { module: MODULE.GIFT, desc: '礼赠编排切换步骤', targetType: 'product' },
  // 2026-11-25（加法）：送予谁可收起 / 展开
  gift_relation_toggle: { module: MODULE.GIFT, desc: '礼赠「这份礼送给谁」展开或收起（open）', targetType: 'product' },
  // 凭礼笺领取（2026-10-11，加法）：受礼人漏斗 + 领取后注册引导
  gift_receive_open: { module: MODULE.GIFT, desc: '受礼人打开礼笺', targetType: 'order' },
  gift_receive_verify: { module: MODULE.GIFT, desc: '受礼人手机号核验（ok）', targetType: 'order' },
  gift_receive_passcode: { module: MODULE.GIFT, desc: '受礼人口令核验（ok）', targetType: 'order' },
  gift_receive_accept: { module: MODULE.GIFT, desc: '受礼人点收下（mode/ok）', targetType: 'order' },
  gift_reg_guide_expose: { module: MODULE.GIFT, desc: '领礼后注册引导曝光', targetType: 'order' },
  gift_reg_guide_click: { module: MODULE.GIFT, desc: '领礼后注册引导点授权', targetType: 'order' },
  gift_reg_guide_done: { module: MODULE.GIFT, desc: '领礼后注册引导完成', targetType: 'order' },
  gift_mine_enter: { module: MODULE.GIFT, desc: '进入我的礼赠', targetType: 'gift' },
  gift_mine_hub: { module: MODULE.GIFT, desc: '我的礼赠分栏切换', targetType: 'tab' },
  gift_mine_todo_focus: { module: MODULE.GIFT, desc: '我的礼赠待办焦点切换', targetType: 'segment' },
  gift_mine_select: { module: MODULE.GIFT, desc: '我的礼赠筛选', targetType: 'segment' },
  gift_mine_open: { module: MODULE.GIFT, desc: '我的礼赠打开详情', targetType: 'gift' },
  gift_mine_action: { module: MODULE.GIFT, desc: '我的礼赠主操作', targetType: 'gift' },
  gift_mine_contact_flow: { module: MODULE.GIFT, desc: '我的礼赠联系受礼人', targetType: 'gift' },

  // —— 山海社区 ——
  community_entry_click: { module: MODULE.COMMUNITY, desc: '社区入口点击', targetType: 'community' },
  community_view: { module: MODULE.COMMUNITY, desc: '社区页浏览', targetType: 'community' },
  community_tab_switch: { module: MODULE.COMMUNITY, desc: '社区分栏切换', targetType: 'tab' },
  community_publish_entry_click: { module: MODULE.COMMUNITY, desc: '社区发布入口点击', targetType: 'community' },
  community_publish_enter: { module: MODULE.COMMUNITY, desc: '进入发布页', targetType: 'community' },
  community_publish_type_pick: { module: MODULE.COMMUNITY, desc: '选择发布类型', targetType: 'type' },
  community_publish_success: { module: MODULE.COMMUNITY, desc: '发布成功', targetType: 'community' },
  // —— 需求 28：马上有祈福弹幕（UGC 互动，治理在超管工作台-内容模块）——
  wish_wall_enter: { module: MODULE.COMMUNITY, desc: '祈福墙进入', targetType: 'from' },
  wish_wall_post: { module: MODULE.COMMUNITY, desc: '祈福弹幕发布', targetType: 'ok' },
  // 仪式与彩蛋：彩蛋 id / 日期键写在 targetId 上，用来判断"哪类彩蛋真的会被偶遇"
  wish_wall_egg: { module: MODULE.COMMUNITY, desc: '祈福墙彩蛋触发', targetType: 'egg' },
  wish_wall_lamp: { module: MODULE.COMMUNITY, desc: '祈福墙点灯仪式', targetType: 'day' },
  wish_wall_sound: { module: MODULE.COMMUNITY, desc: '祈福墙仪式音效开关', targetType: 'on' },
  wish_wall_play: { module: MODULE.COMMUNITY, desc: '祈福墙玩法（targetType=玩法 id：qian/cookie/zodiac/mbti）', targetType: 'play' },
  wish_wall_reco: { module: MODULE.COMMUNITY, desc: '祈福墙祈运弱推（targetType=祈运标签 key）', targetType: 'reco' },
  wish_wall_echo: { module: MODULE.COMMUNITY, desc: '心愿签「我也想要」（targetId=心愿签 _id）', targetType: 'ok' },
  // 注册转化漏斗（2026-09-18 产品口径：祈福墙是注册转化路径，对齐 AI 识别）：
  // step = show（落愿时弹注册）/ dismiss（先不挂）/ resume_success（注册完成并自动续发）/ fail_*
  wish_wall_register_gate: { module: MODULE.COMMUNITY, desc: '祈福墙注册引导漏斗（step: show/go_register/dismiss/fail_*/resume_success；注册成功后另有 to_coupons/to_shop 两个「下一步」点击，属转化**之后**的行为、不计入漏斗）', targetType: 'wish_wall' },
  // 连续记录云保存钩子（2026-09-20）：只在用户真有可丢进展（连灯 ≥2 天 / 木鱼 ≥21 下）时曝光。
  // step = show（有进展且未注册时弹注册）/ go_register（点了授权按钮）/ dismiss（先存着）/
  //        resume_success（注册完成**且记录已同步上云**）/ fail_*（授权失败、同步失败、开关关闭）
  wish_ritual_gate: { module: MODULE.COMMUNITY, desc: '祈福墙连续记录云存注册漏斗（step: show/go_register/dismiss/fail_*/resume_success）', targetType: 'wish_wall' },
  // 创新钩子 H2「功德证」（2026-09-20）：木鱼敲到里程点时出现的「领证」次级入口。
  // step = show（入口在里程点曝光）/ go_register（未注册用户点了弹窗里的授权按钮）/
  //        dismiss（先不领）/ resume_success（**证书已发且功德已同步上云**）/ fail_*（授权失败、同步失败、开关关闭）
  muyu_cert_gate: { module: MODULE.COMMUNITY, desc: '祈福墙功德证领取漏斗（step: show/go_register/dismiss/fail_*/resume_success）', targetType: 'wish_wall' },

  // —— 印刷物料码（二维码）转化（2026-09-20 产品负责人指派）——
  // 一次扫码记一条（step=open）；页面解析不到且无法重映射时再补一条（step=fallback_home = 码已失效）。
  // 注意：**漏斗归因不靠本事件**，而是会话内所有事件都带 `entrySource=qr:<key>`
  // （app.js#maybeTrackQrMaterial → session.setEntrySource → index.js#buildPayload）；
  // 本事件只负责算漏斗第一环「扫码进入」。物料登记表是 analytics/qrMaterial.js 的 QR_MATERIALS
  // （ERP 镜像 admin/src/utils/analyticsSchema.js），两端漂移由 check:analytics-schema 拦。
  qr_material_enter: { module: MODULE.SYSTEM, desc: '物料码扫码进入（targetId=物料 key；step: open/fallback_home）', targetType: 'qr_material' },

  // —— 用户 / 会员 ——
  member_card_flip: { module: MODULE.USER, desc: '会员卡翻面', targetType: 'member_card' },
  // 藏家成长线（2026-11-30 审计 J）：step = full/compact（曝光）或站点 key（点击去往）；source = 所在页
  user_journey_view: { module: MODULE.USER, desc: '藏家成长线曝光（step: full/compact；source: 所在页）', targetType: 'journey' },
  user_journey_go: { module: MODULE.USER, desc: '藏家成长线去下一站（step: 站点 key / passport；source: 所在页）', targetType: 'journey' },
  user_journey_milestone: { module: MODULE.USER, desc: '藏家护照新盖一枚（step: 新走完的站点 key；source: 所在页）', targetType: 'journey' },
  member_code_show: { module: MODULE.USER, desc: '展示会员码', targetType: 'member_card' },
  level_up: { module: MODULE.USER, desc: '会员等级提升', targetType: 'level' },
  birthday_gift_claimed: { module: MODULE.USER, desc: '领取生日礼', targetType: 'gift' },
  onboarding_start: { module: MODULE.USER, desc: '新手引导开始', targetType: 'onboarding' },
  onboarding_complete: { module: MODULE.USER, desc: '新手引导完成', targetType: 'onboarding' },
  phone_bind_success: { module: MODULE.USER, desc: '手机号绑定成功', targetType: 'user' },
  // 2026-10-11 统一注册漏斗：注册页 / 注册弹层 / 礼赠引导卡同一事件（targetId = 入口 from；step: show/auth/success/dismiss；surface: page/dialog/gift_card；success 附 isNewUser）。各入口旧事件照旧
  register_panel: { module: MODULE.USER, desc: '统一注册漏斗（step: show/auth/success/dismiss；surface: page/dialog/gift_card）', targetType: 'register' },
  feedback_submit: { module: MODULE.USER, desc: '提交反馈', targetType: 'feedback' },
  invoice_request_submit: { module: MODULE.USER, desc: '提交开票申请', targetType: 'invoice' },

  // —— 商品 / 门店（此前未登记的补充事件）——
  product_favorite: { module: MODULE.COMMERCE, desc: '收藏藏品', targetType: 'product' },
  product_wishlist: { module: MODULE.COMMERCE, desc: '想要（候补）', targetType: 'product' },
  product_deposit_paid: { module: MODULE.COMMERCE, desc: '定金支付成功', targetType: 'product' },
  product_experience_store_click: { module: MODULE.STORE, desc: '藏品体验门店点击', targetType: 'store' },
  store_walking_guide_view: { module: MODULE.STORE, desc: '门店步行引导浏览', targetType: 'store' },
  care_my_specimen_tap: { module: MODULE.CARE, desc: '我的标本养护点击', targetType: 'specimen' },
  framer_recruit_entry: { module: MODULE.EXPLORE, desc: '标本师招募入口', targetType: 'recruit' },
  message_queue: { module: MODULE.MESSAGE, desc: '消息队列切换', targetType: 'queue' },

  // —— 用户 ——
  user_center_view: { module: MODULE.USER, desc: '我的页浏览', targetType: 'user' }
}

function getEventMeta(action) {
  return EVENTS[action] || null
}

function resolveModule(action, extraModule) {
  if (extraModule) return extraModule
  const meta = getEventMeta(action)
  if (meta) return meta.module
  const { inferModule } = require('./constants')
  return inferModule(action)
}

module.exports = { EVENTS, getEventMeta, resolveModule }
