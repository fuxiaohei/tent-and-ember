# bake-icons：P5.1 图标烘焙

TS `src/ui/icons.tsx`（24×24 线性图标 66 枚）+ `src/ui/buildMarks.tsx`（48×48 建筑图 10 张）
+ `src/ui/iconCatalog.ts`（四档分桶）→ Go 源码 `internal/ui/icons/svgdata_gen.go`。

## 用法

```sh
npm install
npm run bake            # 默认读上两级 ../tiny-town（v0.4.0 冻结拷贝）
TINY_TOWN_TS_ROOT=/path/to/tiny-town npm run bake   # 覆盖 TS 参考仓
node bake.mjs /tmp/svgdata_gen.go                   # 自定义输出（试烘不写正式产物）
```

## 烘焙口径

图标是**纯静态 JSX**（只有 type 导入、无响应式原语），不走浏览器渲染：

1. esbuild 按 classic JSX 变换成 `__h(...)` 调用树（harness 在 bake.mjs 里）；
2. 组件当普通函数调用（props 平凡对象），序列化成 SVG 文档字符串——TS 的 JSX
   与输出 SVG **逐属性同源**，没有二次创作；
3. 唯二手笔：根 `<svg>` 去掉 `width`/`height`（尺寸由 Go 侧 Style 给）+ 补 `xmlns`。

自检在烘焙时跑：分桶与图标集必须正好相等（TS `test/ui/iconCatalog.test.ts` 的镜像），
SVG 字符串不得含反引号（Go raw string 装不下）。

## 产物

- `internal/ui/icons/svgdata_gen.go`：`iconDocs` / `markDocs` / `catalogGroups` 三张表；
- `out/icons-sheet.html` + `out/icons-ts.png`：TS 侧对照表（带标签，系统 Chrome 截图），
  与 Go 侧 `TestIconSheet` 的 `out/icons-go.png` 逐格目检对照（烘焙正确性的验收）。

## 何时重烘

参考仓升级（`tiny-town/` 换版本）或 TS 侧图标改动时。重烘后跑
`go test ./internal/ui/icons/ -run TestIconSheet` 并与 `out/icons-ts.png` 目检。
