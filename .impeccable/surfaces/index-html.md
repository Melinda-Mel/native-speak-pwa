---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["css/styles.css","js/app.js"]
---

# Cadence 主学习界面

- Scope：`index.html` 的今日练习、预习、实时通话、复盘与设置完整流程。
- Visitor mode：Operate。
- Audience / job：中文母语的 B1–C1 学习者，在手机上用短时间完成一次不被纠错打断的地道口语练习。
- Primary action：预习少量表达后开始实时通话；通话中查看改写，结束后收藏和回听。
- Constraints：无构建步骤、GitHub Pages、iOS Safari 安全区、无 Key 可用、凭据不入库、触控与减少动态效果支持。
- Unattended decision：任务规格已明确界面、交互与视觉；根据 worker 与 auto 模式约束，不等待额外设计选择。

## Direction contract

THESIS: 一张正在被老师轻声批注的口语校样，而不是数据仪表盘；今日话题是大标题，预习句是可圈选的纸条，纠错误入页边但不切断对话。拒绝图标卡片矩阵和泛化 AI 落地页。

OWN-WORLD: `#FAF7F2` 纸面、细褐灰规则线、Georgia 英文标题、赤陶色仅用于行动与录音、鼠尾草绿仅用于掌握状态；纸片以 12–16px 小圆角和单一柔和纵深呈现。通话时纸面翻成 `#151412` 暖黑，真实音频驱动一枚有横向波形刻痕的暖光球。

STORY: 学习者先看到可立即开口的话题，再调整难度和场景、预习 6–8 句；主按钮明确进入通话。通话保持“预习—呼吸球—改写流”的纵向顺序，结束后自动进入可回放的复盘条目。

FIRST VIEWPORT: 390×844 下，顶部是字标和设置按钮，其下为一句双行衬线主标题与难度/场景横向选择；今日话题占视觉中心，含英文标题、中文引导与开场白预览；预习列表露出前几句并明确展开，底部固定暖橙“开始实时通话”。无 Key 时用可关闭的细横幅引导设置，不阻断离线话题。

FORM: 七个候选中的第六个“编辑的口语校样台”（前五个依次为语言手账、呼吸球剧场、活页短语卡、模拟录音台、信纸对话）；seed `9056ef08`。保留候选方向中逐条持久命中的状态纪律、全屏通话沉浸感、危险操作隔离与真实数据驱动动态，不借用其他世界的配色或装饰。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
