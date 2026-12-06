//! Ward's menu bar app: a Tauri tray icon with a native menu and no window.
//! It is a client of Ward's local control service, like the panel and the
//! launcher extension; only that service runs the privileged helper.

mod client;
mod model;

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use model::{Command, Entry, MenuState, TrayIcon as Icon};
use tauri::image::Image;
use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Manager, RunEvent, Wry};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const POLL: Duration = Duration::from_secs(10);

fn icon_bytes(icon: Icon) -> &'static [u8] {
    match icon {
        Icon::Active => include_bytes!("../tray/active.png"),
        Icon::Automatic => include_bytes!("../tray/automatic.png"),
        Icon::Attention => include_bytes!("../tray/attention.png"),
    }
}

struct Ward {
    tray: TrayIcon,
    state: Mutex<MenuState>,
    shown_icon: Mutex<Option<Icon>>,
}

type Shared = Arc<Ward>;

impl Ward {
    fn update(&self, app: &AppHandle, change: impl FnOnce(&mut MenuState)) {
        let state = {
            let mut state = self.state.lock().unwrap();
            change(&mut state);
            state.clone()
        };
        if let Err(error) = self.render(app, &state) {
            eprintln!("Ward could not update its menu: {error}");
        }
    }

    fn render(&self, app: &AppHandle, state: &MenuState) -> tauri::Result<()> {
        let mut items: Vec<Box<dyn IsMenuItem<Wry>>> = Vec::new();
        for (index, entry) in state.entries().into_iter().enumerate() {
            items.push(match entry {
                Entry::Separator => Box::new(PredefinedMenuItem::separator(app)?),
                Entry::Info(title) => Box::new(MenuItem::with_id(app, format!("info-{index}"), title, false, None::<&str>)?),
                Entry::Action {
                    title,
                    command,
                    accelerator,
                } => Box::new(MenuItem::with_id(app, command.id(), title, true, accelerator)?),
            });
        }
        let references: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item.as_ref()).collect();
        self.tray.set_menu(Some(Menu::with_items(app, &references)?))?;

        let icon = state.tray_icon();
        let mut shown = self.shown_icon.lock().unwrap();
        if *shown != Some(icon) {
            // A template image lets macOS tint the sigil for light and dark menu bars.
            self.tray.set_icon_templated(Some(Image::from_bytes(icon_bytes(icon))?))?;
            *shown = Some(icon);
        }
        self.tray.set_tooltip(Some(state.tooltip()))
    }
}

/// Read the status unless a change is running; that change reports its own result.
fn refresh(app: &AppHandle, ward: &Ward) {
    if ward.state.lock().unwrap().busy.is_some() {
        return;
    }
    let reply = client::status(client::CONTROL_PAGE_URL);
    ward.update(app, |state| {
        if state.busy.is_none() {
            state.status = reply.map(|reply| reply.status);
            state.problem = None;
        }
    });
}

/// Run a change on a worker thread: the helper's checks can take 30 seconds.
fn change(app: AppHandle, ward: Shared, path: &'static str, body: Option<serde_json::Value>, progress: &str, failure: &'static str) {
    ward.update(&app, |state| {
        state.busy = Some(progress.into());
        state.problem = None;
    });
    thread::spawn(move || {
        let reply = client::change(client::CONTROL_PAGE_URL, path, body);
        let problem = match &reply {
            Some(reply) if reply.ok => None,
            Some(reply) => Some(
                reply
                    .status
                    .last_error
                    .clone()
                    .unwrap_or_else(|| "Ward could not confirm the change.".into()),
            ),
            None => Some("Ward's local service did not answer.".into()),
        };
        let answered = reply.is_some();
        ward.update(&app, |state| {
            state.busy = None;
            state.problem = problem.clone();
            if let Some(reply) = reply {
                state.status = Some(reply.status);
            }
        });
        if let Some(problem) = problem {
            app.dialog()
                .message(problem)
                .title(failure)
                .kind(MessageDialogKind::Error)
                .blocking_show();
        }
        if !answered {
            refresh(&app, &ward);
        }
    });
}

fn run(app: &AppHandle, ward: &Shared, command: Command) {
    let state = ward.state.lock().unwrap().clone();
    match command {
        Command::Open => {
            if let Err(error) = std::process::Command::new("/usr/bin/open").arg(client::CONTROL_PAGE_URL).spawn() {
                eprintln!("Ward could not open the panel: {error}");
            }
        }
        Command::Refresh => {
            let (app, ward) = (app.clone(), ward.clone());
            thread::spawn(move || refresh(&app, &ward));
        }
        Command::Quit => app.exit(0),
        Command::Toggle => {
            let Some(status) = state.status.filter(|_| state.busy.is_none()) else {
                return;
            };
            let enabled = !status.enabled;
            let progress = if enabled {
                "Turning on encrypted DNS…"
            } else {
                "Restoring automatic DNS…"
            };
            let body = serde_json::json!({ "enabled": enabled });
            change(
                app.clone(),
                ward.clone(),
                client::TOGGLE,
                Some(body),
                progress,
                "Could not change DNS settings",
            );
        }
        Command::Stop => {
            let Some(status) = state.status.filter(|_| state.busy.is_none()) else {
                return;
            };
            let on = status.active_service.map(|service| format!(" on {service}")).unwrap_or_default();
            let (app, ward) = (app.clone(), ward.clone());
            // A blocking dialog must not run on the main thread, which shows it.
            thread::spawn(move || {
                let confirmed = app
                    .dialog()
                    .message(format!(
                        "Ward restores automatic DNS{on}, then stops its resolver. Turn on encrypted DNS again to restart it."
                    ))
                    .title("Stop the local resolver?")
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancelCustom("Stop Resolver".into(), "Cancel".into()))
                    .blocking_show();
                if confirmed {
                    change(
                        app,
                        ward,
                        client::STOP_RESOLVER,
                        None,
                        "Stopping the resolver…",
                        "Could not stop the resolver",
                    );
                }
            });
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let tray = TrayIconBuilder::with_id("ward")
                .icon_templated(Image::from_bytes(icon_bytes(Icon::Attention))?)
                .show_menu_on_left_click(true)
                .tooltip("Ward")
                .build(app)?;
            let ward: Shared = Arc::new(Ward {
                tray,
                state: Mutex::default(),
                shown_icon: Mutex::new(Some(Icon::Attention)),
            });
            app.manage(ward.clone());

            let events = ward.clone();
            ward.tray.on_menu_event(move |app, event| {
                if let Some(command) = Command::from_id(event.id().as_ref()) {
                    run(app, &events, command);
                }
            });
            ward.update(app.handle(), |_| {});

            let (handle, poller) = (app.handle().clone(), ward.clone());
            thread::spawn(move || {
                loop {
                    refresh(&handle, &poller);
                    thread::sleep(POLL);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Ward's menu bar app could not start")
        .run(|_, event| {
            // The app has no windows; stay running until Quit Ward Menu (which exits with a code).
            if let RunEvent::ExitRequested { api, code: None, .. } = event {
                api.prevent_exit();
            }
        });
}
