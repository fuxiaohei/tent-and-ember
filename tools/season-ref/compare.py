#!/usr/bin/env python3
"""P3.3 换季截图对照：Go（`spike/season/out/<name>.png`）vs TS 参考（`spike/season/ref/<name>.png`）。

**基线两边都是关抗锯齿、按 1× 画的**（为了无头逐像素可比）——这里的截图有锯齿是正常的，不代表实际画面；
抗锯齿 / 分辨率的影响看 `aa_matrix.py`。

口径按计划的 G2：先做 1px（3×3）模糊，再数「任一通道差 > 4/255」的像素占比，≤ 2% 算过；
未模糊的原始统计一并报出来，方便看差异集中在哪（边缘抗锯齿 / 顶点色 / 影）。
另报「平坦区域」（两边 3×3 邻域都无变化的像素）的统计：边缘光栅化差异不算，只看颜色本身。

TS 参考截图入库（`spike/season/ref/`），没有 TS 仓也能跑对照；要重生成参考图：
`node tools/season-ref/serve.mjs` 后用浏览器打开 `http://127.0.0.1:5199/season-ref.html`。

用法：`python3 tools/season-ref/compare.py [outdir]`，缺省 `spike/season/out`；
加 `--sheet <path>` 另存一张「Go | TS | 差值×8」的总览图。
outdir 里的截图是实机 2× Retina 时按面积平均缩回 1× 再比。
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

THRESHOLD = 4  # /255
LIMIT = 0.02  # G2：模糊后超阈像素 ≤ 2%


def load(path: pathlib.Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.int16)


def blur(arr: np.ndarray) -> np.ndarray:
    blurred = Image.fromarray(arr.astype(np.uint8)).filter(ImageFilter.BoxBlur(1))
    return np.asarray(blurred, dtype=np.int16)


def flat_mask(arr: np.ndarray) -> np.ndarray:
    """3×3 邻域内各通道极差 ≤ 1 的像素：平坦区域（地面 / 树身内部），边缘像素不算。"""
    # 边缘用复制填充（不用 np.roll：环绕会把对面边缘的噪声卷进来）
    padded = np.pad(arr, ((1, 1), (1, 1), (0, 0)), mode="edge")
    low, high = arr.copy(), arr.copy()
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            shifted = padded[dy:dy + arr.shape[0], dx:dx + arr.shape[1]]
            low = np.minimum(low, shifted)
            high = np.maximum(high, shifted)
    return (high - low).max(axis=2) <= 1


CORNER = 14  # 实机窗口的圆角半径（点）：截图里这几个角是窗口 chrome，不是场景


def fit(go: np.ndarray, ts: np.ndarray) -> tuple[np.ndarray, str]:
    """实机 Retina 2× 截图按面积平均缩回参考图的尺寸；返回缩后的图与备注（1× 对 1× 时备注为空）。

    缩回后把四个圆角抹成参考图的颜色：那几个角拍到的是窗口 chrome（macOS 圆角外是黑），
    不是场景。只抹「角尖是纯黑、而参考图同处是亮」的角。"""
    note = ""
    if go.shape[0] == ts.shape[0] * 2 and go.shape[1] == ts.shape[1] * 2:
        raw = go
        go = raw.reshape(ts.shape[0], 2, ts.shape[1], 2, 3).mean(axis=(1, 3)).round().astype(np.int16)
        h, w = ts.shape[:2]
        patched = 0
        for y0, y1, ry in ((0, CORNER, 0), (h - CORNER, h, raw.shape[0] - 1)):
            for x0, x1, rx in ((0, CORNER, 0), (w - CORNER, w, raw.shape[1] - 1)):
                if raw[ry, rx].sum() < 24 and ts[y0 if y0 == 0 else h - 1, x0 if x0 == 0 else w - 1].sum() > 600:
                    go[y0:y1, x0:x1] = ts[y0:y1, x0:x1]
                    patched += (y1 - y0) * (x1 - x0)
        note = "（2× 缩回，边缘相当于 4x SSAA）"
        if patched:
            note += f"（圆角补丁 {patched}px 用 TS 像素替换，只缩不放差异）"
    return go, note


def stats(a: np.ndarray, b: np.ndarray, mask: np.ndarray | None = None) -> dict:
    diff = np.abs(a - b)
    if mask is not None:
        diff = diff[mask]
    if diff.size == 0:
        return {"over": 0.0, "mean": 0.0, "max": 0, "share": 0.0}
    worst = diff.max(axis=2) if diff.ndim == 3 else diff.max(axis=1)  # 掩膜展平后仍是逐像素
    return {
        "over": float((worst > THRESHOLD).mean()),
        "mean": float(diff.mean()),
        "max": int(diff.max()),
        "share": float(mask.mean()) if mask is not None else 1.0,
    }


def main() -> int:
    args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    sheet_path = None
    if "--sheet" in sys.argv:
        sheet_path = pathlib.Path(sys.argv[sys.argv.index("--sheet") + 1])
        args = [arg for arg in args if arg != str(sheet_path)]
    out = pathlib.Path(args[0] if args else "spike/season/out")
    repo = out.resolve()
    while not (repo / "go.work").exists() and repo != repo.parent:  # 向上找仓库根
        repo = repo.parent
    ref = repo / "spike" / "season" / "ref"
    spec = json.loads((repo / "spike" / "season" / "scene.json").read_text())

    rows = []
    ok = True

    def report(label: str, go: np.ndarray, ts: np.ndarray) -> bool:
        raw = stats(go, ts)
        soft = stats(blur(go), blur(ts))
        # 平坦区域（两边 3×3 邻域都无变化）：边缘光栅化差异不算，只看颜色本身
        inner = stats(go, ts, flat_mask(go) & flat_mask(ts))
        passed = soft["over"] <= LIMIT
        print(
            f"{label:30s} 模糊后 >{THRESHOLD}/255: {soft['over'] * 100:6.3f}%  "
            f"（原始 {raw['over'] * 100:6.3f}% · 平均差 {raw['mean']:.3f} · 最大差 {raw['max']}）"
            f"  {'过' if passed else '不过'}"
        )
        print(
            f"{'':30s} 平坦区域占 {inner['share'] * 100:5.1f}%："
            f">{THRESHOLD}/255 {inner['over'] * 100:6.3f}% · 平均差 {inner['mean']:.3f} · 最大差 {inner['max']}"
        )
        return passed

    for shot in spec["shots"]:
        name = shot["name"]
        ts = load(ref / f"{name}.png")
        go, note = fit(load(out / f"{name}.png"), ts)
        if go.shape != ts.shape:
            print(f"{name}: 尺寸不一致 {go.shape} vs {ts.shape}")
            ok = False
            continue
        ok = report(name + note, go, ts) and ok
        rows.append((name, go, ts))
        direct = out / f"direct-{name}.png"
        if direct.exists():  # 对照组：片元里编码、直接画到画布（透明层在 gamma 空间混合）
            report("  └ direct（gamma 空间混合）", fit(load(direct), ts)[0], ts)

    if sheet_path is not None and rows:
        scale = 0.5
        tiles = []
        for name, go, ts, *_ in rows:
            diff = np.clip(np.abs(go - ts) * 8, 0, 255).astype(np.uint8)
            strip = np.concatenate([go.astype(np.uint8), ts.astype(np.uint8), diff], axis=1)
            image = Image.fromarray(strip, "RGB")
            image = image.resize((int(image.width * scale), int(image.height * scale)), Image.LANCZOS)
            tiles.append(image)
        sheet = Image.new("RGB", (tiles[0].width, sum(tile.height for tile in tiles)), (255, 255, 255))
        y = 0
        for tile in tiles:
            sheet.paste(tile, (0, y))
            y += tile.height
        sheet_path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(sheet_path)
        print(f"总览图 {sheet_path}（每行：Go | TS | 差值×8；自上而下 {[row[0] for row in rows]}）")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
