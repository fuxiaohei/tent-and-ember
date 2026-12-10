//go:build unix

package render

import "syscall"

// procCPUNano 返回进程累计 CPU 时间（用户+系统，纳秒），供每秒帧统计算 CPU%。
// Unix 走 getrusage；Windows 等无此接口的平台见 cputime_other.go（跳过统计）。
func procCPUNano() (int64, bool) {
	var ru syscall.Rusage
	if err := syscall.Getrusage(syscall.RUSAGE_SELF, &ru); err != nil {
		return 0, false
	}
	nano := int64(ru.Utime.Sec)*1e9 + int64(ru.Utime.Usec)*1e3 +
		int64(ru.Stime.Sec)*1e9 + int64(ru.Stime.Usec)*1e3
	return nano, true
}
