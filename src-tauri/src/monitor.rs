//! 桌面端性能自检（仅调试用，默认不编译进 release）。
//!
//! 为什么存在：看板长期挂机后 CPU / 内存到底涨不涨，之前只能开任务管理器肉眼盯，
//! 或者靠 WebView2 远程调试看 JS 侧 —— 而 WebView2 是一棵五六个进程的树，看不出是哪一个。
//! 这里只回答一件事：**本进程**每秒吃多少 CPU、占多少常驻内存。
//!
//! 开关：`cargo run --features perf-monitor`（前端面板由 js/perf-monitor.js 呈现）。
//! release 不带这个 feature，prepare.mjs 也会在非 perf 模式把 js/perf-monitor.js 从 dist 里剔掉。

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter, State};

/// 采样周期。1s 足够看出趋势，又不至于让刷新进程表的开销自己变成噪音。
const INTERVAL_MS: u64 = 1000;

#[derive(Clone, Serialize)]
pub struct Sample {
    /// 按核心数归一的占用百分比（0–100），方便和任务管理器对得上
    cpu: f32,
    /// 常驻内存，字节
    rss: u64,
    /// 采样序数，前端用来判断是不是新样本
    seq: u64,
}

pub struct Monitor {
    /// 代号：每次 start / stop 自增，旧线程醒来发现代号变了就自行退出，
    /// 避免「停了又开」时两条线程同时 emit。
    gen: Arc<AtomicU64>,
    running: Arc<AtomicBool>,
}

impl Monitor {
    pub fn new() -> Self {
        Self {
            gen: Arc::new(AtomicU64::new(0)),
            running: Arc::new(AtomicBool::new(false)),
        }
    }
}

impl Default for Monitor {
    fn default() -> Self {
        Self::new()
    }
}

/// 前端拿它判断「后端是否带 perf 能力」，不带时命令直接不存在、invoke 会 reject。
#[tauri::command]
pub fn perf_ready() -> bool {
    true
}

#[tauri::command]
pub fn perf_start(app: AppHandle, mon: State<'_, Monitor>) -> Result<(), String> {
    // 幂等：已经在采就不叠线程
    if mon.running.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let my = mon.gen.fetch_add(1, Ordering::SeqCst) + 1;
    let gen = mon.gen.clone();
    let pid = std::process::id();

    std::thread::spawn(move || {
        let cores = std::thread::available_parallelism()
            .map(|n| n.get() as f32)
            .unwrap_or(1.0);
        let mut sys = System::new();
        let mut seq = 0u64;
        loop {
            if gen.load(Ordering::SeqCst) != my {
                break;
            }
            // 首次刷新 cpu_usage 恒为 0（没有上一帧做差），第二帧起才有意义
            sys.refresh_processes(ProcessesToUpdate::Some(&[Pid::from_u32(pid)]), true);
            let Some(p) = sys.process(Pid::from_u32(pid)) else {
                break;
            };
            let s = Sample {
                cpu: (p.cpu_usage() / cores).clamp(0.0, 100.0),
                rss: p.memory(),
                seq,
            };
            seq += 1;
            // 窗口没了就没人听了，线程自己收摊
            if app.emit("perf:sample", &s).is_err() {
                break;
            }
            std::thread::sleep(Duration::from_millis(INTERVAL_MS));
        }
    });
    Ok(())
}

#[tauri::command]
pub fn perf_stop(mon: State<'_, Monitor>) -> Result<(), String> {
    mon.running.store(false, Ordering::SeqCst);
    mon.gen.fetch_add(1, Ordering::SeqCst);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 只验一件事：sysinfo 的「只刷我自己」这套调用真能拿到内存与 CPU 字段。
    /// 类型对得上不代表语义对得上（比如 ProcessesToUpdate 传错就永远是 None）。
    #[test]
    fn samples_own_process() {
        let pid = Pid::from_u32(std::process::id());
        let mut sys = System::new();
        sys.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
        let p = sys.process(pid).expect("应当能拿到自身进程");
        assert!(p.memory() > 0, "常驻内存不该是 0");
        assert!(p.cpu_usage() >= 0.0);
        let m = Monitor::new();
        assert!(!m.running.load(Ordering::SeqCst));
    }
}