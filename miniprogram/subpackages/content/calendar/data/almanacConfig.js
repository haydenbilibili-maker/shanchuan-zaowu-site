/**
 * 博物日历 2.0 · 戳印与馆藏配置（2026-12-07）
 *
 * TERM_SEALS   二十四节气印：序数、季节、印形（春圆 / 夏方 / 秋长 / 冬方角双框），交节当天在日签上钤白文，集章册里是朱文
 * FEST_STAMPS  节日与自然纪念日邮票：只给「值得纪念」的日子发票（中元、寒衣等祭祀日只保留日签上的节日名，不发邮票）
 * MONTH_PICKS  每月「当月藏品」：按当月物候挑馆藏关联词（只是检索词，真正的藏品由云端按在售商品返回）
 * TERM_GIFTS   节气礼盒：交节当天日签下方的礼赠位（关联词找一件在售藏品 → 走既有礼赠编排页，不改礼赠契约）
 */

const TERMS = ['立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑',
  '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒']
const NUM_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '二十一', '二十二', '二十三', '二十四']
const SEASON = ['春', '夏', '秋', '冬']
const SHAPE = { 春: 'round', 夏: 'square', 秋: 'tall', 冬: 'double' }

const TERM_SEALS = {}
TERMS.forEach((t, i) => {
  const season = SEASON[Math.floor(i / 6)]
  TERM_SEALS[t] = { name: t, ord: i + 1, ordCn: `第${NUM_CN[i]}气`, season, shape: SHAPE[season] }
})

/** kind：trad 传统节日（朱砂）/ nature 自然纪念日（黄铜）/ civic 公历节日（墨） */
const FEST_STAMPS = {
  '0101': { title: '元旦', kind: 'civic', line: '一年的第一页' },
  '0115': { title: '腊八', kind: 'trad', line: '腊月初八' },
  '0130': { title: '小年', kind: 'trad', line: '腊月廿三' },
  '0202': { title: '世界湿地日', kind: 'nature', line: 'WORLD WETLANDS DAY' },
  '0205': { title: '除夕', kind: 'trad', line: '岁除' },
  '0206': { title: '春节', kind: 'trad', line: '丁未羊年' },
  '0220': { title: '元宵', kind: 'trad', line: '正月十五' },
  '0303': { title: '世界野生动植物日', kind: 'nature', line: 'WORLD WILDLIFE DAY' },
  '0309': { title: '龙抬头', kind: 'trad', line: '二月初二' },
  '0312': { title: '植树节', kind: 'nature', line: 'ARBOR DAY' },
  '0321': { title: '国际森林日', kind: 'nature', line: 'INTERNATIONAL DAY OF FORESTS' },
  '0409': { title: '上巳', kind: 'trad', line: '三月初三' },
  '0422': { title: '世界地球日', kind: 'nature', line: 'EARTH DAY' },
  '0501': { title: '劳动节', kind: 'civic', line: '五月一日' },
  '0508': { title: '世界候鸟日', kind: 'nature', line: 'WORLD MIGRATORY BIRD DAY' },
  '0520': { title: '世界蜜蜂日', kind: 'nature', line: 'WORLD BEE DAY' },
  '0522': { title: '生物多样性日', kind: 'nature', line: 'BIODIVERSITY DAY' },
  '0601': { title: '儿童节', kind: 'civic', line: '六月一日' },
  '0605': { title: '世界环境日', kind: 'nature', line: 'WORLD ENVIRONMENT DAY' },
  '0608': { title: '世界海洋日', kind: 'nature', line: 'WORLD OCEANS DAY' },
  '0609': { title: '端午', kind: 'trad', line: '五月初五' },
  '0808': { title: '七夕', kind: 'trad', line: '七月初七' },
  '0915': { title: '中秋', kind: 'trad', line: '八月十五' },
  '1001': { title: '国庆节', kind: 'civic', line: '十月一日' },
  '1004': { title: '世界动物日', kind: 'nature', line: 'WORLD ANIMAL DAY' },
  '1008': { title: '重阳', kind: 'trad', line: '九月初九' },
  '1009': { title: '世界候鸟日', kind: 'nature', line: 'WORLD MIGRATORY BIRD DAY' }
}

const STAMP_INK = { trad: '#9E3B2E', nature: '#8A6D3B', civic: '#2C2C2C' }

const MONTH_PICKS = [
  { theme: '冬藏 · 一枚螺', note: '海边的冬天最安静，螺壳把潮声收在里面。', keys: ['鹦鹉螺', '螺', '贝壳'] },
  { theme: '早春 · 押花与叶', note: '花还没开满，先把第一片叶子夹进书里。', keys: ['四叶草', '押花', '植物'] },
  { theme: '惊蛰 · 初蝶', note: '粉蝶从菜花里飞起来，春天才算真正开始。', keys: ['粉蝶', '蝴蝶'] },
  { theme: '春深 · 凤蝶', note: '柑橘开花的时候，凤蝶也回来了。', keys: ['凤蝶', '蝴蝶'] },
  { theme: '立夏 · 闪蝶', note: '一年里光最亮的季节，最适合看结构色。', keys: ['闪蝶', '蝴蝶'] },
  { theme: '夏至 · 甲虫', note: '夏夜的灯下，甲虫比星星先到。', keys: ['兜虫', '锹', '金龟', '甲虫'] },
  { theme: '小暑 · 水边', note: '蜻蜓与色蟌守着同一片水面。', keys: ['色蟌', '蜻蜓', '水母'] },
  { theme: '立秋 · 夜行', note: '蛾是夜里的蝴蝶，翅上画着眼睛。', keys: ['蛾', '眼蝶', '蝴蝶'] },
  { theme: '白露 · 贝与珍珠', note: '秋水澄清，贝壳内壁的珍珠层最好看。', keys: ['贝壳', '贝', '珍珠'] },
  { theme: '霜降 · 秋叶', note: '银杏一夜变黄，把这一片留下来。', keys: ['银杏', '植物', '叶'] },
  { theme: '立冬 · 蛱蝶', note: '最后一批蛱蝶在野菊上停一停。', keys: ['蛱蝶', '蝴蝶'] },
  { theme: '岁末 · 玻璃罩', note: '一年的山海，罩进一只玻璃罩里。', keys: ['玻璃罩', '闪蝶', '相框'] }
]

const TERM_GIFTS = {
  小寒: { theme: '小寒 · 一枚螺', note: '最冷的日子，送一枚收着潮声的螺。', keys: ['螺', '贝壳'] },
  大寒: { theme: '大寒 · 鹦鹉螺', note: '岁终之前，送一圈对数螺线。', keys: ['鹦鹉螺', '螺'] },
  立春: { theme: '立春 · 四叶草', note: '一年的第一个节气，送一片好运。', keys: ['四叶草', '押花'] },
  雨水: { theme: '雨水 · 蒲公英', note: '一口气就能吹散的春天，被罩住了。', keys: ['蒲公英', '植物'] },
  惊蛰: { theme: '惊蛰 · 初蝶', note: '春雷一响，第一只蝴蝶飞起来。', keys: ['粉蝶', '蝴蝶'] },
  春分: { theme: '春分 · 双蝶', note: '昼夜平分，送一对。', keys: ['组合', '蝴蝶'] },
  清明: { theme: '清明 · 百蝶', note: '山野里能遇见的蝴蝶，装进一只框里。', keys: ['杂蝶', '蝴蝶'] },
  谷雨: { theme: '谷雨 · 凤蝶', note: '春天的最后一个节气，凤蝶正好。', keys: ['凤蝶'] },
  立夏: { theme: '立夏 · 闪蝶', note: '入夏的第一束光，落在蓝色的翅上。', keys: ['闪蝶'] },
  小满: { theme: '小满 · 瓢虫', note: '小得盈满，刚刚好。', keys: ['瓢虫'] },
  芒种: { theme: '芒种 · 熊蜂', note: '最忙的时节，送一只勤快的熊蜂。', keys: ['熊蜂', '蜂'] },
  夏至: { theme: '夏至 · 大甲虫', note: '一年里最长的白天，送一身铠甲。', keys: ['兜虫', '甲虫'] },
  小暑: { theme: '小暑 · 色蟌', note: '水边最安静的一抹颜色。', keys: ['色蟌', '蜻蜓'] },
  大暑: { theme: '大暑 · 花金龟', note: '暑气最盛，送一枚金属光泽。', keys: ['金龟', '花金龟'] },
  立秋: { theme: '立秋 · 水母', note: '入秋的第一阵凉，像海里的水母。', keys: ['水母'] },
  处暑: { theme: '处暑 · 贝壳', note: '暑气到此为止，把夏天的海收起来。', keys: ['贝壳'] },
  白露: { theme: '白露 · 白闪蝶', note: '露水凝白，送一只白色的闪蝶。', keys: ['白闪蝶', '肯特', '闪蝶'] },
  秋分: { theme: '秋分 · 蛱蝶', note: '昼夜再一次平分，秋天过半。', keys: ['蛱蝶'] },
  寒露: { theme: '寒露 · 银杏', note: '露气寒冷，银杏开始变黄。', keys: ['银杏'] },
  霜降: { theme: '霜降 · 植物框', note: '霜后的叶子最好看，夹进一只框里。', keys: ['植物', '相框'] },
  立冬: { theme: '立冬 · 蝶表', note: '冬天开始，送一只会走的时间。', keys: ['闹钟', '贝壳表'] },
  小雪: { theme: '小雪 · 玻璃罩', note: '初雪之前，罩住一只蝴蝶。', keys: ['玻璃罩'] },
  大雪: { theme: '大雪 · 精灵球', note: '雪里藏着一颗小小的蓝。', keys: ['精灵球'] },
  冬至: { theme: '冬至 · 鸟翼凤蝶', note: '一年最长的夜，送最大的一只蝴蝶。', keys: ['鸟翼凤蝶', '绿鸟翼'] }
}

module.exports = { TERMS, TERM_SEALS, FEST_STAMPS, STAMP_INK, MONTH_PICKS, TERM_GIFTS }
