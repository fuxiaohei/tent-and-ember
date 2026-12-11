//go:build !unix && !windows

package render

// procCPUNano：js/plan9 等平台无进程 CPU 计时接口，跳过 CPU 统计（帧统计的 cpu 栏打 n/a）。
func procCPUNano() (int64, bool) { return 0, false }
