//go:build windows

package render

import "syscall"

// procCPUNano：Windows 用 GetProcessTimes（kernel32）取进程累计 CPU 时间
// （内核态+用户态、全线程累计），与 Unix 的 getrusage(RUSAGE_SELF) 口径一致。
// 伪句柄无需 CloseHandle；FILETIME 粒度 100ns，按秒采样绰绰有余。
// 注意：Windows 内核时间可能含中断/DPC，口径与 Unix 略有出入，帧统计定性够用。
func procCPUNano() (int64, bool) {
	h, err := syscall.GetCurrentProcess()
	if err != nil {
		return 0, false
	}
	var creation, exit, kernel, user syscall.Filetime
	if err := syscall.GetProcessTimes(h, &creation, &exit, &kernel, &user); err != nil {
		return 0, false
	}
	return kernel.Nanoseconds() + user.Nanoseconds(), true
}
