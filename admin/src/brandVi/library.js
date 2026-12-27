/**
 * VI 归总：两个品牌名下的成片素材、系列、触点与待定事项（ERP「品牌 VIS」页）
 *
 * 规则的唯一出处是《山海造物 VI 总规范》（Claude 文档），这里是它的 ERP 展示版：
 * 规范改了，先改总规范，再同步本文件和 brands.js，并更新 LIBRARY_DATE。
 * assets/ 会随 ERP 一起公开部署，只放对外能看的画面；报价、刀版、工程文件不要放进来。
 */
const FILES = import.meta.glob('./assets/**/*.{png,jpg,svg,mp4}', { eager: true, query: '?url', import: 'default' })

const url = (path) => {
  const u = FILES[`./assets/${path}`]
  if (!u) throw new Error(`[brandVi] 缺少素材 ${path}`)
  return u
}
const extOf = (path) => path.slice(path.lastIndexOf('.') + 1)
const thumbOf = (path) => (extOf(path) === 'svg' ? url(path) : url(path.replace(/\.[^.]+$/, '.thumb.jpg')))

/**
 * 一张素材卡。path 是预览图所用的文件；files 是可下载的文件 [按钮名, 路径]，不写就只给预览图本身。
 * 下载文件名统一为「前缀_卡片名(_按钮名).后缀」。
 */
const card = (prefix, name, note, path, { files, bg, wide, video } = {}) => {
  const list = files || [['下载', path]]
  return {
    id: `${prefix}-${name}`,
    name,
    note,
    preview: thumbOf(path),
    video: video ? url(video) : '',
    bg: bg || '',
    wide: Boolean(wide),
    files: list.map(([label, p]) => ({
      label,
      url: url(p),
      filename: `${prefix}_${name}${list.length > 1 ? `_${label}` : ''}.${extOf(p)}`.replace(/:/g, 'x').replace(/[\s·]+/g, '-')
    }))
  }
}

export const LIBRARY_DATE = '2026-12-27'

export const STATUS = {
  live: { label: '现行', type: 'success' },
  pending: { label: '待定', type: 'warning' }
}

// ———————————————— 山海造物 ————————————————

const SH = '山海造物'
const boardCard = (name, note, id) => card(SH, name, note, `shanhai/live/${id}.png`, { files: [['静态 PNG', `shanhai/live/${id}.png`], ['循环 MP4', `shanhai/motion/${id}.mp4`]], video: `shanhai/motion/${id}.mp4` })

const SHANHAI_MEDIA = [
  {
    title: '直播开关板',
    note: '1080 × 1920，动态版 10 秒，可循环播放。要改字用上面的模板。',
    items: [
      boardCard('开馆板', '开播前播放', 'open'),
      boardCard('换展板', '补货、换场时播放', 'swap'),
      boardCard('闭馆板', '下播前停留 30 秒以上', 'close')
    ]
  },
  {
    title: '直播封面和贴条',
    note: '「馆藏编号可查」「镇店之物」只在实际做到时使用。',
    items: [
      card(SH, '封面 今日开馆', '1080 × 1440', 'shanhai/live/cover-today.png'),
      card(SH, '封面 标本师在场', '1080 × 1440', 'shanhai/live/cover-maker.png'),
      card(SH, '贴条 到店看实物', '高 190 px', 'shanhai/live/tag-visit.png'),
      card(SH, '贴条 镇店之物', '高 190 px', 'shanhai/live/tag-star.png'),
      card(SH, '贴条 馆藏编号可查', '高 190 px', 'shanhai/live/tag-number.png')
    ]
  },
  {
    title: '短视频',
    note: '片头和片尾成对使用，都带声音。带透明通道的动态贴条和转场文件较大，在项目素材包里取。',
    items: [
      card(SH, '片头', '3 秒，1080 × 1920', 'shanhai/motion/clip-open.mp4', { video: 'shanhai/motion/clip-open.mp4' }),
      card(SH, '片尾', '3.5 秒，1080 × 1920', 'shanhai/motion/clip-close.mp4', { video: 'shanhai/motion/clip-close.mp4' }),
      card(SH, '封面框 馆藏', '中间透明，放标本照片', 'shanhai/live/frame-collection.png')
    ]
  }
]

const HORSE = {
  lead: '吉祥物暂定黑马「马上有」。它来自门店现有的黑马标本，不需要解释。所有展示、交互和包装都用它。',
  groups: [
    {
      title: '四个版本',
      items: [
        card('马上有', '奔跑', '引导、等待、签到', 'shanhai/horse/run.svg', { bg: '#F4EEDF' }),
        card('马上有', '站立', '欢迎、说明', 'shanhai/horse/stand.svg', { bg: '#F4EEDF' }),
        card('马上有', '剪影', '小尺寸、单色印刷', 'shanhai/horse/silhouette.svg', { bg: '#F4EEDF' }),
        card('马上有', '深底描边版', '深色底专用', 'shanhai/horse/outline.svg', { bg: '#1A1814' })
      ]
    }
  ],
  rules: [
    ['性格', '快、热情、爱带路。适合出现在引导、等待、签到和感谢的时刻。'],
    ['颜色', '身体始终是黑色。深底上加暖宣纸色描边，不换身体颜色。脸上的腮红不算朱砂的那一处。'],
    ['画面', '一个画面只放一只大图。不压扁、不加投影、不和文字重叠。过节只加道具。'],
    ['归属', '黑马属于山海造物，方寸自然的画面默认不放。'],
    ['鳌小山', '概念保留，现有形象暂不启用。素材存档，新内容不再使用。']
  ]
}

const PACKAGING = {
  lead: 'V3.0 的尺寸和用纸已由负责人在 2026-12-27 确认，取代 V2.0。旧标志的刀版作废。',
  todo: '开模前还差两件事：门店先实量 11 件商品的外尺寸（现在的数是推算的）；商标近似查出结论前，烫金版和压凹版先不开。',
  groups: [
    {
      title: '效果',
      items: [
        card('包装V3.0', '全套概览', '日常、礼赠、珍藏三档', 'shanhai/packaging/overview.jpg', { wide: true }),
        card('包装V3.0', '购物袋', '日常袋的标志是压出来的，近看才有字', 'shanhai/packaging/bags.jpg', { wide: true }),
        card('包装V3.0', '开箱顺序', '从封签到盒底，一层一层打开', 'shanhai/packaging/unbox.jpg', { wide: true }),
        card('包装V3.0', '季节腰封', '盒子不变，换腰封；含黑马亲子款', 'shanhai/packaging/season.jpg', { wide: true })
      ]
    },
    {
      title: '门店怎么用',
      items: [
        card('包装V3.0', '店员速查卡', '卖什么、用哪只盒、哪只袋、哪个快递箱，可打印 A4', 'shanhai/packaging/staff-card.jpg', { wide: true }),
        card('包装V3.0', '盒型和档位', '先看装什么，再看加几层', 'shanhai/packaging/rules.jpg', { wide: true }),
        card('包装V3.0', '盒和袋怎么配', '每只盒子放进袋子后的余量', 'shanhai/packaging/fit.jpg', { wide: true }),
        card('包装V3.0', '内托', '不同标本怎么固定', 'shanhai/packaging/insert.jpg', { wide: true }),
        card('包装V3.0', '快递箱', '外箱、缓冲和不能寄的东西', 'shanhai/packaging/ship.jpg', { wide: true }),
        card('包装V3.0', '标签和封签', '封签、养护卡、易碎贴和编码', 'shanhai/packaging/label.jpg', { wide: true })
      ]
    }
  ],
  tables: [
    {
      title: '三个档位',
      head: ['档位', '标志工艺', '识别'],
      rows: [
        ['日常', '本色纸，盲压 M 版标志', '外面安静，靠近才看见标志'],
        ['礼赠', '黑卡，烫哑金', '一枚朱砂封签，盒和袋二选一'],
        ['珍藏', '胡桃木匣，黄铜铭牌', '附朱砂钤印的证书']
      ]
    },
    {
      title: '盒',
      note: '外尺寸，宽 × 深 × 高，单位 mm。书型盒 B 和天地盖 · 扁同尺寸。书型盒、木匣和圆筒由盒厂按外尺寸出结构。',
      head: ['型号', '盒型', '外尺寸', '装什么', '配袋'],
      rows: [
        ['T1-S', '天地盖 · 高', '140 × 140 × 160', '玻璃罩 球形 10', '方袋 F'],
        ['T1-M', '天地盖 · 高', '170 × 170 × 230', '玻璃罩 10 × 18', '方袋 F'],
        ['T1-L', '天地盖 · 高', '220 × 220 × 270', '玻璃罩 球形 15、15 × 22', 'L'],
        ['T2-S', '天地盖 · 扁', '230 × 230 × 70', '方 5 寸、方 6 寸相框', 'M'],
        ['T2-M', '天地盖 · 扁', '280 × 280 × 70', '8 寸、20 × 20 相框', 'M'],
        ['T2-L', '天地盖 · 扁', '190 × 350 × 70', '宫格 6 孔相框', 'L'],
        ['D-S', '抽屉盒', '80 × 80 × 40', '首饰等小件', 'S'],
        ['D-M', '抽屉盒', '120 × 130 × 50', '磁吸冰箱贴', 'S']
      ]
    },
    {
      title: '购物袋',
      note: '宽 × 高 × 厚，单位 mm。日常袋盲压标志；礼赠袋用原色黑卡，克重相同，不覆膜，烫哑金。标志直径约为袋宽的三成。',
      head: ['型号', '尺寸', '日常袋用纸'],
      rows: [
        ['S', '150 × 210 × 80', '本色无涂布纸 250 g'],
        ['M', '300 × 320 × 120', '本色无涂布纸 250 g'],
        ['方袋 F', '190 × 280 × 190', '本色无涂布纸 300 g'],
        ['L', '340 × 400 × 240', '本色无涂布纸 300 g']
      ]
    },
    {
      title: '快递箱',
      note: '内尺寸，宽 × 深 × 高，单位 mm。五层瓦楞纸箱，只印单色。',
      head: ['型号', '内尺寸', '装哪只盒'],
      rows: [
        ['K1', '180 × 190 × 110', 'D-S、D-M'],
        ['K2', '340 × 340 × 130', 'T2-S、T2-M'],
        ['K3', '250 × 410 × 130', 'T2-L'],
        ['K4', '250 × 250 × 310', 'T1-S、T1-M'],
        ['K5', '300 × 300 × 350', 'T1-L']
      ]
    }
  ]
}

const TOUCHPOINTS = {
  groups: [
    {
      title: '小程序物料',
      status: 'live',
      note: '带字头像只给小程序用，2026-12-27 由负责人选定。定稿标志没有变，不要从头像里裁标志。',
      items: [
        card('小程序', '头像', '四个字刻在晶洞石台上，圆形裁切不会切到字', 'shanhai/mini/avatar.png', { files: [['1024 PNG', 'shanhai/mini/avatar.png'], ['144 PNG', 'shanhai/mini/avatar-144.png'], ['SVG', 'shanhai/mini/avatar.svg']] }),
        card('小程序', '头像 显示效果', '圆形裁切和各个显示尺寸', 'shanhai/mini/avatar-use.jpg', { wide: true }),
        card('小程序', '二十四节气花枝', '首页右上角一枝花木：春桃、夏石榴、秋银杏、冬蜡梅，随节气开合', 'shanhai/mini/seasons.jpg', { wide: true }),
        card('小程序', '博物日历 月历页', '夜墨底、黄铜点缀的页面示例', 'shanhai/mini/almanac-month.jpg')
      ]
    },
    {
      title: '企业微信启动页',
      status: 'pending',
      note: '两版选一版上线，还没有定。1080 × 1920。',
      items: [
        card('企业微信启动页', 'A 掌上标本', '标志在上，标语竖排', 'shanhai/wecom/splash-a.jpg'),
        card('企业微信启动页', 'B 门店标本柜', '上半部照片，下半部标志', 'shanhai/wecom/splash-b.jpg')
      ]
    },
    {
      title: '其他账号头像',
      status: 'live',
      note: '企业微信、公众号和山海造物名下的其他账号用这一套，小程序用上面的带字头像。圆形裁切不会切到标志。',
      items: [
        card(SH, '头像', '显示较大时用', 'shanhai/avatar/avatar.png'),
        card(SH, '头像 小号图形', '显示较小时用', 'shanhai/avatar/avatar-s.png')
      ]
    }
  ],
  miniLead: '小程序不是单独的品牌，标志和颜色都来自山海造物。具体数值以小程序代码 app.wxss 为准。',
  mini: [
    ['底色', '默认夜墨。宣纸只用于证书、礼笺这类纸品画面。'],
    ['黄铜', '不超过画面的 5%，只用于细线和主按钮。'],
    ['头像', '用带字头像，旁边一般有完整名称，缩到很小时不要求认出字。'],
    ['标志', '首页顶栏用 22 px 高的 S 版，另用于页脚、占位和出错页。'],
    ['钤印', '朱砂方印内刻新晶洞，用于礼笺、凭证、证书、日签。'],
    ['圆角', '8、16、24、32 rpx 四档。'],
    ['动效', '80、160、240、400 毫秒四档。进页动一阵就停，不无限循环。'],
    ['节气', '首页右上角一枝花木，随二十四节气开合。节日另有皮肤。'],
    ['字体', '用手机系统字体，不另外加载。'],
    ['吉祥物', '只用黑马。']
  ]
}

// ———————————————— 方寸自然 ————————————————

const COVER_RATIOS = [['16:9', '16x9'], ['3:4', '3x4'], ['1:1', '1x1']]
const coverCard = (series, dir) => card(series, '合集封面', '16:9 用于哔哩哔哩，3:4 和 1:1 用于其他平台', `fangcun/${dir}/cover-3x4.jpg`, { files: COVER_RATIOS.map(([l, r]) => [l, `fangcun/${dir}/cover-${r}.jpg`]) })
const TONES = [['浅底', 'light'], ['深底', 'dark'], ['单色墨', 'ink'], ['单色白', 'white']]
const markCard = (series, dir, name, note, id, bg) => card(series, name, note, `fangcun/${dir}/${id}-light.svg`, { bg, files: TONES.map(([l, t]) => [l, `fangcun/${dir}/${id}-${t}.svg`]) })

const SERIES = [
  {
    id: 'fc100',
    name: '方寸100',
    status: 'live',
    version: '沿用方寸自然 VI 2.0',
    lead: '一分钟看懂一件自然小物，全 100 集。标识是十乘十的百格，每集点亮一格。',
    rules: [
      ['画面', '用方寸自然的尺黄、墨和蝴蝶标，不另配色。'],
      ['片尾', '第 21 集起接 3.5 秒片尾板「明天，再看一方寸」，全长 63.5 秒。第 3 到 20 集没有片尾板。']
    ],
    colors: [],
    items: [coverCard('方寸100', 'fc100'), card('方寸100', '片尾板', '1080 × 1920，第 100 集用的一张', 'fangcun/fc100/endboard.png')]
  },
  {
    id: 'almanac',
    name: '博物日历',
    status: 'live',
    version: '系列 VI 第三版，2026-12-26 确认',
    lead: '一天一页，2027 年共 365 页。标识叫候环：72 道光代表 72 候，长短是北京的昼长，冬至在正下方，顺时针走一年。',
    rules: [
      ['候环', '直径小于 40 px 用小号。圆环里留空，或放小篆「日」和日期数字，不放红色和实心圆点。'],
      ['位置', '左上放小号候环和日期，右上放蝴蝶标。候环不替代蝴蝶标。'],
      ['每日页', '平日 282 天，物候 45 天，节气 24 天，节日 14 天，各用一种版式。'],
      ['画面', '实拍优先，不整屏压暗。动画在片尾写明是示意。默认不出现黑马。'],
      ['字体', '候名用思源宋体 Black，说明用思源宋体 SemiBold，手记用霞鹜文楷，学名用 EB Garamond 斜体，数据用思源黑体 Medium。']
    ],
    colors: [
      ['墨', '#1D2A33', '通用文字'], ['雪', '#F7F9F8', '通用浅底'], ['日光橙', '#F08A24', '只表示太阳和今天'], ['节日红', '#A9241C', '只用于 14 个节日整页']
    ],
    seasons: [
      ['冬', '#DDE5E6', '#1F3445', '#7FA6B8'], ['春', '#E4EAD3', '#2C4A35', '#DD9BA3'], ['夏', '#D2E5DC', '#0F4648', '#C3CF45'], ['秋', '#EBDFC9', '#4A2F24', '#D8843A']
    ],
    items: [
      markCard('博物日历', 'almanac', '候环图形', '40 px 以上', 'ring', '#F7F9F8'),
      markCard('博物日历', 'almanac', '候环小号', '40 px 以下，24 道光', 'ring-s', '#F7F9F8'),
      markCard('博物日历', 'almanac', '横式', '片头、页眉', 'horizontal', '#F7F9F8'),
      markCard('博物日历', 'almanac', '竖式', '封面、海报', 'vertical', '#F7F9F8'),
      coverCard('博物日历', 'almanac')
    ]
  },
  {
    id: 'testimony',
    name: '标本证言',
    status: 'live',
    version: '系列 VI 第一版，2026-12-26 通过',
    lead: '哔哩哔哩长视频栏目，每期讲一件标本。标识是一枚标本标签加一对「」，中间放当期标本的剪影。',
    rules: [
      ['底色', '口供画在档案纸和剪纸上，证据放在蓝色胶片上。看底色就知道讲的是说法还是证据。'],
      ['荧光', '只标证据，不做装饰，也不用在标题上。'],
      ['出处', '画面右上写明内容出处，蝴蝶标也在右上。推算和示意的画面要写「示意」。'],
      ['字体', '标题用朱雀仿宋，字幕和说明用思源黑体，数字用 IBM Plex Mono，学名用衬线斜体。'],
      ['落款', '片尾小字写「山海造物出品」。']
    ],
    colors: [
      ['胶片黑蓝', '#101E30', '主色、文字'], ['胶片蓝', '#3F638C', '次级色'], ['片光', '#C9DCEA', '浅底'], ['档案纸', '#E8E0CF', '口供画面'], ['纸白', '#F7F4EC', '卡片'], ['荧光', '#D8F34A', '只标证据']
    ],
    items: [
      markCard('标本证言', 'testimony', '标识 通用', '没有当期标本时用', 'tag', '#C9DCEA'),
      markCard('标本证言', 'testimony', '标识 第 001 期', '渡渡鸟，每期换一个剪影', 'tag-001', '#C9DCEA'),
      markCard('标本证言', 'testimony', '横版组合', '片头、页眉', 'horizontal', '#C9DCEA'),
      coverCard('标本证言', 'testimony')
    ]
  }
]

const FC = '方寸自然'
const ACCOUNTS = {
  lead: '四个平台用同一张头像。昵称建议统一为「方寸自然 FANGCUN」，哔哩哔哩已经改好，其他平台以各自页面显示的为准。',
  pending: '抖音账号关联了店铺，只能用山海造物相关的名称。建议用「山海造物·方寸自然」，还没有定。',
  groups: [
    {
      title: '头像和主页背景',
      note: '尺寸多来自第三方整理，上传时以平台页面提示为准。',
      items: [
        card(FC, '头像', '四个平台通用，1024 × 1024', 'fangcun/account/avatar.png'),
        card(FC, '抖音 主页背景', '2250 × 1266', 'fangcun/account/douyin.jpg', { wide: true }),
        card(FC, '小红书 主页背景', '2000 × 1600', 'fangcun/account/xiaohongshu.jpg'),
        card(FC, '视频号 主页背景', '2000 × 2000', 'fangcun/account/channels.jpg'),
        card(FC, '哔哩哔哩 手机端头图', '2560 × 1440', 'fangcun/account/bilibili-app.jpg', { wide: true }),
        card(FC, '哔哩哔哩 电脑端头图', '2560 × 400', 'fangcun/account/bilibili-pc.jpg', { wide: true })
      ]
    }
  ],
  bios: [
    { platform: '哔哩哔哩', text: '方寸之间，自有山野。方寸100、博物日历、标本证言，三档自然博物节目。山海造物出品' },
    { platform: '视频号', text: '方寸之间，自有山野\n每天1分钟的线上自然博物馆\n《方寸100》一分钟，看懂一件自然小物\n《博物日历》2027，一天一页\n山海造物出品' },
    { platform: '抖音', text: '方寸之间，自有山野\n每天1分钟的线上自然博物馆\n《方寸100》看懂一件自然小物\n《博物日历》2027，一天一页\n山海造物出品' },
    { platform: '小红书', text: '方寸之间，自有山野\n每天1分钟的线上自然博物馆\n🦋方寸100｜看懂一件自然小物\n📅博物日历｜2027，一天一页\n🏷️标本证言｜每一件标本，都有话说' }
  ]
}

// ———————————————— 总览 ————————————————

export const LIBRARY = {
  shanhai: {
    overview: [
      { title: '标志', desc: '新晶洞，2026-12-27 起全品牌使用', status: 'live', tab: 'logo' },
      { title: '色彩与字体', desc: '夜墨、宣纸、黄铜为主，朱砂只用一点', status: 'live', tab: 'style' },
      { title: '直播与短视频', desc: '开关板、封面、贴条、片头片尾', status: 'live', tab: 'slates' },
      { title: '吉祥物', desc: '黑马「马上有」，四个版本', status: 'live', tab: 'mascot' },
      { title: '包装 V3.0', desc: '盒型、购物袋和三个档位，2026-12-27 确认', status: 'live', tab: 'packaging' },
      { title: '小程序与启动页', desc: '小程序头像和界面规则、企业微信启动页', status: 'pending', tab: 'touch' }
    ],
    pending: [
      ['商标近似', '新晶洞的商标查询还没有结论。招牌、烫金版和压凹版先不要做。'],
      ['包装开模', '尺寸和用纸已确认。门店实量 11 件商品后才能开模。'],
      ['企业微信启动页', 'A、B 两版选一版。']
    ],
    media: SHANHAI_MEDIA,
    mascot: HORSE,
    packaging: PACKAGING,
    touch: TOUCHPOINTS
  },
  fangcun: {
    overview: [
      { title: '标志', desc: '四格成蝶，另有四个系列符号', status: 'live', tab: 'logo' },
      { title: '色彩与字体', desc: '尺黄为主，鞘绿只表示来源可查', status: 'live', tab: 'style' },
      { title: '直播与短视频', desc: '五种画面模板，可改字导出', status: 'live', tab: 'slates' },
      { title: '方寸100', desc: '百格标识，合集封面和片尾板', status: 'live', tab: 'series', series: 'fc100' },
      { title: '博物日历', desc: '候环标识，四季色和四档页面', status: 'live', tab: 'series', series: 'almanac' },
      { title: '标本证言', desc: '标本标签标识，胶片与档案纸', status: 'live', tab: 'series', series: 'testimony' },
      { title: '账号形象', desc: '四个平台的头像、背景和简介', status: 'pending', tab: 'accounts' }
    ],
    pending: [
      ['抖音账号名', '建议用「山海造物·方寸自然」，等负责人定。'],
      ['商标近似', '四格成蝶还没有查过，大批量印刷前先查。']
    ],
    media: [],
    series: SERIES,
    accounts: ACCOUNTS
  }
}
