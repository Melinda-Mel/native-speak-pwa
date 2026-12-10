---
name: Cadence
description: 温润纸感与沉浸暖黑之间的地道英语语音练习。
colors:
  primary: "#D96B43"
  primary-dark: "#A94525"
  paper: "#FAF7F2"
  paper-deep: "#F2ECE3"
  ink: "#1C1B18"
  muted: "#6E6A63"
  line: "#E6DFD5"
  sage: "#4A7C59"
  night: "#151412"
  night-text: "#F4EEE4"
typography:
  display:
    fontFamily: "Georgia, 'New York', 'Times New Roman', serif"
    fontSize: "clamp(46px, 13.2vw, 72px)"
    fontWeight: 400
    lineHeight: 0.97
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Georgia, 'New York', 'Times New Roman', serif"
    fontSize: "clamp(30px, 8.4vw, 43px)"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Georgia, 'New York', 'Times New Roman', serif"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.35
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "10px"
  md: "12px"
  button: "14px"
  lg: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "10px 17px"
    height: "52px"
  button-primary-hover:
    backgroundColor: "#E07A52"
    textColor: "{colors.ink}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "44px"
  chip-scenario:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "8px 13px"
  chip-scenario-active:
    backgroundColor: "#F7E7DE"
    textColor: "{colors.primary-dark}"
    rounded: "{rounded.pill}"
  card-topic:
    backgroundColor: "{colors.paper-deep}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px 22px"
  input-field:
    backgroundColor: "#FFFDFA"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
    height: "49px"
---

# Design System: Cadence

## Overview

**Creative North Star: "轻声批注的声音校样"**

Cadence 把学习界面当作一张被温和批注的口语校样：英文表达有编辑出版物的字体温度，中文说明和控件保持直接、克制。信息层级依靠留白、衬线标题和细规则线，而不是仪表盘式卡片矩阵。

通话时，日间纸面完整切换为暖黑现场。声音驱动的暖光球是唯一视觉主角，预习句和地道改写处在上下边缘，不与对话争夺注意力。

**Key Characteristics:**
- 纸感浅色学习空间与暖黑通话空间双态并存。
- 英文标题和例句使用衬线体，控件与中文说明使用系统无衬线体。
- 赤陶色推动行动，鼠尾草绿只表示掌握、连接或正向状态。
- 动态服务于声音、打断和纠错反馈，并尊重减少动态效果设置。

## Colors

颜色来自温润纸张、赤陶与植物墨色的组合；亮色与暗色不是简单反色，而是两个使用场景。

### Primary
- **赤陶暖橙**：主行动、录音状态、重点英文斜体和当前练习的编辑标记。主按钮上使用深色文字以保持对比度。

### Secondary
- **鼠尾草绿**：预习句命中、成功连接和收藏以外的正向完成状态。它不用于普通装饰。

### Neutral
- **日间纸面**：全局学习背景。
- **深纸色**：今日话题、展开点拨与选中控件的柔和分区。
- **浓墨**：标题与主要文字。
- **暖灰**：次要说明，不用于隐藏关键操作。
- **纸边线**：列表、输入区和校样分区。
- **暖黑与米白**：通话背景与其主要文字。

**The 状态色纪律 Rule.** 橙色表示“现在可以做”，绿色表示“已经发生的好结果”；不要交换或泛化这两个语义。

## Typography

**Display Font:** Georgia，回退到 New York 与 Times New Roman。
**Body Font:** 系统无衬线栈，中文使用 PingFang SC。

衬线字体让英文表达像可朗读、可收藏的句子；系统字体让设置与反馈保持快速可扫读。英文可以使用斜体，中文标题不强制斜体。

### Hierarchy
- **Display**：今日主标题与复盘页大标题，紧凑行高，移动端不超过两行半。
- **Headline**：每日话题标题，允许自然换行，不使用省略号截断。
- **Title**：预习表达与地道改写，优先完整展示。
- **Body**：中文引导、隐私说明和复盘内容；长文保持适中行长。
- **Label**：难度、场景、状态、时间与元信息，功能文字不小于 11px。

**The 英文完整出声 Rule.** 英文例句和改写不用横向裁切或渐变遮罩藏起结尾；必要时换行。

## Layout

移动端使用 20px 页面内边距、单列阅读与底部固定主行动，底部内容预留足够空间避免遮挡。导航在 420px 以下隐藏装饰图标但保留文字。700px 起放宽间距；940px 起今日页成为左设置、右练习的双栏，左栏保持粘性。

通话层使用 `100dvh` 与四区纵向结构：顶部状态、可折叠预习胶囊、声音与转写、底部改写和通话控制。所有页面与通话控制纳入 iOS 安全区。列表可滚动，但页面不产生横向溢出。

## Elevation & Depth

纸面以细线和色调分层为主，卡片默认不使用大面积阴影。主行动按钮允许一处柔和的环境阴影以突出固定操作；暗色改写卡依赖表面与边线，而非彩色光晕。

### Shadow Vocabulary
- **主行动环境阴影**（`0 9px 22px rgba(151, 67, 35, .2)`）：只用于固定主按钮。
- **轻量选中阴影**（`0 2px 9px rgba(49, 36, 22, .08)`）：只用于分段控件的已选项。
- **危险操作隔离**（`0 7px 22px rgba(0,0,0,.28)`）：通话结束按钮使用中性阴影。

**The 纸面优先 Rule.** 边框与柔和阴影原则上二选一；不要为普通卡片叠加发光、玻璃和多层 elevation。

## Shapes

主要容器使用 12–16px 的轻圆角，主按钮为 14px。胶囊只用于场景筛选、预习句和小标签；头像式圆形只用于听句、设置与通话控制。球体的有机轮廓来自实时 Canvas 波形，不使用多边形遮罩模仿。

## Components

### Buttons
- **Primary**：赤陶底、浓墨文字、14px 圆角；主通话按钮包含麦克风、行动文案与箭头，最小高度 52px。
- **Secondary**：透明底与细边线，用于测试连接、次要行动。
- **Text / Ghost**：用于刷新、展开、朗读与清除；保留至少 42–44px 触控区域。
- **Danger**：结束通话独立于麦克风与扬声器控制，删除需要二次确认。

### Chips
- 场景选择使用胶囊边框；选中后以浅赤陶底和深赤陶文字表示。
- 通话预习胶囊命中后变绿并显示手绘风格一致的勾选 SVG。

### Cards / Containers
- 今日话题使用深纸色、1px 纸边线和底部短橙色标记。
- 预习列表以规则线分隔，不做一句一张的嵌套卡片。
- 地道改写卡在通话中从下方滑入，先显示原句，再显示更大的地道表达与中文点拨。

### Inputs / Fields
- 输入框使用近白底、细边线与 12px 圆角；焦点环使用低透明赤陶色。
- API Key 默认遮罩，可显隐；错误与成功提示紧邻操作且给出恢复方法。

### Navigation
- 今日与复盘用文字导航，当前项有深纸色底；设置保持独立圆形按钮。
- 导航不换行，窄屏优先省略装饰图标而不是压缩文字。

### Voice Orb
- Canvas 根据麦克风与 AI 输出音量调整半径、光晕和内部波形。
- 减少动态效果偏好下停止时间驱动的律动，仅保留低频音量反馈。
- 预习命中、改写与结束通话状态都必须有文字等价信息。

## Do's and Don'ts

### Do:
- **Do** 保留纸面与暖黑的场景切换，让学习工具与沉浸对话各有明确层级。
- **Do** 让改写不打断对话，并同时提供可读文字。
- **Do** 使用一致的描边 SVG 图标、明显焦点态和至少 42px 的触控目标。
- **Do** 在窄屏、较长英文和减少动态效果设置下检查完整内容。

### Don't:
- **Don't** 把首页变成等大的图标卡片矩阵或数据仪表盘。
- **Don't** 使用渐变文字、玻璃拟态、彩色边框光晕或装饰性技术字体。
- **Don't** 用纠错弹窗、评分或强制重复阻断表达心流。
- **Don't** 把 API Key 放入界面默认值、源码、图标或其他仓库资产。
