package render

// skeletons_test.go（P9.2）：施工骨架的几何校验（TS test/models/buildSkeletonCheck 的同款口径）——
// 姿态矩阵与 TS poseBuildBone 逐位同构、骨架库从真语料装载、进度驱动的可见性 / 落定 / 退场。

import (
	"math"
	"testing"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// TestBuildPoseVertices：姿态矩阵（T·Rx(tilt)·S）手算点对拍（TS poseBuildBone 的节点变换）。
func TestBuildPoseVertices(t *testing.T) {
	pose := sim.BonePose{Visible: true, Lift: 0.3, Scale: 0.5, ScaleY: 0.8, Tilt: math.Pi / 2, Reveal: 1}
	got := poseVertices(pose, 2, 3, []float32{1, 2, 3}, false)
	// p = (1·0.5, 2·0.8, 3·0.5) = (0.5, 1.6, 1.5)；rotX(π/2) → (0.5, −1.5, 1.6)
	// T：x += 2·(1−0.5)=1；y += 0.5·3·sin(π/2)+0.3 = 1.8；z += 3·(1−0.5·cos(π/2))=3
	want := []float32{1.5, 0.3, 4.6}
	for i := range want {
		if math.Abs(float64(got[i]-want[i])) > 1e-6 {
			t.Fatalf("姿态顶点[%d] = %v 想 %v（全：%v）", i, got[i], want[i], got)
		}
	}
	// 影通道：不抬升不倾斜，只缩放摊开
	shadow := poseVertices(pose, 2, 3, []float32{1, 2, 3}, true)
	wantShadow := []float32{1.5, 2, 3}
	for i := range wantShadow {
		if math.Abs(float64(shadow[i]-wantShadow[i])) > 1e-6 {
			t.Fatalf("影顶点[%d] = %v 想 %v", i, shadow[i], wantShadow[i])
		}
	}
}

// TestBuildPoseRevealClip：揭开线按三角形重心裁——线下 / 线上各留各的。
func TestBuildPoseRevealClip(t *testing.T) {
	// 两个三角形：重心 0（线下）与 2（线上）
	verts := []float32{
		0, 0, 0, 0, 0, 0, 0, 0, 0,
		0, 2, 0, 0, 2, 0, 0, 2, 0,
	}
	below := clipRevealVertices(verts, 1, false)
	if len(below) != 9 {
		t.Fatalf("线下留下 %d 分量想 9", len(below))
	}
	above := clipRevealVertices(verts, 1, true)
	if len(above) != 9 || above[4] != 2 {
		t.Fatalf("线上留下 %v 想第二块", above)
	}
}

// TestAppendSkeletonProgress：进度驱动的可见性——起手件（零时长落定）恒在、
// 窗前隐形、落定后几何非空、退场后消失。
func TestAppendSkeletonProgress(t *testing.T) {
	until := 0.5
	rig := &skeletonRig{bones: []skeletonBone{
		{kind: "parts", enter: sim.BuildEnter{Kind: sim.BuildEnterGrow, At: 0, Span: 0}, parts: [bonePartChannels]*buildingPart{boneBody: {pos: []float32{0, 1, 0, 1, 1, 0, 0, 2, 0}}}},
		{kind: "parts", enter: sim.BuildEnter{Kind: sim.BuildEnterGrow, At: 0.2, Span: 0.1}, parts: [bonePartChannels]*buildingPart{boneBody: {pos: []float32{0, 1, 0, 1, 1, 0, 0, 2, 0}}}},
		{kind: "parts", enter: sim.BuildEnter{Kind: sim.BuildEnterGrow, At: 0.1, Span: 0.1, Until: &until}, parts: [bonePartChannels]*buildingPart{boneBody: {pos: []float32{0, 1, 0, 1, 1, 0, 0, 2, 0}}}},
	}}
	site := game.SiteOnIsland{Coord: sim.TileCoord{Col: 4, Row: 4}, Building: "base-camp", Stage: "construction", Working: true}
	at := func(progress float64) int {
		site.Progress = progress
		batch := &buildingBatch{}
		appendSkeleton(batch, rig, site, newSiteTransform(0, 0, 0), 0, nil, nil)
		return len(batch.shakePos)
	}
	if got := at(0); got != 9 {
		t.Fatalf("进度 0 起手件落定（9 分量）得到 %d", got)
	}
	if got := at(0.15); got != 18 {
		t.Fatalf("进度 0.15 起手件 + 退场件在窗内（18 分量）得到 %d", got)
	}
	if got := at(0.3); got != 27 {
		t.Fatalf("进度 0.3 三件在场（27 分量）得到 %d", got)
	}
	if got := at(0.55); got != 18 {
		t.Fatalf("进度 0.55 退场件消失（18 分量）得到 %d", got)
	}
}
