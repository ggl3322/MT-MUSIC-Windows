use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, LogicalSize, Manager, PhysicalPosition, State, WebviewUrl, WebviewWindowBuilder,
};

const ISLAND_W: f64 = 300.0;
const ISLAND_H: f64 = 56.0;
const ISLAND_EW: f64 = 380.0;
const ISLAND_EH: f64 = 168.0;
const ISLAND_DX: f64 = 40.0;

struct IslandState {
    payload: Mutex<String>,
    expanded: Mutex<bool>,
    // 设置页「灵动岛」开关（默认开启，前端 localStorage 持久化后启动时同步过来）
    enabled: Mutex<bool>,
    // 主窗口是否处于「点 X 关闭收进托盘 / 被隐藏」状态（最小化不算）
    tray_hidden: Mutex<bool>,
    // 本次显示是否已被岛上的关闭键关掉（下次主窗口关闭时重置）
    dismissed: Mutex<bool>,
}

impl Default for IslandState {
    fn default() -> Self {
        Self {
            payload: Mutex::new(String::new()),
            expanded: Mutex::new(false),
            enabled: Mutex::new(true),
            tray_hidden: Mutex::new(false),
            dismissed: Mutex::new(false),
        }
    }
}

fn flag(m: &Mutex<bool>) -> bool {
    m.lock().map(|g| *g).unwrap_or(false)
}

fn set_flag(m: &Mutex<bool>, v: bool) {
    if let Ok(mut g) = m.lock() {
        *g = v;
    }
}

// 显示条件：设置开关开启 && 主窗口是关闭到托盘（隐藏）状态 && 本次未被关闭键关掉
fn island_wanted(st: &IslandState) -> bool {
    flag(&st.enabled) && flag(&st.tray_hidden) && !flag(&st.dismissed)
}

fn show_main(app: &AppHandle) {
    // 恢复主窗口：灵动岛立即隐藏，重置本次关闭标记
    let st = app.state::<IslandState>();
    set_flag(&st.tray_hidden, false);
    set_flag(&st.dismissed, false);
    hide_island(app, &st);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn hide_island(app: &AppHandle, st: &IslandState) {
    let win = match app.get_webview_window("island") {
        Some(w) => w,
        None => return,
    };
    let was_expanded = flag(&st.expanded);
    set_flag(&st.expanded, false);
    let _ = win.hide();
    if was_expanded {
        // 隐藏前展开着：恢复成收起态尺寸与锚点位置，下次显示从收起态开始
        let scale = win.scale_factor().unwrap_or(1.0);
        if let Ok(pos) = win.outer_position() {
            let _ = win.set_size(LogicalSize::new(ISLAND_W, ISLAND_H));
            let nx = pos.x + (ISLAND_DX * scale).round() as i32;
            let _ = win.set_position(PhysicalPosition::new(nx, pos.y));
        }
    }
    let _ = win.eval("window.__islandReset && window.__islandReset()");
}

fn show_island(app: &AppHandle, st: &IslandState) {
    if !island_wanted(st) {
        hide_island(app, st);
        return;
    }
    let win = match app.get_webview_window("island") {
        Some(w) => w,
        None => return,
    };
    set_flag(&st.expanded, false);
    let anchor = load_anchor(app)
        .map(|(x, y)| clamp_anchor(app, x, y))
        .unwrap_or_else(|| default_anchor(app));
    let _ = win.set_size(LogicalSize::new(ISLAND_W, ISLAND_H));
    let _ = win.set_position(PhysicalPosition::new(anchor.0, anchor.1));
    let _ = win.show();
    let _ = win.eval("window.__islandReset && window.__islandReset()");
}

fn sync_island(app: &AppHandle, st: &IslandState) {
    if island_wanted(st) {
        show_island(app, st);
    } else {
        hide_island(app, st);
    }
}

fn anchor_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("island-pos.txt"))
}

fn load_anchor(app: &AppHandle) -> Option<(i32, i32)> {
    let p = anchor_path(app)?;
    let s = std::fs::read_to_string(p).ok()?;
    let mut it = s.trim().split(',');
    let x = it.next()?.trim().parse::<i32>().ok()?;
    let y = it.next()?.trim().parse::<i32>().ok()?;
    Some((x, y))
}

fn save_anchor(app: &AppHandle, x: i32, y: i32) {
    if let Some(p) = anchor_path(app) {
        if let Some(dir) = p.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(p, format!("{},{}", x, y));
    }
}

fn monitor_metrics(app: &AppHandle) -> Option<(i32, i32, i32, i32, f64)> {
    let win = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("island"))?;
    let mon = win.primary_monitor().ok().flatten()?;
    let p = mon.position();
    let s = mon.size();
    Some((p.x, p.y, s.width as i32, s.height as i32, mon.scale_factor()))
}

fn default_anchor(app: &AppHandle) -> (i32, i32) {
    if let Some((px, py, mw, _mh, scale)) = monitor_metrics(app) {
        let w = (ISLAND_W * scale).round() as i32;
        (px + ((mw - w) / 2).max(0), py + (12.0 * scale).round() as i32)
    } else {
        (100, 20)
    }
}

fn clamp_anchor(app: &AppHandle, x: i32, y: i32) -> (i32, i32) {
    if let Some((px, py, mw, mh, scale)) = monitor_metrics(app) {
        let w = (ISLAND_W * scale).round() as i32;
        let h = (ISLAND_H * scale).round() as i32;
        let nx = x.max(px).min(px + (mw - w).max(0));
        let ny = y.max(py).min(py + (mh - h).max(0));
        (nx, ny)
    } else {
        (x, y)
    }
}

fn current_anchor(win: &tauri::WebviewWindow, expanded: bool) -> Option<(i32, i32)> {
    let pos = win.outer_position().ok()?;
    let scale = win.scale_factor().ok()?;
    let ax = if expanded {
        pos.x + (ISLAND_DX * scale).round() as i32
    } else {
        pos.x
    };
    Some((ax, pos.y))
}

// ---- 主窗口 → 岛窗口：同步播放状态（歌名/歌手/封面/播放态/进度/当前歌词句） ----
#[tauri::command]
fn island_update(state: State<'_, IslandState>, payload: String) {
    if let Ok(mut p) = state.payload.lock() {
        *p = payload;
    }
}

#[tauri::command]
fn island_get(state: State<'_, IslandState>) -> String {
    state.payload.lock().map(|p| p.clone()).unwrap_or_default()
}

// ---- 设置页「灵动岛」开关：关闭后任何状态都不显示；重新打开后按「仅关闭到托盘时显示」逻辑 ----
#[tauri::command]
fn island_set_enabled(app: AppHandle, state: State<'_, IslandState>, enabled: bool) {
    set_flag(&state.enabled, enabled);
    sync_island(&app, &state);
}

// ---- 展开态关闭键：仅关闭本次显示（不改设置开关），下次主窗口关闭到托盘时再出现 ----
#[tauri::command]
fn island_close(app: AppHandle, state: State<'_, IslandState>) {
    set_flag(&state.dismissed, true);
    hide_island(&app, &state);
}

// ---- 岛窗口 → 主窗口：上一首 / 播放暂停 / 下一首 / 双击恢复主窗口 ----
#[tauri::command]
fn island_cmd(app: AppHandle, cmd: String) {
    match cmd.as_str() {
        "restore" => show_main(&app),
        "prev" | "next" | "toggle" => {
            let js = format!("window.__onIslandCmd && window.__onIslandCmd('{}')", cmd);
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.eval(&js);
            }
        }
        _ => {}
    }
}

// ---- 岛窗口悬停展开 / 离开收起：换窗口尺寸时保持水平居中（记住的锚点始终是收起态左上角） ----
#[tauri::command]
fn island_set_expanded(app: AppHandle, state: State<'_, IslandState>, expanded: bool) {
    if !island_wanted(&state) {
        return;
    }
    let mut cur = match state.expanded.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    if *cur == expanded {
        return;
    }
    let win = match app.get_webview_window("island") {
        Some(w) => w,
        None => return,
    };
    let scale = win.scale_factor().unwrap_or(1.0);
    let pos = match win.outer_position() {
        Ok(p) => p,
        Err(_) => return,
    };
    *cur = expanded;
    if expanded {
        let _ = win.set_size(LogicalSize::new(ISLAND_EW, ISLAND_EH));
        let nx = pos.x - (ISLAND_DX * scale).round() as i32;
        let _ = win.set_position(PhysicalPosition::new(nx, pos.y));
    } else {
        let _ = win.set_size(LogicalSize::new(ISLAND_W, ISLAND_H));
        let nx = pos.x + (ISLAND_DX * scale).round() as i32;
        let _ = win.set_position(PhysicalPosition::new(nx, pos.y));
    }
}

// ---- 拖动岛窗口换位置；松手记住收起态锚点到本地配置目录 ----
#[tauri::command]
fn island_drag(app: AppHandle, dx: f64, dy: f64) {
    let win = match app.get_webview_window("island") {
        Some(w) => w,
        None => return,
    };
    let scale = win.scale_factor().unwrap_or(1.0);
    if let Ok(pos) = win.outer_position() {
        let nx = pos.x + (dx * scale).round() as i32;
        let ny = pos.y + (dy * scale).round() as i32;
        let _ = win.set_position(PhysicalPosition::new(nx, ny));
    }
}

#[tauri::command]
fn island_drag_end(app: AppHandle, state: State<'_, IslandState>) {
    let win = match app.get_webview_window("island") {
        Some(w) => w,
        None => return,
    };
    let expanded = flag(&state.expanded);
    if let Some((x, y)) = current_anchor(&win, expanded) {
        save_anchor(&app, x, y);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            island_update,
            island_get,
            island_set_enabled,
            island_close,
            island_set_expanded,
            island_drag,
            island_drag_end,
            island_cmd
        ])
        .setup(|app| {
            app.manage(IslandState::default());
            let handle = app.handle().clone();

            // 灵动岛迷你窗口：透明、无边框、置顶悬浮、不占任务栏、不抢焦点
            // 启动时保持隐藏：只有主窗口被关闭收进托盘（隐藏）时才显示
            let anchor = load_anchor(&handle)
                .map(|(x, y)| clamp_anchor(&handle, x, y))
                .unwrap_or_else(|| default_anchor(&handle));
            let island = WebviewWindowBuilder::new(app, "island", WebviewUrl::App("island.html".into()))
                .title("MT Music Island")
                .inner_size(ISLAND_W, ISLAND_H)
                .decorations(false)
                .transparent(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .shadow(false)
                .focused(false)
                .visible(false)
                .build()?;
            let _ = island.set_position(PhysicalPosition::new(anchor.0, anchor.1));

            // 系统托盘：恢复主窗口 / 退出（关主窗口时收进这里，岛在关闭状态下才显示）
            let show_item = MenuItem::with_id(app, "show-main", "显示主窗口", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出 MT Music", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("MT Music")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show-main" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // 关闭主窗口 = 收进系统托盘（隐藏），音乐继续播；只有这一种状态显示灵动岛
            // 主窗口可见 / 最小化都不显示；恢复主窗口走 show_main 立即隐藏岛
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                    let app = window.app_handle().clone();
                    let st = app.state::<IslandState>();
                    set_flag(&st.tray_hidden, true);
                    set_flag(&st.dismissed, false);
                    set_flag(&st.expanded, false);
                    sync_island(&app, &st);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running MT Music");
}
