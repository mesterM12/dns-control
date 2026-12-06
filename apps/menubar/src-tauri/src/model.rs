//! What the menu bar shows for a given state. Pure, so it is unit-tested.
//!
//! `Status` and the labels mirror `packages/api/src/status.ts`, the contract
//! every Ward client shares. The tests read `packages/api/fixtures`, which the
//! TypeScript tests also use, so a drift between the two copies fails here.

use serde::Deserialize;

#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// Local encrypted DNS (127.0.0.1 and ::1) is selected on the active service.
    pub enabled: bool,
    pub active_service: Option<String>,
    pub active_interface: Option<String>,
    pub configured_resolvers: Vec<String>,
    pub dnscrypt_running: bool,
    pub last_action: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mode {
    Encrypted,
    Automatic,
    Custom,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Condition {
    Mode(Mode),
    Unavailable,
    Offline,
}

impl Status {
    pub fn mode(&self) -> Mode {
        if self.enabled {
            Mode::Encrypted
        } else if self.configured_resolvers.is_empty() {
            Mode::Automatic
        } else {
            Mode::Custom
        }
    }

    pub fn condition(&self) -> Condition {
        if self.active_service.is_none() {
            Condition::Unavailable
        } else if self.enabled && !self.dnscrypt_running {
            Condition::Offline
        } else {
            Condition::Mode(self.mode())
        }
    }

    pub fn state_label(&self) -> &'static str {
        match self.condition() {
            Condition::Unavailable => "No network",
            Condition::Offline => "Resolver offline",
            Condition::Mode(Mode::Encrypted) => "Ward active",
            Condition::Mode(Mode::Automatic) => "Automatic",
            Condition::Mode(Mode::Custom) => "Custom configuration",
        }
    }

    pub fn resolvers_label(&self) -> String {
        if self.configured_resolvers.is_empty() {
            "Network-provided (DHCP)".into()
        } else {
            self.configured_resolvers.join(" · ")
        }
    }
}

pub fn mode_title(mode: Mode) -> &'static str {
    match mode {
        Mode::Encrypted => "Encrypted DNS",
        Mode::Automatic => "Automatic DNS",
        Mode::Custom => "Custom DNS",
    }
}

#[derive(Clone, Debug, Default)]
pub struct MenuState {
    /// The last status the service reported; `None` when it is not answering.
    pub status: Option<Status>,
    /// Why the last change failed.
    pub problem: Option<String>,
    /// A change in progress, described for the menu.
    pub busy: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TrayIcon {
    Active,
    Automatic,
    Attention,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Command {
    Toggle,
    Stop,
    Open,
    Refresh,
    Quit,
}

impl Command {
    pub const ALL: [Command; 5] = [Command::Toggle, Command::Stop, Command::Open, Command::Refresh, Command::Quit];

    pub fn id(self) -> &'static str {
        match self {
            Command::Toggle => "toggle",
            Command::Stop => "stop",
            Command::Open => "open",
            Command::Refresh => "refresh",
            Command::Quit => "quit",
        }
    }

    pub fn from_id(id: &str) -> Option<Command> {
        Command::ALL.into_iter().find(|command| command.id() == id)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Entry {
    /// A disabled row that reports state.
    Info(String),
    Action {
        title: String,
        command: Command,
        accelerator: Option<&'static str>,
    },
    Separator,
}

fn info(title: impl Into<String>) -> Entry {
    Entry::Info(title.into())
}

fn action(title: &str, command: Command, accelerator: Option<&'static str>) -> Entry {
    Entry::Action {
        title: title.into(),
        command,
        accelerator,
    }
}

impl MenuState {
    pub fn tray_icon(&self) -> TrayIcon {
        match (&self.status, &self.problem) {
            (Some(status), None) => match status.condition() {
                Condition::Mode(Mode::Encrypted) => TrayIcon::Active,
                Condition::Mode(_) => TrayIcon::Automatic,
                Condition::Offline | Condition::Unavailable => TrayIcon::Attention,
            },
            _ => TrayIcon::Attention,
        }
    }

    pub fn tooltip(&self) -> String {
        match (&self.busy, &self.status) {
            (Some(busy), _) => format!("Ward: {busy}"),
            (None, None) => "Ward: service not running".into(),
            (None, Some(status)) => format!("Ward: {} · {}", mode_title(status.mode()), status.state_label()),
        }
    }

    pub fn entries(&self) -> Vec<Entry> {
        let footer = [
            Entry::Separator,
            action("Open Ward Panel", Command::Open, Some("CmdOrCtrl+O")),
            action("Refresh", Command::Refresh, Some("CmdOrCtrl+R")),
            Entry::Separator,
            action("Quit Ward Menu", Command::Quit, Some("CmdOrCtrl+Q")),
        ];
        let Some(status) = &self.status else {
            let mut entries = vec![
                info("Ward's local service is not running"),
                info("Start it with: bun run install:agent"),
            ];
            entries.extend(footer);
            return entries;
        };

        let mut entries = vec![info(headline(status))];
        if let Some(service) = &status.active_service {
            entries.push(info(match &status.active_interface {
                Some(interface) => format!("{service} · {interface}"),
                None => service.clone(),
            }));
            entries.push(info(format!("DNS: {}", status.resolvers_label())));
        }
        entries.push(info(format!(
            "Resolver: {}",
            if status.dnscrypt_running { "Running" } else { "Stopped" }
        )));
        if let Some(problem) = self.problem.as_ref().or(status.last_error.as_ref()) {
            entries.push(info(format!("⚠ {problem}")));
        }

        entries.push(Entry::Separator);
        if let Some(busy) = &self.busy {
            entries.push(info(busy.clone()));
        } else if status.active_service.is_some() {
            let title = if status.enabled {
                "Use Automatic DNS"
            } else {
                "Turn On Encrypted DNS"
            };
            entries.push(action(title, Command::Toggle, Some("CmdOrCtrl+E")));
            if status.dnscrypt_running {
                entries.push(action("Stop Resolver…", Command::Stop, None));
            }
        } else {
            entries.push(info("Connect to a network to change DNS"));
        }
        entries.extend(footer);
        entries
    }
}

fn headline(status: &Status) -> String {
    let title = mode_title(status.mode());
    match status.condition() {
        Condition::Unavailable => "Not connected".into(),
        // "Ward active" and "Resolver offline" add to the title; "Automatic" would repeat it.
        Condition::Mode(Mode::Encrypted) | Condition::Offline => format!("{title} — {}", status.state_label()),
        Condition::Mode(_) => title.into(),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn fixture(name: &str) -> Status {
        let path = format!("{}/../../../packages/api/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    fn state(status: Option<Status>) -> MenuState {
        MenuState {
            status,
            ..Default::default()
        }
    }

    fn titles(entries: &[Entry]) -> Vec<String> {
        entries
            .iter()
            .map(|entry| match entry {
                Entry::Info(title) => format!("[{title}]"),
                Entry::Action { title, .. } => title.clone(),
                Entry::Separator => "—".into(),
            })
            .collect()
    }

    #[test]
    fn reads_every_shared_fixture_like_the_typescript_contract() {
        let expected = [
            ("encrypted", Condition::Mode(Mode::Encrypted), "Ward active"),
            ("automatic", Condition::Mode(Mode::Automatic), "Automatic"),
            ("custom", Condition::Mode(Mode::Custom), "Custom configuration"),
            ("offline", Condition::Offline, "Resolver offline"),
            ("no-network", Condition::Unavailable, "No network"),
        ];
        for (name, condition, label) in expected {
            let status = fixture(name);
            assert_eq!(status.condition(), condition, "{name}");
            assert_eq!(status.state_label(), label, "{name}");
        }
        assert_eq!(fixture("encrypted").resolvers_label(), "127.0.0.1 · ::1");
        assert_eq!(fixture("automatic").resolvers_label(), "Network-provided (DHCP)");
    }

    #[test]
    fn lights_the_sigil_only_while_encrypted_dns_is_selected_and_running() {
        assert_eq!(state(Some(fixture("encrypted"))).tray_icon(), TrayIcon::Active);
        assert_eq!(state(Some(fixture("automatic"))).tray_icon(), TrayIcon::Automatic);
        assert_eq!(state(Some(fixture("custom"))).tray_icon(), TrayIcon::Automatic);
        assert_eq!(state(Some(fixture("offline"))).tray_icon(), TrayIcon::Attention);
        assert_eq!(state(Some(fixture("no-network"))).tray_icon(), TrayIcon::Attention);
        assert_eq!(state(None).tray_icon(), TrayIcon::Attention);
        let refused = MenuState {
            problem: Some("Refused".into()),
            ..state(Some(fixture("encrypted")))
        };
        assert_eq!(refused.tray_icon(), TrayIcon::Attention);
    }

    #[test]
    fn shows_encrypted_status_with_the_switch_to_automatic_and_a_stop_action() {
        assert_eq!(
            titles(&state(Some(fixture("encrypted"))).entries()),
            [
                "[Encrypted DNS — Ward active]",
                "[Wi-Fi · en0]",
                "[DNS: 127.0.0.1 · ::1]",
                "[Resolver: Running]",
                "—",
                "Use Automatic DNS",
                "Stop Resolver…",
                "—",
                "Open Ward Panel",
                "Refresh",
                "—",
                "Quit Ward Menu",
            ]
        );
    }

    #[test]
    fn offers_encrypted_dns_from_automatic_mode_and_no_stop_once_stopped() {
        let stopped = Status {
            dnscrypt_running: false,
            ..fixture("automatic")
        };
        let entries = titles(&state(Some(stopped)).entries());
        assert_eq!(entries[0], "[Automatic DNS]");
        assert!(entries.contains(&"Turn On Encrypted DNS".into()));
        assert!(entries.contains(&"[DNS: Network-provided (DHCP)]".into()));
        assert!(!entries.contains(&"Stop Resolver…".into()));
    }

    #[test]
    fn names_an_offline_resolver_and_its_error() {
        let entries = titles(&state(Some(fixture("offline"))).entries());
        assert_eq!(entries[0], "[Encrypted DNS — Resolver offline]");
        assert!(entries.contains(&"[⚠ The local resolver did not answer DNS queries.]".into()));
    }

    #[test]
    fn replaces_actions_with_progress_while_a_change_runs() {
        let busy = MenuState {
            busy: Some("Restoring automatic DNS…".into()),
            ..state(Some(fixture("encrypted")))
        };
        let entries = titles(&busy.entries());
        assert!(entries.contains(&"[Restoring automatic DNS…]".into()));
        assert!(!entries.contains(&"Use Automatic DNS".into()));
        assert_eq!(busy.tooltip(), "Ward: Restoring automatic DNS…");
    }

    #[test]
    fn explains_a_stopped_service_instead_of_offering_changes() {
        let entries = titles(&state(None).entries());
        assert_eq!(
            entries[..2],
            ["[Ward's local service is not running]", "[Start it with: bun run install:agent]"]
        );
        assert!(!entries.iter().any(|title| title.contains("DNS")));
        assert!(entries.contains(&"Quit Ward Menu".into()));
    }

    #[test]
    fn needs_a_network_before_offering_a_change() {
        let entries = titles(&state(Some(fixture("no-network"))).entries());
        assert_eq!(entries[0], "[Not connected]");
        assert!(entries.contains(&"[Connect to a network to change DNS]".into()));
    }

    #[test]
    fn maps_menu_ids_back_to_commands() {
        for command in Command::ALL {
            assert_eq!(Command::from_id(command.id()), Some(command));
        }
        assert_eq!(Command::from_id("info-0"), None);
    }
}
