// Command season 是 P3.3 的换季 spike：把烘好的树套件（四季顶点色）摆成一批树，
// 加上按季现算的地面填充，跑 TS 那套「两份顶点色 + 一根 blend」的换季状态机，
// 并把四季与过渡帧落成截图，与 TS 参考页（tools/season-ref）逐像素对照。
//
// 运行：go tool nsgo dev ./spike/season；截图与对拍由 season_test.go 无头落盘。
package main

import "github.com/nsgo-dev/nsgo"

func main() {
	nsgo.Run(Root, nsgo.WindowSize(1280, 800))
}
