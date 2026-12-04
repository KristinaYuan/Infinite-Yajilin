# Quiet Wonder · 静谧奇想

> A little wonder, a lot of clarity.  
> 像一本可以交互的书，也像一个值得信赖的私人工作台。

**Personal Web Design System / v1.0**  
适用范围：个人工具、谜题游戏、学习应用、知识库、创意项目、研究展示、数据工作台及个人网站。

本文档是跨项目的设计基线，而非固定页面模板。项目可以拥有自己的主题、主色与叙事意象，但共享同一套视觉语法、交互原则和品质标准。

## 01 · Design philosophy / 设计哲学

**Editorial × Soft Minimalism × Subtle Whimsy**

- **Editorial：** 像独立杂志、精装书或手记，有明确的阅读节奏、克制的排版、精心组织的信息，而非模板化 SaaS 首页。
- **Soft Minimalism：** 温和、清透、留有余白；不追求冷冰冰的纯白极简，也不通过大量阴影制造层次。
- **Subtle Whimsy：** 允许一点童话、谜题、星图、花草、时钟或手绘细节；奇想应成为项目的个性，而非界面的噪声。
- **Functional Precision：** 再诗意的界面也必须清楚、好用、稳定。核心操作不应依赖猜测或隐喻。

希望用户感到：安静、自由、聪明、被尊重，愿意多停留一会儿。

**优先级：** 可用性与无障碍 > 信息层级 > 一致性 > 项目个性 > 装饰。形式服务功能，但功能并不排斥美感。

### Avoid / 反面清单

拒绝默认的紫蓝霓虹渐变 + 黑色背景 + 发光卡片组合；拒绝大型空洞 Hero、满屏圆角卡片、每项功能配一个巨大的图标、毫无必要的统计数字、重复的 CTA、胶囊按钮泛滥、默认 emoji 图标、过度毛玻璃，以及为了显得“高级”而采用的过浅文字与过小字号。除非项目确有需要，不使用后台管理系统式的厚重侧边栏或营销落地页式布局。

## 02 · Color / 色彩系统

默认主题为 **Lavender & Parchment（淡紫与书页）**。以偏暖的纸白为底色、带灰度的蓝紫为主色、少量暖色作为点睛。避免直接使用纯白、纯黑和高饱和紫色作为大面积背景。

| Semantic token | Light | Dark | 用途 |
|---|---|---|---|
| `--bg` | `#F8F5ED` | `#1D1C24` | 页面底色 |
| `--surface` | `#FFFCF6` | `#262530` | 内容面板 |
| `--surface-raised` | `#FFFFFF` | `#302E3B` | 浮层、弹窗 |
| `--text` | `#292635` | `#ECE8F3` | 正文、主标题 |
| `--text-muted` | `#605B6C` | `#B7B1C5` | 次要正文、说明 |
| `--text-subtle` | `#716B7C` | `#A29BAF` | 辅助信息 |
| `--border` | `#DED9E4` | `#423E4D` | 装饰边框、分隔线 |
| `--control-border` | `#8B839B` | `#8D85A1` | 需要明确边界的交互控件 |
| `--accent` | `#66529A` | `#C4B3F5` | 链接、强调、焦点 |
| `--accent-hover` | `#51417F` | `#D6C9FF` | 交互悬停 |
| `--on-accent` | `#FFFFFF` | `#242033` | 主按钮上的文字 |
| `--accent-soft` | `#EDE7F7` | `#3B3250` | 选中区域、轻强调 |
| `--warm-soft` | `#F3E8CE` | `#44392A` | 书签、便签、轻装饰 |
| `--success` | `#386B54` | `#9CCDAE` | 完成、正确 |
| `--warning` | `#8A5727` | `#F0C384` | 提醒、警告 |
| `--danger` | `#A33E50` | `#F3A1AD` | 错误、删除 |

配色约束：页面中约 75–85% 为中性色，10–20% 为低饱和辅助色，鲜明强调色不超过 5–10%。该比例是视觉参考，不是硬性面积限制。状态色仅用于具有相应语义的信息。对比度以 WCAG AA 为目标：普通正文 ≥ 4.5:1，大字及必要的非文字控件边界 ≥ 3:1；不能仅凭颜色区分对错或选中状态。

### Optional project palettes / 项目主题变体

主题变体只替换主色、柔和背景色及有限装饰，仍沿用语义 token，且必须重新核验浅色/深色对比度。以下为浅色模式的灵感色，不是可以无条件用于文字的颜色。

| Theme | Accent | Soft | 适用气质 |
|---|---|---|---|
| Lavender & Parchment | `#66529A` | `#EDE7F7` | 默认；阅读、写作、私人工作台 |
| Blue Hour | `#496B91` | `#E3EBF5` | 谜题、逻辑、学习、技术工具 |
| Moss & Ink | `#456B5D` | `#E4EDE5` | 知识库、语言学习、自然主题 |
| Rosewood | `#945B70` | `#F4E4EA` | 日记、文学、情感记录 |
| Amber Library | `#946D36` | `#F4E9D4` | 档案、书架、历史、暖色主题 |

深色模式不是简单反色：背景偏暖的墨紫灰，弱化阴影，以边框和明度区分层次，色彩保持柔和但文字清晰。默认跟随系统，支持 Light / Dark / System 手动切换，并持久化用户选择。谜题等具有独立功能色的区域可以使用专用 token。

## 03 · Typography / 字体与排版

标题可以有文学气质，正文必须便于长期阅读，交互控件以易读为先。一般最多使用两套字体角色（衬线 + 无衬线），代码另用等宽字体。中文与英文允许分别设置合适的 fallback；不可强制联网加载字体。

```css
:root {
  --font-display: "Fraunces", "Noto Serif SC", "Songti SC", Georgia, serif;
  --font-body: "Inter", "Noto Sans SC", "PingFang SC", system-ui, sans-serif;
  --font-reading: "Lora", "Noto Serif SC", "Songti SC", Georgia, serif;
  --font-mono: "JetBrains Mono", "SFMono-Regular", Consolas, monospace;
}
```

- 页面标题：32–42px（移动端 26–32px），字重 500–600；优先衬线。工具/高密度界面可以使用 24–30px 无衬线标题。
- 章节标题：20–26px，字重 500–600；正文 15–16px，行高 1.6–1.75；长文 16–18px，行高 1.75–1.9。
- 标签及次要信息：13–14px；仅非关键元数据可降至 12px。按钮通常 14–15px。
- 英文标题可使用轻微负字距；中文避免夸张拉开字距。正文左对齐，不强制两端对齐；适当控制行宽，长文英文约 60–75 字符，中文约 30–38 字符。
- 使用 `font-variant-numeric: tabular-nums` 处理计时器、比分、数表与变化的数字。中文标点、公式、代码的换行需要单独考虑。
- 英文小栏目名、斜体旁注或罗马数字可以成为 editorial 点缀，不应被用于取代清晰的功能标签。

## 04 · Layout / 布局与空间

使用 4px 基础节奏，主要间距采用 8 / 12 / 16 / 24 / 32 / 48 / 64px。视觉分组优先依靠间距与细分隔线，其次才是背景块和卡片。

- 页眉：轻量、紧凑、尽量不遮挡内容；logo/项目名左侧，少量主导航与设置右侧。工具页直接进入任务，不必出现 Hero。
- 桌面常规内容最大宽度 1120–1280px；长文 680–760px；宽屏数据和谜题按需使用更多空间，不为留白牺牲可操作面积。
- 桌面外边距 32–48px；平板 24px；手机 16–20px。响应式重排依据内容真实宽度，而不是机械缩小所有元素。
- 常规卡片圆角 12px，小控件 8px，浮层 16px。圆形只用于头像、独立图标按钮、计时器等有实际理由的元素；胶囊适合筛选标签或分段控件，不是万能形状。
- 面板使用 1px 边框，阴影只用于真正悬浮于页面之上的元素。不要给每个静态模块加阴影。
- 每屏有一个主要视觉焦点；主操作明确，次级操作降权。紧凑工具页面的操作栏保持清晰，不堆满不必要的栏目标题。
- 移动端可将辅助区域移入抽屉或底部面板，但核心功能必须保留；避免页面横向滚动，确有需要的表格或图形区域可以独立滚动。

### Layout archetypes / 页面原型

| 类型 | 主布局 | 优先考虑 |
|---|---|---|
| Puzzle / Interactive | 中央盘面 + 右侧或下方工具区 | 盘面大小、响应速度、专注模式、可撤销 |
| Notebook / Reading | 窄正文 + 可折叠边栏/页边批注 | 阅读节奏、搜索、批注、内容层级 |
| Utility / Productivity | 顶部轻导航 + 单一工作区 | 输入与输出明确、少步骤、键盘效率 |
| Learning / Explorer | 主题地图或课程索引 + 内容区 | 探索感、进度反馈、随时返回 |
| Research / Dashboard | 清晰网格、数据和图形主导 | 对齐、准确性、紧凑度、可追溯性 |
| Portfolio / Creative | 不对称 editorial 栅格 + 作品叙事 | 有节制的留白、作品本身、内容可信度 |

不要让不同类型的页面为了共享设计系统而长得完全一样。

## 05 · Components / 组件规范

| 组件 | 建议表现 |
|---|---|
| Primary button | 实心主色，文字清晰，轻圆角；每个任务区域最多一个显著主按钮 |
| Secondary button | 中性背景或描边，无需显著阴影；危险操作有明确文字和语义色 |
| Tertiary / link | 文本式，适合低频动作；链接应有颜色之外的可辨识线索 |
| Input / select | 清晰边界、独立标签、必要的说明和错误文案；占位符不代替标签 |
| Card | 仅在存在独立内容分组时使用；允许纯文本、边框、背景等不同权重 |
| Tabs / segmented | 适用于同层级视图或互斥选项；不嵌套多层分段导航 |
| Tooltip | 辅助解释图标与快捷键；重要信息不能仅靠悬停获得 |
| Modal / drawer | 仅用于真正需要聚焦或临时操作的场景；支持 Esc、焦点管理与回到触发点 |
| Toast | 短暂操作反馈，不遮挡主要内容；关键错误应有持续可见的提示 |
| Table / chart | 轻分隔、可读标注、数字对齐，必要时用符号/线型区分数据，不滥用彩虹色 |
| Empty state | 1 句具体说明 + 可用的下一步；允许小幅项目专属插画，不必大型宣传页 |
| Sticky note | 暖色纸面、轻微边框或软阴影；适合批注，不能成为所有信息的容器 |

图标首选统一的细线风格（如 Lucide），16/18/20px 为常用尺寸；emoji 可作为具有语义的作品内容、项目个性或谜题元素，而不作为系统按钮的默认方案。交互图标按钮提供可访问名称；含义不明显的按钮使用文字或文字+图标。支持键盘操作的网页必须呈现可见的 `:focus-visible` 样式。

## 06 · Motion & Interaction / 动效与交互

动效应像翻页、落笔或轻轻推开一扇门，而不是展示框架能力。

- 常规悬停 120–160ms，切换/展开 180–240ms，浮层进入 200–280ms。优先 opacity、短距离位移、颜色变化；避免无意义的弹跳和连续缩放。
- 动效不能延迟主要任务，不用长动画掩盖加载。遵循 `prefers-reduced-motion`，减少非必要位移、循环和视差。
- 点击、拖动、键盘操作必须及时反馈。选择态、hover、focus、disabled、loading、error 明确区分；触屏不能依赖 hover。
- 将用户正在操作的内容视为珍贵资产。合理的项目默认提供自动保存、恢复、撤销/重做；清空、覆盖或不可逆动作需要确认或可撤回。失败时不应丢失输入。
- 长任务使用真实进度（能够获知时）或诚实的加载状态；不要伪造进度、空转百分比或假数据。
- 快捷键只在合理上下文中生效，不劫持文本输入和浏览器常用快捷键。移动触控区域尽量达到 44×44px，至少满足适用无障碍要求；相邻盘面单元等密集界面需要另行设计可用的交互方式。

## 07 · A little wonder / 奇想细节

每个项目允许拥有 **一个主要意象**，并选择一至两个轻量表达方式。例如：

- 谜题：方格、铅笔标记、蓝墨水、星图或细微的解题仪式感。
- 阅读与笔记：页边旁注、纸张、书签、章节编号。
- 语言学习：探索地图、手绘小路、图鉴和印章。
- 时间或选择工具：钟表、分岔小径、月相、抽屉和信件。
- 科研项目：精细线稿、网格、图例、简洁的实验记录感。

意象可以进入 logo、空状态、欢迎语、结果页面或少量微动效，不应该进入每个按钮和每张卡片。插画风格倾向细线稿、轻水彩、手绘或纸感；背景纹理只在不影响阅读、性能和交互的前提下使用。Neumorphism 只可作为局部触感（如非关键装饰或带明确边界的单个控件），不能替代清晰的控件边界。

## 08 · Voice & Copy / 文案

简洁、友好、准确，略带诗意，但不故作神秘。功能标签优先使用标准且可搜索的术语。允许项目拥有自己的英文名称、简短副标题及可选中英文切换；默认界面语言尊重项目需求，不强制所有标签双语并列。

| 场景 | 推荐 | 避免 |
|---|---|---|
| 开始谜题 | 新谜题 / New puzzle | 踏入命运的迷宫（作为唯一按钮名） |
| 暂无记录 | 还没有记录。写下第一条吧。 | 欢迎开启你的无限可能！ |
| 保存成功 | 已保存 | 太棒了！你又完成了惊人的一步！ |
| 加载 | 正在生成谜题… | 魔法正在降临…（无法知道在做什么） |
| 错误 | 生成失败。请重试，或选择其他盘面大小。 | Oops! Something went wrong. |

可以在不干扰任务的副标题、空状态、完成页留一点幽默、文学感或项目彩蛋。克制使用感叹号、营销用语和拟人化提示。

## 09 · Implementation baseline / CSS 基线

下列 token 是默认主题可直接使用的起点；不要求项目采用特定框架。若已有成熟的设计系统，映射其变量而非重写所有组件。

```css
:root {
  color-scheme: light;
  --bg: #f8f5ed; --surface: #fffcf6; --surface-raised: #ffffff;
  --text: #292635; --text-muted: #605b6c; --text-subtle: #716b7c;
  --border: #ded9e4; --control-border: #8b839b;
  --accent: #66529a; --accent-hover: #51417f; --on-accent: #ffffff;
  --accent-soft: #ede7f7; --warm-soft: #f3e8ce;
  --success: #386b54; --warning: #8a5727; --danger: #a33e50;
  --font-display: "Fraunces", "Noto Serif SC", "Songti SC", Georgia, serif;
  --font-body: "Inter", "Noto Sans SC", "PingFang SC", system-ui, sans-serif;
  --font-reading: "Lora", "Noto Serif SC", "Songti SC", Georgia, serif;
  --font-mono: "JetBrains Mono", "SFMono-Regular", Consolas, monospace;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-6: 24px; --space-8: 32px; --space-12: 48px; --space-16: 64px;
  --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px;
  --shadow-float: 0 8px 28px rgba(41, 38, 53, .10);
  --duration-fast: 150ms; --duration-normal: 220ms;
  --ease-out: cubic-bezier(.2, .7, .2, 1);
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #1d1c24; --surface: #262530; --surface-raised: #302e3b;
  --text: #ece8f3; --text-muted: #b7b1c5; --text-subtle: #a29baf;
  --border: #423e4d; --control-border: #8d85a1;
  --accent: #c4b3f5; --accent-hover: #d6c9ff; --on-accent: #242033;
  --accent-soft: #3b3250; --warm-soft: #44392a;
  --success: #9ccdae; --warning: #f0c384; --danger: #f3a1ad;
  --shadow-float: 0 8px 28px rgba(0, 0, 0, .26);
}
body {
  margin: 0; background: var(--bg); color: var(--text);
  font: 400 16px/1.65 var(--font-body);
}
:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) {
  :root { --duration-fast: 0ms; --duration-normal: 0ms; }
  html { scroll-behavior: auto; }
}
```

实现时在首次绘制前根据已保存的 Light/Dark/System 偏好设置根元素 `data-theme`，System 模式监听 `matchMedia('(prefers-color-scheme: dark)')` 的变化。若使用 SSR，避免 hydration 错误及主题闪烁。所有项目组件使用语义 token；禁止将主色随意硬编码在多个组件中。SVG、插画、代码高亮、盘面和第三方控件均须考虑双主题适配。

## 10 · Agent instructions / 交给 Coding Agent 的工作指令

当此文档作为项目约束使用时：

1. 先识别项目的核心用户任务、信息密度、最常见的操作路径，以及适合的页面原型。再选择一个主题变体和一个项目意象（默认 Lavender & Parchment；意象非必需）。
2. 优先遵循现有功能、项目技术栈、明确的用户需求。不要为了视觉改造破坏功能、擅自扩充产品范围、添加不必要的依赖，或强迫所有项目使用相同的页面布局。
3. 建立/复用语义化 CSS token 与组件；确保真实内容而非仅空壳 UI 决定布局。所有可见控件必须有实际功能，不允许假按钮、虚假进度、伪造统计数据或无必要的占位功能。
4. 实现常见状态与响应式布局；只有项目需求适用时才加入自动保存、历史、主题切换、快捷键等功能，不为了 checklist 加功能。Light/Dark 是个人网页的默认偏好，但特定项目可以明确豁免。
5. 在可能的情况下运行项目，并检查至少桌面和移动端、浅色和深色、空状态和真实数据状态、键盘与触控操作。无法运行或验证时，明确说明。对于已有项目，记录涉及功能或数据的任何不兼容变化。
6. 最终简要说明设计决策、实际完成的功能、测试范围及尚未验证的部分。保持界面的个性，不要将本规范当作一套机械套用的模板。

### Acceptance checklist / 验收

- [ ] 第一次打开网页即可理解它的用途，并找到核心操作。
- [ ] 界面有自己的项目身份，但不会因装饰影响任务；不是通用 AI 模板脸。
- [ ] 页面结构、文字层级、间距、圆角和交互状态一致。
- [ ] 文本及交互控件对比度通过检查；支持键盘导航和减少动效偏好。
- [ ] 浅色/深色和窄屏布局均可正常使用（除非已明确排除）。
- [ ] 功能真实可用，重要输入和进度不会意外丢失。
- [ ] 没有重叠、截断、无意的横向滚动、不可达操作或明显的布局跳动。
- [ ] 色彩、图标、装饰与文案不抢夺核心任务的注意力。

---

*Every project may be a different room. Let them feel like they belong to the same house.*

每个项目可以是一间不同的房间，但它们应当属于同一座房子。
