#!/usr/bin/env python3
"""抗锯齿 / 分辨率矩阵：tiny-town（three.js）与 Go（NSGo）在「1× / 2× × 关 AA / 开 MSAA」四种组合下拍同一块区域。

回答「Go 的画面是不是天生更粗糙」：把「分辨率」与「抗锯齿」两个因素拆开，每种组合两边各拍一张，
拼成一张放大图，并把同组合下 Go 与 TS 的像素差算出来（口径同 compare.py）。

各格图的来源（都在 spike/season/ 下）：
    TS  1× 关 AA   ref/<name>.png            基线（serve.mjs 不带参数）
    TS  1× MSAA    out/aa-<name>.png         season-ref.html?aa=1
    TS  2× 关 AA   out/2x-<name>.png         season-ref.html?scale=2
    TS  2× MSAA    out/aa2x-<name>.png       season-ref.html?aa=1&scale=2
    Go  1× 关 AA   out/headless/<name>.png   go test ./spike/season（无头软件 GPU）后把 out/ 出图拷入 out/headless/
    Go  1× MSAA    out/headless/msaa-<name>.png
    Go  2× 关 AA   out/metal/<name>.png      go tool nsgo test -target macos（Retina 2×）后把 out/ 出图拷入 out/metal/
    Go  2× MSAA    out/metal/msaa-<name>.png
（两种目标的 season_test 都直接写 out/ 根目录，headless/ 与 metal/ 是拍矩阵时的手工归档）

用法：`python3 tools/season-ref/aa_matrix.py [name] [--sheet <png>]`（name 缺省 spring）。
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import compare  # 同目录：stats / blur / flat_mask / CORNER

ZOOM = 4  # 每格把同一块世界区域放大到 4 倍（1× 像素的 4 倍）
CROP_1X = (400, 320, 520, 400)  # 1× 坐标下截取的区域（圆冠树 + 湖岸）


def load(path: pathlib.Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.int16)


def mask_corners(img: np.ndarray, ref: np.ndarray) -> np.ndarray:
    """实机截图的四个窗口圆角抹成参考图颜色（同 compare.fit）。"""
    out = img.copy()
    h, w = ref.shape[:2]
    radius = compare.CORNER * (img.shape[1] // 800)  # 窗口圆角按点算，2× 截图里是两倍像素
    for y0, y1, ry in ((0, radius, 0), (h - radius, h, img.shape[0] - 1)):
        for x0, x1, rx in ((0, radius, 0), (w - radius, w, img.shape[1] - 1)):
            if img[ry, rx].sum() < 24 and ref[y0 if y0 == 0 else h - 1, x0 if x0 == 0 else w - 1].sum() > 600:
                out[y0:y1, x0:x1] = ref[y0:y1, x0:x1]
    return out


def crop_zoom(path: pathlib.Path) -> Image.Image:
    img = Image.open(path).convert("RGB")
    scale = img.width // 800
    box = tuple(value * scale for value in CROP_1X)
    tile = img.crop(box)
    return tile.resize((tile.width * (ZOOM // scale), tile.height * (ZOOM // scale)), Image.NEAREST)


def main() -> int:
    argv = sys.argv[1:]
    sheet_path = None
    if "--sheet" in argv:
        at = argv.index("--sheet")
        sheet_path = pathlib.Path(argv[at + 1])
        del argv[at : at + 2]
    name = argv[0] if argv else "spring"

    here = pathlib.Path(__file__).resolve().parent
    spike = here.parent.parent / "spike" / "season"
    # 标签用 ASCII：PIL 的缺省位图字体没有 CJK 字形（会画成方框）
    cells = [
        ("1x, AA off", "ref", f"{name}.png", "out/headless", f"{name}.png"),
        ("1x, MSAA 4x", "out", f"aa-{name}.png", "out/headless", f"msaa-{name}.png"),
        ("2x, AA off", "out", f"2x-{name}.png", "out/metal", f"{name}.png"),
        ("2x, MSAA 4x", "out", f"aa2x-{name}.png", "out/metal", f"msaa-{name}.png"),
    ]
    tiles = {"three.js": [], "NSGo": []}
    for label, ts_dir, ts_name, go_dir, go_name in cells:
        ts = load(spike / ts_dir / ts_name)
        go = load(spike / go_dir / go_name)
        if go.shape != ts.shape:
            print(f"{label}: 尺寸不一致 Go {go.shape} vs TS {ts.shape}，跳过")
            continue
        go = mask_corners(go, ts)
        raw = compare.stats(go, ts)
        soft = compare.stats(compare.blur(go), compare.blur(ts))
        inner = compare.stats(go, ts, compare.flat_mask(go) & compare.flat_mask(ts))
        print(
            f"{label:14s} 同组合 Go vs TS：模糊后 >4/255 {soft['over'] * 100:6.3f}% · 原始 {raw['over'] * 100:6.3f}%"
            f" · 平坦区域 >4/255 {inner['over'] * 100:6.3f}%（最大 {inner['max']}/255）"
        )
        tiles["three.js"].append((label, crop_zoom(spike / ts_dir / ts_name)))
        tiles["NSGo"].append((label, crop_zoom(spike / go_dir / go_name)))

    if sheet_path is not None:
        w, h = tiles["three.js"][0][1].size
        pad, head, row_label = 8, 30, 96
        font = ImageFont.load_default(size=18)
        sheet = Image.new("RGB", (row_label + len(cells) * (w + pad) + pad, head + 2 * (h + pad) + pad), (255, 255, 255))
        draw = ImageDraw.Draw(sheet)
        for column, (label, _) in enumerate(tiles["three.js"]):
            draw.text((row_label + column * (w + pad) + pad, 5), label, fill=(0, 0, 0), font=font)
        for row, (engine, items) in enumerate(tiles.items()):
            draw.text((8, head + row * (h + pad) + pad + h // 2 - 10), engine, fill=(0, 0, 0), font=font)
            for column, (_, tile) in enumerate(items):
                sheet.paste(tile, (row_label + column * (w + pad) + pad, head + row * (h + pad) + pad))
        sheet_path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(sheet_path)
        print(f"对照图 {sheet_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
