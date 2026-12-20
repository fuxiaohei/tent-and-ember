# Tent & Ember — Go Port

English | [简体中文](./README_ZH.md)

**From one tent to a lighthouse.**

Pick a clearing beside the lake and pitch your first tent. Chop wood, quarry stone, catch fish, grow berries; once the campfire is burning, carts roll down the dirt roads carrying the harvest back home.

> This repository is the **Go port** (NSGo framework) of [tiny-town](https://github.com/fuxiaohei/tent-and-ember) (TypeScript),
> pinned at reference v0.4.16 (rev `a6b4819`). The simulation is a 1:1 port; saves/traces reconcile against the TS build (TestConformance).

## Build & test

```bash
go build ./...
go vet ./...
go test ./... -count=1
```

Desktop packaging (macOS):

```bash
go tool nsgo build -target macos ./cmd/tiny-town
```

## Layout

| Path | Contents |
| --- | --- |
| `internal/sim` | Simulation (core/world 1:1, golden-verified) |
| `internal/render` | 3D scene (NSGo render3d + WGSL materials) |
| `internal/game` | Driver & saves (export/autosave) |
| `internal/ui` | HUD/start page (NSGo declarative UI) |
| `cmd/tiny-town` | App entry & assets |
| `testdata/golden` | Golden baselines (TS ground truth) |

## License

Apache-2.0 (same as upstream).
