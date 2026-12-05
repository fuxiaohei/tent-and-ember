#!/usr/bin/env bash
# C4 soak（spike/REPORT.md §4）：跑 macOS 应用 N 分钟，采样 RSS/VSZ/CPU，
# 判定「无崩溃 + RSS 增长 < 10%」。夜间 CI 调用；本地也可直接跑。
#
# 用法：scripts/soak.sh <app 可执行文件> <分钟数> <输出 CSV>
# 环境：SOAK_GATE_PCT 覆盖增长门限（默认 10）。
set -u

BIN="$1"
MIN="${2:-60}"
CSV="${3:-soak-memory.csv}"
DUR=$((MIN * 60))
GATE="${SOAK_GATE_PCT:-10}"

echo "elapsed_s,rss_kb,vsz_kb,cpu_pct" > "$CSV"
"$BIN" &
PID=$!
sleep 5 # 避开采到 exec 瞬间的假 RSS（P0.7 soak 教训）

start=$(date +%s)
SAMPLES=0
DEATH=""
# alive 要求进程真在跑：崩溃后未收割的僵尸进程 kill -0 仍「存在」，
# 必须看 ps 的 STAT（Z=僵尸，空=已消失），否则崩溃会被误判为 RSS 平稳。
alive() {
  local stat
  stat=$(ps -o stat= -p "$PID" 2>/dev/null | awk '{print $1}')
  [ -n "$stat" ] && [ "${stat#Z}" = "$stat" ]
}
while :; do
  now=$(date +%s)
  el=$((now - start))
  [ "$el" -ge "$DUR" ] && break
  if ! alive; then
    wait "$PID"
    DEATH="app exited early at ${el}s (exit $?)"
    break
  fi
  line=$(ps -o rss=,vsz=,pcpu= -p "$PID" | awk '{print $1","$2","$3}')
  echo "$el,$line" >> "$CSV"
  SAMPLES=$((SAMPLES + 1))
  sleep 30
done

if [ -n "$DEATH" ]; then
  echo "::error::$DEATH"
  { echo "$DEATH"; echo "gate: 无崩溃 + RSS 增长 < ${GATE}%（REPORT §4 C4）——失败"; } > soak-notes.txt
  exit 1
fi

# 平稳收尾：TERM 同窗口关闭；10s 后仍活才 KILL（KILL 记为失败）。
kill -TERM "$PID" 2>/dev/null
KILLED=""
for _ in $(seq 1 10); do
  alive || break
  sleep 1
done
if alive; then
  kill -9 "$PID" 2>/dev/null
  KILLED="app ignored SIGTERM, killed after timeout"
fi
wait "$PID" 2>/dev/null

# RSS 增长：前 5 样本均值 vs 后 5 样本均值。
GROWTH=$(awk -F, 'NR > 1 { n++; v[n] = $2 } END {
  if (n < 10) { print "NA"; exit }
  k = 5; f = 0; l = 0
  for (i = 1; i <= k; i++) f += v[i]
  for (i = n - k + 1; i <= n; i++) l += v[i]
  f /= k; l /= k
  if (f <= 0) { print "NA"; exit }
  printf "%.2f", (l - f) / f * 100
}' "$CSV")

{
  echo "soak ${MIN}min: samples=$SAMPLES rss_growth=${GROWTH}%"
  echo "gate: 无崩溃 + RSS 增长 < ${GATE}%（REPORT §4 C4）"
  [ -n "$KILLED" ] && echo "$KILLED"
} | tee soak-notes.txt

[ "$GROWTH" = "NA" ] && { echo "::error::样本不足（<10），无法判定 RSS 增长"; exit 1; }
if awk -v g="$GROWTH" -v t="$GATE" 'BEGIN { exit !(g >= t) }'; then
  echo "::error::RSS 增长 ${GROWTH}% ≥ ${GATE}%，C4 不通过"
  exit 1
fi
if [ -n "$KILLED" ]; then
  echo "::error::$KILLED"
  exit 1
fi
echo "C4 soak 通过 ✅"
