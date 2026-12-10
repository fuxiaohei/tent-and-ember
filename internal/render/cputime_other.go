//go:build !unix

package render

// procCPUNano：Windows 等平台无 getrusage，跳过 CPU 统计（帧统计的 cpu 栏打 n/a）。
func procCPUNano() (int64, bool) { return 0, false }
