// Command scene 是 P0.3 的 3D 可行性 spike：
//
//   - 透明 gpu.View（清屏 alpha 0，窗口底色透出）—— §9 判据 1
//   - 正交相机 35° 俯角 / 45° 方位（与 tiny-town 默认视角一致）—— §9 判据 1
//   - 手工小屋 + 六边形地面 + 合并森林 batch + 500 栋散落建筑，全部顶点色 unlit —— §9 判据 2
//   - 帧率实测（stderr 每 2 秒一行，窗口左上角实时显示）
//
// 运行：go tool nsgo dev ./spike/scene；验证：go test ./spike/scene/ -run Spike -v
package main

import "github.com/nsgo-dev/nsgo"

func main() {
	nsgo.Run(Root, nsgo.WindowSize(1280, 800))
}
