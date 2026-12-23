// subpackages/extra/user/support/index.js
const app = getApp();
const {
  buildSessionFrom,
  buildSendMessage,
  buildContextSummary,
  buildContextCard,
  buildLeaveMessageDraft,
  pickProductFromOrder
} = require('../../utils/supportHelper');
const { trackBehavior } = require('../../../../utils/trackBehavior');
const { getPageNavInsets } = require('../../utils/pageNav');
const { getFirstImage, batchTempFileURLs } = require('../../../../utils/util');
const { MAX_TICKET_IMAGES, ticketImageState, ticketImageMethods } = require('../../utils/ticketImages');
const { serviceStatus } = require('./serviceHours');
const orderPick = require('./orderPick');


const FALLBACK_CONFIG = {
  phone: '19917242871',
    hours: '上午10点至下午5点',
    responseHint: '专员通常在服务时间内 30 分钟内回复',
  address: '吉林省长春市朝阳区红旗街959号这有山商场山坡X-06-1',
  latitude: 43.86661,
  longitude: 125.29306,
  // 微信助手个人名片码；与 assets/qrcode/wechat-assistant-qr.png 保持同步
  communityQr: '/assets/qrcode/wechat-assistant-qr.png',
  topics: [
    { id: 'order', label: '订单咨询', desc: '支付、物流、售后', icon: '/assets/icons/list.png' },
    { id: 'booking', label: '预约改期', desc: '到店预约与变更', icon: '/assets/icons/calendar_gold.png' },
    { id: 'custom', label: '标本定制', desc: '标本工坊与伴宠记忆', icon: '/assets/icons/gift.png' },
    { id: 'specimen_care', label: '标本养护', desc: '安放、清洁与异常咨询', icon: '/assets/icons/care.png' },
    { id: 'pet_memorial', label: '伴宠记忆', desc: '宠物藏品制作意向', icon: '/assets/icons/knowledge.png' },
    { id: 'refund', label: '售后退款', desc: '退款进度与凭证', icon: '/assets/icons/discount.png' },
    { id: 'assets', label: '钱包与券', desc: '储值、代金券与积分', icon: '/assets/icons/wallet_gold.png' },
    { id: 'business', label: '商务合作', desc: '品牌、渠道与异业合作', icon: '/assets/icons/store.png' },
    { id: 'feedback', label: '反馈与建议', desc: '功能体验与内容建议', icon: '/assets/icons/message.png' },
    { id: 'invoice', label: '发票开具', desc: '电子发票与抬头', icon: '/assets/icons/coupon.png' },
    { id: 'other', label: '其他问题', desc: '品牌与合作等', icon: '/assets/icons/message.png' },
    { id: 'framer_recruit', label: '标本师招募', desc: '合作意向与分成咨询', icon: '/subpackages/feature/assets/icons/edit.png' }
  ],
  faqs: [
    {
      q: '如何开具发票？',
      a: '下单支付后如需电子发票，请进入「联系专员」选择「发票开具」，在开票申请页选择对应订单并填写抬头信息。专员处理后将电子发票发送至邮箱/微信。'
    },
    {
      q: '退款规则是怎样的？',
      a: '定制藏品不接受退款。孤品与镇店之宝因藏品特性与珍藏价值，物流运送难免产生不可逆损耗；如需退款，扣除货款 30% 作为运输损耗。伴宠订单一经发出，不接受非物流原因退款，并以顺丰保价寄出。现货藏品发货前可申请退款。'
    }
  ]
};

function safeDecode(value) {
  if (!value) return '';
  const raw = String(value);
  try {
    return decodeURIComponent(raw);
  } catch (e) {
    return raw;
  }
}

/** 云函数优先；失败时直读 support_configs；再失败用本地默认（不抛错） */
async function fetchSupportConfig() {
  if (wx.cloud && typeof wx.cloud.callFunction === 'function') {
    try {
      const res = await wx.cloud.callFunction({ name: 'getSupportConfig' });
      const result = (res && res.result) || {};
      if (result.config && typeof result.config === 'object') {
        return result.config;
      }
    } catch (e) {
      console.warn('getSupportConfig callFunction failed:', e);
    }
  }

  if (wx.cloud && typeof wx.cloud.database === 'function') {
    try {
      const db = wx.cloud.database();
      const res = await db.collection('support_configs').where({ status: 'active' }).limit(20).get();
      const rows = (res.data || []).slice().sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));
      if (rows[0] && rows[0].config && typeof rows[0].config === 'object') {
        return { ...FALLBACK_CONFIG, ...rows[0].config };
      }
    } catch (e) {
      console.warn('support_configs db fallback failed:', e);
    }
  }

  return { ...FALLBACK_CONFIG };
}

Page({
  data: {
    statusBarHeight: 0,
    navPaddingRight: 96,
    headerHeight: 88,
    loading: true,
    config: {},
    topics: [],
    /** 「钱包与券」子类型（储值 / 代金券 / 积分） */
    assetKinds: [
      { id: 'wallet', label: '钱包储值', desc: '充值、余额与储值卡' },
      { id: 'voucher', label: '代金券', desc: '券的使用、核销与过期' },
      { id: 'points', label: '积分', desc: '积分获取、兑换与清零' }
    ],
    assetPickerOpen: false,
    activeAssetKind: '',
    assetKindLabel: '',
    /** 直接办理入口（发票 / 标本师招募），不混进咨询类型 */
    directActions: [],
    faqs: [],
    expandedFaq: -1,

    activeTopic: 'other',
    activeTopicLabel: '其他问题',
    /** 现在在不在服务时间：{ open, label }；服务时间认不出时为 null（不显示，不猜） */
    serviceNow: null,
    /** 订单类咨询：让顾客挑具体订单（2026-11-26 产品负责人：类型要真的传到专员那里） */
    orderPickerOpen: false,
    orderPickerLoading: false,
    orderOptions: [],
    /** 选单面板：搜索词与过滤后的行（按商品名 / 规格 / 单号） */
    orderQuery: '',
    orderShown: [],
    pickedOrderNo: '',
    /** 已选订单的人话：首件商品名（多件带「等 N 件」）+ 单号尾号 —— 不再只摆一长串单号 */
    pickedOrderLabel: '',
    contextSummary: '',

    sessionFrom: '',
    sendMessageTitle: '联系专员 · 山海造物',
    sendMessagePath: '/subpackages/extra/user/support/index',
    sendMessageImg: '',
    showMessageCard: true,
    hasConsultContext: false,
    contextCard: {
      visible: false,
      kind: '',
      kindLabel: '',
      title: '',
      subtitle: '',
      tip: '',
      image: '',
      tapPath: '',
      actionLabel: '查看'
    },

    orderId: '',
    orderNo: '',
    productId: '',
    productName: '',
    productImage: '',
    productImageUrl: '',
    productCount: 0,
    storeId: '',
    storeName: '',
    memberNo: '',

    messageText: '',
    ticketImages: [],
    ticketImgBusy: false,
    ticketImgFailed: 0,
    maxTicketImages: MAX_TICKET_IMAGES,
    contactPhone: '',
    submitting: false,
    showCommunity: false,
    lastCareTicket: '',
    _draftApplied: false
  },

  onLoad(options) {
    const topic = options.topic || 'other';
    const orderId = options.orderId || '';
    const orderNo = options.orderNo || '';

    // topic=invoice：跳转独立开票页（保留 URL 预填）
    if (topic === 'invoice') {
      const qs = [];
      if (orderId) qs.push(`orderId=${encodeURIComponent(orderId)}`);
      if (orderNo) qs.push(`orderNo=${encodeURIComponent(orderNo)}`);
      const url =
        '/subpackages/extra/user/invoice-request/index' +
        (qs.length ? `?${qs.join('&')}` : '');
      wx.redirectTo({
        url,
        fail: () =>
          wx.navigateTo({
            url,
            fail: () => wx.showToast({ title: '无法打开开票页', icon: 'none' })
          })
      });
      return;
    }

    // topic=framer_recruit：跳转标本师招募页
    if (topic === 'framer_recruit') {
      const url = '/subpackages/business/framer-recruit/index?from=support';
      wx.redirectTo({
        url,
        fail: () =>
          wx.navigateTo({
            url,
            fail: () => wx.showToast({ title: '无法打开招募页', icon: 'none' })
          })
      });
      return;
    }

    const productName = safeDecode(options.productName);
    const storeName = safeDecode(options.storeName);
    const productImage = safeDecode(options.productImage || options.image || '');
    const base = {
      activeTopic: topic,
      repair: topic === 'specimen_care' && options.intent === 'repair' && !!orderId,
      orderId,
      orderNo,
      productId: options.productId || options.id || '',
      productName,
      productImage,
      productCount: Number(options.productCount) || 0,
      storeId: options.storeId || '',
      storeName
    };

    try {
      const nav = getPageNavInsets({ headerExtraRpx: 24, nativeNav: true });
      const headerHeight = nav.statusBarHeight + 72;
      this.setData({
        statusBarHeight: nav.statusBarHeight,
        navPaddingRight: nav.navPaddingRight,
        headerHeight,
        ...base
      });
    } catch (e) {
      this.setData({
        statusBarHeight: 0,
        navPaddingRight: 96,
        headerHeight: 72,
        ...base
      });
    }

    this.refreshContactContext();
    this.loadConfig();
    this.enrichConsultContext();
  },

  async loadConfig() {
    this.setData({ loading: true });
    try {
      const config = await fetchSupportConfig();
      const memberNo = (app.globalData && app.globalData.memberNo) || this.data.memberNo;
      let topics = Array.isArray(config.topics) && config.topics.length
        ? config.topics.slice()
        : FALLBACK_CONFIG.topics.slice();
      const ensureTopic = (id) => {
        if (topics.some((t) => t && t.id === id)) return;
        const extra = FALLBACK_CONFIG.topics.find((t) => t.id === id);
        if (extra) topics.push(extra);
      };
      ensureTopic('invoice');
      ensureTopic('framer_recruit');
      ensureTopic('assets');
      ensureTopic('business');
      // 注意：ensureTopic(active) 之后仍会被上面两个过滤，隐藏类型不会因历史选中又冒出来
      const active = this.data.activeTopic;
      if (active) ensureTopic(active);
      // 2026-11-26 产品负责人：发票开具、标本师招募是「直接办理」的入口，不是咨询类型 → 从类型里拆出去
      // 2026-11-26 产品负责人：鉴定疑问（AI 鉴定相关）与藏品鉴赏不再作为咨询类型
      // 2026-11-26：钱包储值 / 代金券 / 积分 合成一个「钱包与券」入口，点开再选具体是哪类
      const HIDDEN_TOPIC_IDS = ['identify', 'product', 'wallet', 'voucher', 'points'];
      const DIRECT_ACTION_IDS = ['invoice', 'framer_recruit'];
      const directActions = topics.filter((t) => t && DIRECT_ACTION_IDS.includes(t.id));
      const consultTopics = topics
        .filter((t) => t && !DIRECT_ACTION_IDS.includes(t.id) && !HIDDEN_TOPIC_IDS.includes(t.id))
        // 2026-11-26 产品负责人：反馈与建议 / 其他问题固定在最后两个，其余按业务顺序
        .sort((a, b) => {
          const order = ['order', 'booking', 'custom', 'specimen_care', 'pet_memorial', 'refund', 'assets', 'business'];
          const ia = order.indexOf(a.id);
          const ib = order.indexOf(b.id);
          const tail = (id) => (id === 'feedback' ? 90 : id === 'other' ? 91 : 50);
          const ra = ia >= 0 ? ia : tail(a.id);
          const rb = ib >= 0 ? ib : tail(b.id);
          return ra - rb;
        });

      // 本地文案覆盖：标本师招募入口统一跳转招募页
      topics = topics.map((t) => {
        if (t && t.id === 'framer_recruit') {
          const local = FALLBACK_CONFIG.topics.find((x) => x.id === 'framer_recruit');
          return local ? { ...t, label: local.label, desc: local.desc, icon: local.icon } : t;
        }
        return t;
      });

      // 2026-11-27：AI 相关问题不下发（历史云端配置里可能还留着）
      const AI_FAQ_RE = /AI\s*鉴定|人工智能|AI\s*生成/
      const remoteFaqs = (Array.isArray(config.faqs) ? config.faqs : [])
        .filter((f) => !AI_FAQ_RE.test(`${(f && f.q) || ''} ${(f && f.a) || ''}`));
      const faqs = remoteFaqs.length
        ? (() => {
            const fallbackInvoice = FALLBACK_CONFIG.faqs.find((f) => /发票/.test(f.q));
            let hasInvoiceFaq = false;
            const list = remoteFaqs.map((f) => {
              if (/发票/.test((f && f.q) || '')) {
                hasInvoiceFaq = true;
                return fallbackInvoice || f;
              }
              return f;
            });
            if (!hasInvoiceFaq && fallbackInvoice) list.unshift(fallbackInvoice);
            return list;
          })()
        : FALLBACK_CONFIG.faqs;

      this.setData({
        config: {
          ...FALLBACK_CONFIG,
          ...config,
          // 群二维码有时效，以本地 assets 为准，避免云配置旧图覆盖
          communityQr: FALLBACK_CONFIG.communityQr,
          // 服务时间以云端 support_configs.hours 为准（超管可在后台修改）
          hours: config.hours || FALLBACK_CONFIG.hours
        },
        topics: consultTopics,
        directActions,
        faqs,
        memberNo,
        loading: false,
        serviceNow: serviceStatus(config.hours || FALLBACK_CONFIG.hours)
      });

      if (this.data.storeId && !this.data.storeName) {
        try {
          const { fetchStoreCatalog, findCatalogStore } = require('../../../../utils/storeCatalog');
          const { displayStoreName } = require('../../../../utils/storeName');
          const stores = await fetchStoreCatalog();
          const store = findCatalogStore(this.data.storeId, stores);
          if (store) this.setData({ storeName: displayStoreName(store) });
        } catch (e) {}
      }

      this.buildMapMarker();
      this.refreshContactContext();
    } catch (e) {
      console.warn('loadConfig fallback to local defaults:', e);
      this.setData({
        loading: false,
        config: FALLBACK_CONFIG,
        topics: FALLBACK_CONFIG.topics.filter((t) => !['invoice', 'framer_recruit', 'identify', 'product'].includes(t.id)),
        directActions: FALLBACK_CONFIG.topics.filter((t) => ['invoice', 'framer_recruit'].includes(t.id)),
        faqs: FALLBACK_CONFIG.faqs.filter((f) => !/AI\s*鉴定|人工智能|AI\s*生成/.test(`${(f && f.q) || ''} ${(f && f.a) || ''}`)),
        serviceNow: serviceStatus(FALLBACK_CONFIG.hours)
      });
      this.buildMapMarker();
      this.refreshContactContext();
      // 本地默认配置已覆盖主路径，不弹错误 toast，避免商详进客服误报
    }
  },

  refreshContactContext() {
    const ctx = {
      topic: this.data.activeTopic,
      orderId: this.data.orderId,
      orderNo: this.data.orderNo,
      productId: this.data.productId,
      productName: this.data.productName,
      productImage: this.data.productImage,
      productImageUrl: this.data.productImageUrl,
      productCount: this.data.productCount,
      memberNo: this.data.memberNo,
      storeId: this.data.storeId,
      storeName: this.data.storeName
    };

    const sendMsg = buildSendMessage(ctx);
    const contextCard = buildContextCard(ctx);
    const hasConsultContext = !!(ctx.orderId || ctx.orderNo || ctx.productId || ctx.productName);
    const draft = (this.data.repair && ctx.topic === 'specimen_care' ? '【修复咨询】' : '') + buildLeaveMessageDraft(ctx);
    const patch = {
      contextSummary: buildContextSummary(ctx),
      sessionFrom: buildSessionFrom(ctx),
      sendMessageTitle: sendMsg.title,
      sendMessagePath: sendMsg.path,
      sendMessageImg: sendMsg.img || '',
      showMessageCard: true,
      hasConsultContext,
      contextCard
    };

    if (draft && !this.data._draftApplied && !(this.data.messageText || '').trim()) {
      patch.messageText = draft;
      patch._draftApplied = true;
      patch._draftPrefix = draft.trim();
    }

    this.setData(patch);
  },

  async resolveImageUrl(src) {
    if (!src) return '';
    const raw = String(src).trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith('cloud://') && wx.cloud) {
      try {
        const map = await batchTempFileURLs([raw]);
        if (map[raw]) return map[raw];
        const res = await wx.cloud.getTempFileURL({ fileList: [raw] });
        const row = res && res.fileList && res.fileList[0];
        return (row && row.tempFileURL) || '';
      } catch (e) {
        console.warn('support resolveImageUrl failed:', e);
        return '';
      }
    }
    return raw;
  },

  async enrichConsultContext() {
    const needOrder = !!this.data.orderId;
    const needProductLookup = !!(this.data.productId || needOrder);

    if (!needOrder && !this.data.productId && this.data.productImage && !this.data.productImageUrl) {
      const url = await this.resolveImageUrl(this.data.productImage);
      if (url) {
        this.setData({ productImageUrl: url });
        this.refreshContactContext();
      }
      return;
    }

    if (!needProductLookup && !this.data.productImage) {
      this.refreshContactContext();
      return;
    }

    if (!wx.cloud || typeof wx.cloud.database !== 'function') {
      if (this.data.productImage) {
        const url = await this.resolveImageUrl(this.data.productImage);
        if (url) {
          this.setData({ productImageUrl: url });
          this.refreshContactContext();
        }
      }
      return;
    }

    const db = wx.cloud.database();
    const patch = {};

    if (needOrder) {
      try {
        const res = await db.collection('orders').doc(this.data.orderId).get();
        const order = res && res.data;
        if (order) {
          if (!this.data.orderNo && order.orderNo) patch.orderNo = order.orderNo;
          const picked = pickProductFromOrder(order);
          if (!this.data.productId && picked.productId) patch.productId = picked.productId;
          if (!this.data.productName && picked.productName) patch.productName = picked.productName;
          if (!this.data.productImage && picked.productImage) patch.productImage = picked.productImage;
          if (!this.data.productCount && picked.productCount) patch.productCount = picked.productCount;
        }
      } catch (e) {
        console.warn('support enrich order failed:', e);
      }
    }

    const productId = patch.productId || this.data.productId;
    const hasName = !!(patch.productName || this.data.productName);
    const hasImage = !!(patch.productImage || this.data.productImage);
    if (productId && (!hasName || !hasImage)) {
      try {
        const res = await db.collection('products').doc(productId).get();
        const product = res && res.data;
        if (product) {
          if (!hasName && (product.title || product.name)) {
            patch.productName = product.title || product.name;
          }
          const img =
            getFirstImage(product.images) || product.cover || product.image || '';
          if (!hasImage && img) patch.productImage = img;
        }
      } catch (e) {
        console.warn('support enrich product failed:', e);
      }
    }

    const imageSrc = patch.productImage || this.data.productImage;
    if (imageSrc) {
      const url = await this.resolveImageUrl(imageSrc);
      if (url) patch.productImageUrl = url;
    }

    if (Object.keys(patch).length) {
      this.setData(patch);
      this.refreshContactContext();
    } else {
      this.refreshContactContext();
    }
  },

  openContextTarget() {
    const path = this.data.contextCard && this.data.contextCard.tapPath;
    if (!path) return;
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (e) { /* ignore */ }
    wx.navigateTo({
      url: path,
      fail: () => wx.showToast({ title: '暂时无法打开', icon: 'none' })
    });
  },

  /** 回到本页时重算「服务中 / 非服务时间」（页面可能挂着跨过了下班点） */
  onShow() {
    const hours = this.data.config && this.data.config.hours;
    if (hours) this.setData({ serviceNow: serviceStatus(hours) });
  },

  /** 首屏「换类型 ›」/「先留言 ›」：滚到对应分区（先清空再设，同一锚点可重复跳） */
  scrollToSection(e) {
    const id = String((e && e.currentTarget && e.currentTarget.dataset.to) || '');
    if (!id) return;
    // 2026-11-26 页面改为整页滚动（页头与订单认领同构），跳转走 pageScrollTo
    wx.pageScrollTo({ selector: `#${id}`, offsetTop: -12, duration: 280 });
  },

  selectTopic(e) {
    const topic = e.currentTarget.dataset.id;
    if (topic === 'invoice') {
      this.goInvoiceRequest();
      return;
    }
    if (topic === 'framer_recruit') {
      this.goFramerRecruit();
      return;
    }
    if (topic === this.data.activeTopic) return;
    // 钱包与券：先选具体子类（储值 / 代金券 / 积分），会话标签里带具体那一类
    if (topic === 'assets') {
      this.setData({ activeTopic: 'assets', activeTopicLabel: '钱包与券', assetPickerOpen: true });
      return;
    }
    const label = ((this.data.topics || []).filter((t) => t.id === topic)[0] || {}).label || '其他问题';
    if (topic !== 'assets') this.setData({ activeAssetKind: '', assetKindLabel: '' });
    this.setData({ activeTopic: topic, activeTopicLabel: label });
    // 订单 / 退款 / 发票：让顾客直接挑是哪一单，专员在会话里才看得到具体订单
    if (['order', 'refund', 'invoice'].includes(topic) && !this.data.orderId && !this.data.pickedOrderNo) {
      this.openOrderPicker();
    }
    this.refreshContactContext();
    trackBehavior('support_topic_select', 'topic', topic);
  },

  /** 打开「选择咨询的具体订单」面板（最近 20 单；由云函数只读返回，客户端不直读 orders） */
  async openOrderPicker() {
    this.setData({ orderPickerOpen: true, orderPickerLoading: true, orderOptions: [], orderShown: [], orderQuery: '' });
    try {
      const res = await wx.cloud.callFunction({ name: 'getUserSession', data: { action: 'recentOrders' } });
      const out = (res && res.result) || {};
      const orders = out.orders || [];
      // 商品图换临时链接（失败就不出图，行仍可选）
      let urlMap = {};
      try { urlMap = await batchTempFileURLs(orderPick.thumbIds(orders)); } catch (e) { urlMap = {}; }
      const rows = orderPick.toRows(orders, urlMap);
      this.setData({ orderPickerLoading: false, orderOptions: rows, orderShown: rows });
    } catch (e) {
      this.setData({ orderPickerLoading: false, orderOptions: [], orderShown: [] });
    }
  },

  onOrderSearch(e) {
    const q = String((e && e.detail && e.detail.value) || '');
    this.setData({ orderQuery: q, orderShown: orderPick.filterRows(this.data.orderOptions, q) });
  },

  /** 选择「钱包与券」的具体子类 */
  pickAssetKind(e) {
    const id = String((e.currentTarget.dataset || {}).id || '');
    const item = (this.data.assetKinds || []).filter((k) => k.id === id)[0];
    if (!item) return;
    // 子类选定后把 activeTopic 落到具体 id（工单 / 会话标签都按它走，工单 schema 不用改）
    this.setData({
      assetPickerOpen: false,
      activeAssetKind: id,
      assetKindLabel: item.label,
      activeTopic: id,
      activeTopicLabel: `钱包与券 · ${item.label}`
    });
    this.refreshContactContext();
    trackBehavior('support_topic_select', 'topic', id);
  },

  closeAssetPicker() {
    this.setData({ assetPickerOpen: false });
  },

  closeOrderPicker() {
    this.setData({ orderPickerOpen: false });
  },

  /** 选中某一单 → 写进上下文（会话标签 / 卡片 / 留言草稿都会带上） */
  pickOrder(e) {
    const id = String((e.currentTarget.dataset || {}).id || '');
    const no = String((e.currentTarget.dataset || {}).no || '');
    const title = String((e.currentTarget.dataset || {}).title || '');
    if (!id) return;
    const row = (this.data.orderOptions || []).find((r) => r.id === id) || {};
    this.setData({
      orderPickerOpen: false,
      orderId: id,
      orderNo: no,
      productName: this.data.productName || title,
      pickedOrderNo: no,
      pickedOrderLabel: `${title || '订单'}${row.more || ''}（尾号 ${row.noTail || no.slice(-6)}）`
    });
    this.refreshContactContext();
    trackBehavior('support_order_pick', 'topic', this.data.activeTopic);
  },

  clearPickedOrder() {
    this.setData({ orderId: '', orderNo: '', pickedOrderNo: '', pickedOrderLabel: '' });
    this.refreshContactContext();
  },

  /** 本地图标加载失败：静默（不给破图，也不弹提示） */
  onIconError() {},

  goInvoiceRequest() {
    const qs = [];
    if (this.data.orderId) qs.push(`orderId=${encodeURIComponent(this.data.orderId)}`);
    if (this.data.orderNo) qs.push(`orderNo=${encodeURIComponent(this.data.orderNo)}`);
    const url =
      '/subpackages/extra/user/invoice-request/index' +
      (qs.length ? `?${qs.join('&')}` : '');
    trackBehavior('support_topic_select', 'topic', 'invoice');
    wx.navigateTo({
      url,
      fail: () => wx.showToast({ title: '无法打开开票页', icon: 'none' })
    });
  },

  goFramerRecruit() {
    const url = '/subpackages/business/framer-recruit/index?from=support';
    trackBehavior('support_topic_select', 'topic', 'framer_recruit');
    wx.navigateTo({
      url,
      fail: () => wx.showToast({ title: '无法打开招募页', icon: 'none' })
    });
  },

  toggleFaq(e) {
    const index = e.currentTarget.dataset.index;
    this.setData({
      expandedFaq: this.data.expandedFaq === index ? -1 : index
    });
  },

  onMessageInput(e) {
    this.setData({ messageText: e.detail.value });
  },

  onPhoneInput(e) {
    this.setData({ contactPhone: e.detail.value });
  },

  callPhone() {
    const phone = this.data.config.phone;
    if (!phone) {
      wx.showToast({ title: '暂未配置服务电话', icon: 'none' });
      return;
    }
    wx.makePhoneCall({
      phoneNumber: phone,
      fail: () => wx.showToast({ title: '无法拨打电话', icon: 'none' })
    });
    trackBehavior('support_call', 'phone', phone);
  },

  goMessages() {
    wx.navigateTo({
      url: '/subpackages/extra/user/messages/index?category=system',
      fail: () => wx.showToast({ title: '无法打开消息', icon: 'none' })
    });
  },

  openCommunity() {
    const qr = this.data.config.communityQr || FALLBACK_CONFIG.communityQr;
    if (!qr) {
      wx.showToast({ title: '社群二维码暂未配置', icon: 'none' });
      return;
    }
    if (!this.data.config.communityQr) {
      this.setData({ 'config.communityQr': qr });
    }
    this.setData({ showCommunity: true });
  },

  closeCommunity() {
    this.setData({ showCommunity: false });
  },

  /** 到店咨询的小地图 marker（2026-11-26：参考品牌故事的地图模块） */
  buildMapMarker() {
    const cfg = this.data.config || {};
    const lat = Number(cfg.latitude);
    const lng = Number(cfg.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) return;
    this.setData({
      markers: [{
        id: 1,
        latitude: lat,
        longitude: lng,
        width: 28,
        height: 28,
        callout: { content: '山海造物', color: '#2E2618', fontSize: 12, borderRadius: 6, padding: 6, display: 'ALWAYS', bgColor: '#F3ECDD' }
      }],
      mapCenter: { latitude: lat, longitude: lng }
    });
  },

  openMap() {
    const { latitude, longitude, address } = this.data.config || {};
    if (!latitude || !longitude) {
      wx.showToast({ title: '暂未配置门店位置', icon: 'none' });
      return;
    }
    wx.openLocation({
      latitude: Number(latitude),
      longitude: Number(longitude),
      name: this.data.storeName || this.data.config.storeName || '门店',
      address: address || '',
      scale: 18,
      fail: () => wx.showToast({ title: '无法打开地图', icon: 'none' })
    });
  },

  onContactTap() {
    trackBehavior('support_wechat_contact', 'topic', this.data.activeTopic, {
      orderId: this.data.orderId,
      productId: this.data.productId
    });
  },

  ...ticketImageMethods(),

  async submitTicket() {
    if (this.data.submitting || this.data.ticketImgBusy) return;

    const message = (this.data.messageText || '').trim();
    // 预填的「关于藏品「…」：」本身就超过 5 字，只提交前缀会让专员看不到问题（2026-10-01 真机 P0）
    const prefix = this.data._draftPrefix || '';
    const body = prefix && message.indexOf(prefix) === 0 ? message.slice(prefix.length).trim() : message;
    if (message.length < 5 || body.length < 2) {
      wx.showToast({ title: message.length < 5 ? '请至少输入 5 个字' : '请在「：」后面写下想咨询的内容', icon: 'none' });
      return;
    }
    const phone = (this.data.contactPhone || '').trim();
    if (phone && !/^1\d{10}$/.test(phone)) {
      wx.showToast({ title: '请填写 11 位手机号', icon: 'none' });
      return;
    }

    const imageIDs = ticketImageState(this.data.ticketImages).fileIDs;
    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'submitSupportTicket',
        data: {
          topic: this.data.activeTopic,
          message,
          orderId: this.data.orderId,
          orderNo: this.data.orderNo,
          productId: this.data.productId,
          productName: this.data.productName,
          contactPhone: phone,
          ...(imageIDs.length ? { images: imageIDs } : {})
        }
      });
      wx.hideLoading();

      if (res.result && res.result.success) {
        const ticket = this.data.activeTopic === 'specimen_care' && res.result.ticketId
        this.setData({ messageText: '', ticketImages: [], ticketImgBusy: false, ticketImgFailed: 0,
          lastCareTicket: ticket ? encodeURIComponent(ticket) : '' });
        wx.showToast({ title: '留言已提交', icon: 'success' });
        trackBehavior('support_ticket_submit', 'topic', this.data.activeTopic);
      } else {
        wx.showToast({
          title: (res.result && res.result.msg) || '提交失败',
          icon: 'none'
        });
      }
    } catch (e) {
      wx.hideLoading();
      wx.showToast({ title: '提交失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/user/index' })
    });
  },

  noop() {}
});
