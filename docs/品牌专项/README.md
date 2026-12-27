# 品牌专项 · 山海造物（Logo 定稿 + 包装设计）

> 独立专项工作区，对应《品牌专项_包装与Logo定稿_工作流_v1.md》
> 当前状态：**Logo 候选稿（含 B×C 融合稿）已出 → 后台「品牌 VIS」模块已上线（组织治理 → 品牌 VIS，模块 53）**
>
> **2026-12-24 起，模块 53 改为双品牌 VI 系统**（山海造物 VIS 4.3「新晶洞」+ 方寸自然 VI 2.0「四格成蝶」），取代「方案 D 山印章」。
> 内容：开关板（开播 / 中场 / 下播 / 片头 / 片尾，可改字导出 PNG、SVG）、标志下载、色彩与字体、共用规则、上线检查。
> `admin/public/brand/vis-logo-D-*.svg` 是方案 D 旧稿，ERP 已不再引用，仅留档。

## 双品牌 VI 的代码位置

| 文件 | 职责 |
|------|------|
| `admin/src/brandVi/brands.js` | 两个品牌的同构数据（色彩、字体、标志、规则）+ 共用规则；**唯一数据源** |
| `admin/src/brandVi/logoPaths.js` | 标志矢量路径，全部转轮廓 |
| `admin/src/brandVi/slates.js` | 开关板版式，1080 × 1920 |
| `admin/src/brandVi/exporter.js` | 浏览器内导出，不写云端 |
| `admin/src/brandVi/library.js` | VI 归总：成片素材、吉祥物、包装、触点、三个系列、账号形象、待定事项。规则出处是《山海造物 VI 总规范》 |
| `admin/src/brandVi/assets/` | 可下载的素材和缩略图（`*.thumb.jpg`）。会公开部署，不放报价、刀版和工程文件 |
| `admin/src/components/BrandVisAssets.vue` | 素材卡片：预览、播放、下载 |
| `admin/src/components/BrandVIS.vue` | 界面，只读上面的数据文件 |

加第三个品牌：`brands.js` 加一条同构数据，`logoPaths.js` 加路径，`slates.js` 加文案默认值与一套版式。

## 目录

| 文件 | 内容 |
|------|------|
| `01_品牌资产盘点与Logo概念对照.md` | 品牌资产清单 + Logo 概念对照 + 定稿约束 |
| `02_包装SKU与尺寸盘点.md` | 产品线/命名/包装基准 + 尺寸矩阵草案 |
| `logo-candidates/` | 4 组 Logo 候选矢量稿（含 B×C 融合稿双色版）+ 对比预览页 |
| `标志_新晶洞/` | **现行标志**：新晶洞矢量源（正圆；L / M / S 三版 × 墨 / 黄铜 / 朱砂 / 宣纸四色，2026-12-27 定稿） |
| `vis4/` | 旧晶洞矢量源（2026-12-24 至 12-27，已停用，仅存档） |
| `官网VIS3对齐_2026-11-28.md` | 官网按 VIS 3.0 + 圆角 / 材质规范的视觉对齐：令牌、字族、眉题、按钮、方寸篆印 |

## 决策入口

1. 打开 `logo-candidates/preview.html` 对比三个候选；
2. 创始人圈定方向（或提出修改意见）；
3. 定稿后执行：四版本补全 → 《品牌logo规范 v1.0》 → favicon/token 全端替换 → 包装尺寸矩阵正式版。
