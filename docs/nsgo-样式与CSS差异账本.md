# NSGo 样式与 CSS 差异账本

> NSGo 的布局/样式语义**不是**浏览器 CSS——照抄 TS 样式时逐条对照本账本。
> **遇到新差异当场记一条**（AGENTS UI 经验 5）：差异只会越攒越多，账本是 5.6/5.7/5.8
> 照抄 TS 时的第一道防线。每条附「坑 → 修法 → 出处」。

## 布局（flex / 盒模型）

1. **`FlexShrink` 默认 0，CSS 相反**（CSS 默认 1）——「ordinary items do not shrink」。
   flex 行里想让某侧挤压换行（如 TS 里被挤成两行的日期），必须显式 `core.Shrink(1)`；
   `FlexGrow > 0` 的项自动 Shrink(1)。
   坑：弹窗确认块把行撑爆、溢出卡片（TS 会挤压信息侧）→ 信息块加 `Shrink(1)`。
   出处：`eab1361`（载入弹窗）。
2. **空 `View{}` 也吃 `Gap`**——0×0 的占位节点照样在 flex 里占一个 gap（6px 就把
   文字推偏几像素）。没内容就不挂节点（如按钮的空图标位）。
   出处：`eab1361`（导出/载入文字不居中）。
3. **`Padding: core.Pt()` 不是合法盒**——用 `core.Symmetric(y, x)` / `core.Edges{}` / `core.All(v)`。
4. **`FlexBasis` 是 `Length`**（`core.Pt(0)`），不是裸数字。
5. **「Absolute + 内容自适应 + Transform」= 零像素不出画**（不报错）。可靠结构 =
   显式盒（给死 Left/Top/Width/Height）+ 流内子。出处：P5.4 气泡排障（`docs/`无专文，
   见 MEMORY；护栏 `TestBubbleStyleConstants`）。
6. **Grid**：`GridTracks("1fr 1fr")` + `GridColumn: core.GridLines{Start: core.GridSpan(2)}`。
7. **换行**是 `Wrap: core.Wrap`；`FlexDirection` 没有 Display 值。
8. **常量名不是 CSS 术语**：交叉轴 `core.AlignStretch/AlignStart/AlignEnd/AlignCenter`
   （没有 AlignItemsEnd）、主轴 `core.JustifyStart/JustifyEnd/JustifyCenter/
   core.JustifySpaceBetween`（没有 JustifyFlexEnd）。

## 边框 / 颜色

9. **`BorderColor: 0` 不是透明**——是「用文字色」（按钮莫名带框）。透明要显式
   `core.RGBA(0xffffff, 0)`。出处：P5.3 工具条（`dcd98eb`）。
10. **`BorderWidth` 是单值全边**；按边给用 `Borders Edges`（没有 CSS 的
    border-top-width 系字段）。

## 文本

11. **文本节点自带颜色，不吃容器 `Color`**——每个 `core.Text` 显式给色（CSS 的
    color 继承在这里不存在）。出处：P5.4-1 小画文字（`9209505`）。
11b. **`core.Text` 只画字——背景/边框/内距/阴影不成盒**（挂 Style 里不报错、实机不出画）。
    CSS 在 `<p>` 上直接给背景是常态，在这里不行；胶囊/徽章/卡片一律
    **View 盒 + Text 流子**（toast 同款结构）。出处：启动页引导句（P5.5，实机截图证实）。
12. **行高 1 削 CJK 字面**（CSS `line-height:1` 不裁）：文本盒按主字体度量、CJK 回退
    字面 ≈1.2–1.4× 顶出盒外被裁。`tokens.TextStyle` 统一 1.5（原 1.3，P5.4-1 提）。
    出处：`a2b00bb`。
13. **文本框矮了整块不绘制**（不报错）：框高 ≥ 1.3× 字号是安全线，布局树里
    文本盒高 = 1× 字号 即可疑。
14. **CSS 的 `font-weight` 留白 = 400**——TS 里 `600` 都是显式声明；别把
    「没写 weight」当成 600。出处：P5.5-1 下拉文本字重对差（`832bd3f`）。

## 指针 / 交互

15. **`PointerEventsAuto(0)` = 「未设置」**，继续继承 none——接点击必须
    `core.PointerEventsOn`（用 Auto 整棵 UI 全聋、不报错）。出处：P5.3（`dcd98eb`）。
16. **无 CSS `:hover/:focus-visible/:active` 伪类**——是 `Style.Hover / FocusVisible /
    Active / Selected / Disabled` 状态字段（合并优先级引擎定）；outline 没有，
    焦点环用 `box-shadow` 环近似（`ParseBoxShadows("0 0 0 2px #94a3b8")`）。
17. **点击不给焦点**（CSS 相反）；键盘焦点语义走 `Ref.Focus/Focusable/OnKeyDown`。
    出处：P5.5-1 下拉键盘（`832bd3f`）。

## 滤镜 / 渲染

18. **backdrop blur 不跟圆角裁切**（圆角外漏白边）——覆盖层去毛玻璃是有意偏差；
    直角全屏 backdrop（弹窗）可以安全用 `BackdropFilters: []core.Filter{core.Blur(2)}`。
    出处：P5.4-1（`9209505`）。
19. `core.SVG` 不是 Node——包 `core.SVGView{SVG: ...}` 再挂树。
20. `Opacity` 用 `core.Alpha(0.35)`；`Height/Width` 是 `Length`（`core.Pt`）。
21. **`CornerRadius` 与 `CornerRadii` 并存有回退**：`CornerRadii` **全零 = 视为未设置**，
    回退 `CornerRadius`（四角同值）——分角样式（首尾圆、中间方）必须显式
    `CornerRadius = 0`，否则全角盖住分角、中间段四角全圆（坞钮实机抓包，
    dockStrip 重构时看图脑补没逐角核对，被用户当场抓住）。出处：P5.6。
22. **`TransitionProperty` 没有 TextColor 档**（只有 Opacity/Background/Transform/
    Border/Shadow/Layout）——CSS `transition: color .15s`（.home_stat-link 等
    文字色过渡）无法表达，不移植。出处：5.7-2。
23. **一个 `Transition` 只有一个 `Duration`**——CSS 混合时长（.start_card：
    background/border/shadow .15s + transform .12s）只能取主速（transform
    0.12→0.15）。出处：5.7-2。
24. **永续动画不能建在会重建的子树里**——CSS 动画挂在常驻元素上相位连续；
    NSGo 的 `core.Motion` 建在 Dynamic 子树时每次重建都从头播（相位跳变、
    一顿一顿）。Motion 要建在长命作用域（NewHud/函数体层），子树只绑
    `Style.Animated`。出处：5.7-2（锤子抡动/采集呼吸）。
25. **hover 过渡去动画（有意偏差）**——TS `transition: background .15s ease` 在
    NSGo 实机的观感是拖尾 + 闪烁（过渡起手差一拍、且文本色不在过渡属性里
    深浅错拍；横扫按钮排实测「不跟鼠标」）。hover/按压一律瞬切；只保留
    功能性过渡（箭头开合旋转、进度条生长）。出处：5.7-2 实机反馈。

## 相邻坑（非 CSS 但同路撞到）

- **`Signal[T]` 要 comparable**：切片/映射先用指针包一层（`siteProgressSet` 同款）。
- **`core.Style` 无 `Label/Children`**：Label 在 `core.View`；读屏名要跟语言重建用 `LabelFunc`。
- **大块 UI 别挂慢状态大 Dynamic**：慢表每帧变 → 整树重挂 → 文字重绘故障
  （见 MEMORY「慢树重建」条）。快慢信号分家是定案。
- **RAF 帧循环要显示帧、喂时间有讲究**：见 `docs/p5.5-TestHudFlow出生红排查记录.md` §5 速查表。
- **`app.Press` 两环境语义不同**：headless 直派 handler、target 真点元素中心
  （被遮挡就点不到）——测「点外面关闭」用 `PressAt` 按角落。

## 26. 弹层锚定位：absolute「top:100%+6」无对应，流内挂法替代（5.8-1）
- **坑**：TS `.home_goal-popups` 是 `position: absolute; top: calc(100% + 6px); right: 0`——相对**定位祖先**（.home_topright）伸出来、不占流（面板 400px 高也不推兄弟栏）。NSGo 无百分比定位（Top 是绝对点值），父盒高度动态（pill 随愿望行长高），显式盒锚（bubbleAnchorStyle 手法）需要预知 pill 底边 y。
- **修法**：弹层流内挂在 pill 下方（Margin.Top 6 + 列 AlignEnd 右对齐）。生产环境（右列 PopulationBar+GoalBar 无 DebugBar）与 TS 几何等价；开发档 DebugBar 被推下而非被盖（TS 是挂在整列底边下、z 抬盖住）——仅 DEV 差异，记有意偏差。
- **出处**：`.home_goal-popups`（app.css 342）↔ `goalbar.go` GoalBar 开合分支；抬栏语义照 TS（`z-index: calc(var(--z-dock) + 1)` = 31）。

## 27. `Dynamic` 重建出的子树，`PointerEvents` 继承**不会重算** → 装饰层绝不能铺全屏（2026-12-13）
- **现象**：建造中（工地头顶进度环显示）点地图格完全无反应，建完恢复；`input: down` 日志一条都没有（事件没进画布 handler）；把进度层隐藏即恢复。
- **根因**：进度层是个 `Position: absolute` 全屏盒 + `PointerEvents: core.PointerEventsNone`。但 `core.updatePointerEvents()` 只在 `t.pointersMoved` 时跑（由 style diff / mount 路径置位），**Dynamic 每次重建产生的新子树，其 props 继承计算不会重跑**——那个全屏 native view 的 `props.PointerEvents` 停在 `Auto`。
- **为什么 press 日志为空**：地图点击走 `OnMouseDown`（鼠标事件），macOS 原生 `hitTest:`（`internal/platform/macos/macos.go`）按 **native view 的 props** 判定，命中那个 Auto 全屏 view → 事件落到没挂 handler 的 view 上 → 丢掉。core 的 `hit`（press 用）根本不会被调用，所以按 press 模型加的所有探针都是 0 条。
- **修法**：装饰层不要建"全屏容器"——**每个元件一枚自带小盒的绝对定位锚**（如 44×44），最坏只吃掉元件自己那块。即使 `PointerEvents` 失效，影响面也限于元件本身。
- **排查手法**：给 `core.hitWith` 和 `nsgotest.viewAt` 打日志到文件（testhost 会吞 stderr，别用 `fmt.Fprintf(os.Stderr)`），看 `pe=` 值；`nsgotest.PressAt` 走的是**近似实现**（`viewAt`），会与生产 hit 结论不同，验证要紧的问题得走真路径。
- **出处**：`siteprogress.go` ↔ `buildprogress.go`（2026-12-13 点击拦截案）。

## 28. 长文本折行：NoWrap 样式继承 + 列内居中子项按 max-content 量宽（2026-12-16）
- **坑**：贸易坞科技卡 / 建造卡简介横向叠字、越出卡片（P8.2 #27 真窗口截图抓到）。`buildBlurbText` 原来复用 `mutedIconText`（带 `WhiteSpaceNoWrap`）；去掉 NoWrap 后，flex 列 `align-items:center` 的子项仍按 max-content 量宽不折行，桌面宽度下文字被卡片宽裁掉。
- **修法**：长文本显式 `WhiteSpace = core.WhiteSpaceNormal` + `Width = core.Pct(100)`（占满父内容宽，在盒内居中折行）；卡片按钮保留 `FlexGrow:1 / FlexShrink:1 / FlexBasis:0`（TS `flex:1 1 0`）。短标签用的 `mutedIconText` 不要拿来当多行简介样式。
- **出处**：`builddock.go` `buildBlurbText` / `tradedock.go` `tradeTechItemStyle` ↔ TS `.home_build-item-blurb`（app.css 1450）/ `.home_trade-tech-item`（2928）；`cmd/v048_shots_test.go` TradeDock 截图。

