/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}'],
  theme: {
    extend: {
      colors: {
        // ============================================================
        // v0.2 双主题色板 · 通过 CSS 变量自动切换深色 / 浅色
        // ----------------------------------------------------------------
        // 高频被 opacity 修饰的 token（ink / brass）使用 rgb tuple 格式
        // 让 bg-ink/40 border-brass-mid/15 等既有写法继续工作。
        // 其他 token 用简单 var() 引用。
        // ============================================================

        // ----- Backgrounds（ink）-----
        ink: {
          DEFAULT: 'rgb(var(--rgb-ink) / <alpha-value>)',
          elevated: 'rgb(var(--rgb-ink-elevated) / <alpha-value>)',
          deep: 'rgb(var(--rgb-ink-deep) / <alpha-value>)',
        },

        // ----- Text（cream / text）-----
        cream: 'rgb(var(--rgb-cream) / <alpha-value>)',
        text: {
          DEFAULT: 'var(--color-text)',
          soft: 'var(--color-text-soft)',
          dim: 'var(--color-text-dim)',
        },

        // ----- Brass（全部 4 阶都被 opacity 修饰）-----
        brass: {
          deep: 'rgb(var(--rgb-brass-deep) / <alpha-value>)',
          mid: 'rgb(var(--rgb-brass-mid) / <alpha-value>)',
          light: 'rgb(var(--rgb-brass-light) / <alpha-value>)',
          bright: 'rgb(var(--rgb-brass-bright) / <alpha-value>)',
        },

        // ----- Green（v0.2 双主题预定义） -----
        green: {
          deep: 'var(--color-green-deep)',
          mid: 'var(--color-green-mid)',
          light: 'var(--color-green-light)',
          bright: 'var(--color-green-bright)',
        },

        // ----- Cabinet（v0.2 预定义 · 博物蓝） -----
        cabinet: {
          deep: 'var(--color-cabinet-deep)',
          mid: 'var(--color-cabinet-mid)',
          light: 'var(--color-cabinet-light)',
        },

        // ----- Coral（v0.2 预定义 · 标本红 · 不做×符号） -----
        coral: {
          deep: 'var(--color-coral-deep)',
          mid: 'var(--color-coral-mid)',
        },

        // ----- Purple（v0.2 预定义 · 矿物紫） -----
        purple: {
          deep: 'var(--color-purple-deep)',
          mid: 'var(--color-purple-mid)',
          light: 'var(--color-purple-light)',
        },

        // ============================================================
        // VI v2.0 米白纸张色族 · 独立色族 · 不参与双主题切换
        // ----------------------------------------------------------------
        // 预留给印刷感区块 / 拉丁学名等；站点 Footer 现随 data-theme。
        // ============================================================
        paper: '#F2EDE4', // 店内「米白」实物色（/how/senses 色卡标注此值，勿改）
        'nature-green': '#2D6A4F',
        'earth-brown': '#8B6F47',
        'mineral-purple': '#7B68AE',
        'ink-text': '#2C2C2C',
      },
      // VIS3 第 05 页字族（值与 global.css 的 --font-* 同源）：
      // serif = 品牌宋（标题 / 品牌名）· sans = 人文黑（正文）· serif-en = 拉丁衬线（学名 / 英文）· mono = 等宽（数字 / 编号 / 眉题）
      fontFamily: {
        serif: ['var(--font-brand)'],
        'serif-en': ['var(--font-latin)'],
        sans: ['var(--font-body)'],
        mono: ['var(--font-mono)'],
      },
      fontSize: {
        'display-lg': ['clamp(3rem, 6vw, 5rem)', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
        'display': ['clamp(2.25rem, 4vw, 3.5rem)', { lineHeight: '1.15', letterSpacing: '-0.01em' }],
        'title': ['clamp(1.5rem, 2.5vw, 2rem)', { lineHeight: '1.25' }],
      },
      spacing: {
        section: 'clamp(4rem, 10vw, 8rem)',
        paragraph: 'clamp(1.25rem, 2vw, 2rem)',
      },
      maxWidth: {
        'editorial': '38rem',
        'editorial-wide': '52rem',
      },
      letterSpacing: {
        'cn': '0.02em',
      },
      // VIS3 圆角融合（容器与控件圆，物件方，线条细）
      borderRadius: {
        object: 'var(--r-object)',
        control: 'var(--r-control)',
        card: 'var(--r-card)',
        hero: 'var(--r-hero)',
        pill: 'var(--r-pill)',
      },
    },
  },
  plugins: [],
};
