<div align="center">
  <img src="apps/raycast/assets/icon.png" alt="Ward sigil" width="88" />
  <h1>Ward</h1>
  <p><strong>A little magic between you and the wire.</strong></p>
  <p>A one-click encrypted DNS switch for your Mac.</p>
  <p>macOS · Bun · dnscrypt-proxy · menu bar, Raycast and Tinycast optional</p>
  <p><a href="#install-on-a-new-mac">Install</a> · <a href="#menu-bar-optional">Menu bar</a> · <a href="#raycast-or-tinycast-optional">Raycast & Tinycast</a> · <a href="docs/OPERATIONS.md">Troubleshooting & maintenance</a> · <a href="LICENSE">MIT license</a></p>
</div>

![Ward with encrypted DNS active: a large sage circular sigil above network status.](docs/images/ward-encrypted.jpg)

## Your DNS, within reach

Click the circular Ward logo to switch your active network between a local encrypted resolver and automatic, network-provided DNS. A glowing sage sigil means local DNS is selected; a dim sigil means automatic DNS.

- **One clear control.** The logo is the on/off button, with keyboard support and accessible status updates.
- **A quiet local panel.** Network, resolver process and connection details at `http://127.0.0.1:43173`.
- **A menu bar icon.** A native menu bar app shows the mode at a glance and switches it in two clicks.
- **Launcher commands.** Check status, toggle, choose a mode or open the panel from Raycast or Tinycast.
- **Checks before switching.** The helper verifies the dedicated resolver's IPv4 and IPv6 loopback listeners over UDP and TCP, then checks DNS responses before changing network settings.
- **A deliberate stop.** Stop resolver restores automatic DNS before unloading Ward's dedicated resolver service.

<details>
<summary>See automatic DNS and connection details</summary>

![Ward in automatic DNS mode, showing its dim sigil and expanded connection details.](docs/images/ward-automatic.jpg)

</details>

*Screenshots show the real interface with sample network data; no personal configuration is pictured.*

Ward changes the DNS settings of the active macOS network service. It does not encrypt all network traffic, and apps with their own DNS, VPNs and managed network profiles may use a different route. Selecting automatic DNS clears custom DNS on that service; it does **not** restore previous manual DNS addresses. Record those addresses before your first toggle.

## Install on a new Mac

This is a source installation. You need an administrator account, an internet connection and a Mac supported by current [Bun](https://bun.sh/docs/installation) releases. [mise](https://mise.jdx.dev/) installs the project's tools; the menu bar app, Raycast and Tinycast are optional. The example below uses an IPv4 internet connection and supports both IPv4 and IPv6 local DNS clients.

### 1. Install the tools

Open **Terminal**. Install Apple's Command Line Tools, then finish the macOS installer before continuing:

```sh
xcode-select --install
```

If macOS says the tools are already installed, continue. Install [mise](https://mise.jdx.dev/getting-started.html) using its official installer, activate it in your shell, then open a new Terminal window:

```sh
curl https://mise.run | sh
echo 'eval "$(~/.local/bin/mise activate zsh)"' >> ~/.zshrc
```

If you already use mise, skip this step.

### 2. Download and build Ward

Choose a permanent home for the checkout. These commands use HTTPS, so no GitHub account or SSH key is needed to clone. `mise install` installs the Bun, dnscrypt-proxy and Rust versions pinned in [`mise.toml`](mise.toml); Rust is only for building the optional menu bar app:

```sh
mkdir -p ~/Applications
cd ~/Applications
git clone https://github.com/mesterM12/dns-control.git
cd dns-control
mise trust
mise install
bun --version
dnscrypt-proxy -version
bun install --frozen-lockfile
bun run build
```

The build creates `apps/web/public/app.js`, which is intentionally excluded from Git. Keep this folder in place: the login service runs directly from it, using the Bun pinned in `mise.toml`.

mise installs only the dnscrypt-proxy executable and never starts it. Ward installs and manages its own copy; two resolvers cannot own the same port. If you already run another DNS service, review the [existing-resolver guidance](docs/OPERATIONS.md#another-resolver-or-vpn-is-already-running) first.

### 3. Choose and install a resolver

The included [starter configuration](examples/cloudflare-doh.toml) explicitly uses **Cloudflare's public, non-filtering DNS-over-HTTPS service**. Review its [privacy policy](https://developers.cloudflare.com/1.1.1.1/privacy/) and the configuration before choosing it. It needs no account, API key, external rule files or downloaded resolver lists. The public endpoint stamp comes from the [DNSCrypt resolver directory](https://github.com/DNSCrypt/dnscrypt-resolvers/blob/master/v3/public-resolvers.md#cloudflare).

If that provider suits you, run these commands from the checkout:

```sh
dnscrypt-proxy -config "$PWD/examples/cloudflare-doh.toml" -check

bun run install:resolver \
  --binary "$(mise which dnscrypt-proxy)" \
  --config "$PWD/examples/cloudflare-doh.toml"
```

Approve the macOS administrator prompt. Ward validates the file, installs a root-owned resolver/configuration snapshot and a restricted helper, and leaves its resolver service disabled. **Installation does not change your DNS.** An existing installed configuration is never overwritten automatically.

Prefer your own provider? See [custom configuration](docs/OPERATIONS.md#use-your-own-resolver-configuration). No provider is selected unless you explicitly install its configuration.

### 4. Start Ward and try the sigil

```sh
bun run install:agent
open http://127.0.0.1:43173
```

The panel starts immediately and returns at login. Click the large logo to enable encrypted DNS. Ward starts its dedicated resolver, checks that it owns both loopback listeners and can answer queries, then sets your active network's DNS to `127.0.0.1` and `::1`. The panel should show **Encrypted DNS**, **Ward active** and **Running**.

Click the logo again to return to **Automatic DNS**. The resolver stays running for quick reuse; **Stop resolver** restores automatic DNS and stops it. You can start it again with the logo.

To verify resolution while encrypted mode is active:

```sh
dig @127.0.0.1 example.com A +short
dig @::1 example.com A +short
```

Both commands should return addresses. Expand **Connection details** to confirm the selected service and loopback DNS addresses. If the panel cannot switch, use the [troubleshooting and recovery guide](docs/OPERATIONS.md#troubleshooting).

## Menu bar (optional)

<table><tr>
<td><img src="docs/images/ward-menubar-encrypted.png" alt="Ward's menu bar menu with encrypted DNS active: a lit sigil, Wi-Fi and loopback DNS details, and Use Automatic DNS." width="280" /></td>
<td><img src="docs/images/ward-menubar-automatic.png" alt="Ward's menu bar menu in automatic mode: a dim sigil, network-provided DNS and Turn On Encrypted DNS." width="280" /></td>
</tr></table>

`Ward.app` puts the sigil in your menu bar: solid while encrypted DNS is active, dim for automatic DNS, and an exclamation mark when the resolver or the panel service needs attention. Its menu shows the network, DNS servers and resolver, and switches mode, stops the resolver or opens the panel. It is a [Tauri](https://tauri.app/) app written in Rust: a native tray icon and menu with no window, about 4 MB, and a client of the same local service as the panel.

With the panel service from step 4 running:

```sh
bun run setup:signing
bun run install:menubar
```

`setup:signing` creates a self-signed code-signing identity, **Ward Local Code Signing**, in your login keychain; the key never leaves this Mac and only `codesign` may use it. `install:menubar` signs `Ward.app` with it and installs it in `/Applications`. Both matter on macOS 27: unless an app is properly signed (not ad-hoc) *and* in `/Applications`, the system tracks its menu bar icon by app name instead of bundle identifier, so menu bar managers such as Ice 2 can't show, hide or open it.

This builds the app, copies it to `/Applications/Ward.app` (your account must be an administrator) and opens it at login. **Quit Ward Menu** stops it until you next log in or open the app. The build needs Apple's Command Line Tools and the Rust toolchain that `mise install` added in step 2; the Tauri CLI comes from the project's dependencies.

## Raycast or Tinycast (optional)

The extension in `apps/raycast` works in [Raycast](https://www.raycast.com/) and in [Tinycast](https://github.com/abue-ammar/tinycast). From the Ward checkout, install Node.js 24 LTS (pinned in [`apps/raycast/mise.toml`](apps/raycast/mise.toml)) and the extension's dependencies:

```sh
cd apps/raycast
mise trust
mise install
npm ci
```

- **Raycast:** run `npm run dev` with Raycast open. Once Ward's commands appear in Raycast, stop the watcher with **Ctrl-C**; the extension stays installed.
- **Tinycast:** run `npm run build`, then choose **Settings → Extensions → Install New → Add from folder** in Tinycast and select `apps/raycast/dist`.

Keep Ward's local panel service running for these commands to work.

| Command | What it does |
| --- | --- |
| **Ward: Status** | Show network, DNS mode and resolver status |
| **Ward: Toggle DNS** | Switch between encrypted and automatic DNS |
| **Ward: Encrypted** | Start/check the resolver and select local DNS |
| **Ward: Automatic** | Restore network-provided DNS |
| **Ward: Open Panel** | Open the local control panel |

This is a local extension. No Raycast Store username, account or publication is required to build and lint it.

## How it runs

The panel, the menu bar app and the launcher extension all talk to one Bun service bound only to `127.0.0.1` and `::1`, and only that service calls the root-owned helper, with one of three accepted actions: `enable`, `disable` and `stop`. Changes need no credentials, since everything runs on your Mac; the service only refuses a change that another website triggers in your browser (a request whose `Origin` is a different site). The installer grants the installing macOS user passwordless access to those exact helper actions, rather than unrestricted administrator commands. Ordinary toggles do not ask for or store passwords.

The dedicated dnscrypt-proxy daemon runs as root using a root-owned binary and configuration in `/Library/Application Support/DNS Control`. Its launchd label is `com.local.dnscrypt-proxy`; the panel's user service is `com.local.dns-control` and the menu bar app's is `com.local.ward-menubar`. The repository and internal identifiers retain the original `dns-control` name.

### Repository layout

| Path | Contents |
| --- | --- |
| `apps/server` | The local control service (Bun): status, DNS changes and the panel's files |
| `apps/web` | The browser panel: HTML, CSS and its TypeScript client |
| `apps/menubar` | The menu bar app (Tauri; Rust in `src-tauri`) |
| `apps/raycast` | The Raycast/Tinycast extension (npm) |
| `packages/api` | `@ward/api`: the status contract, labels and HTTP client every app shares |
| `system/helper` | The root helper and its mocked tests |
| `system/install` | Installers for the resolver, helper, panel agent and menu bar app |

Bun workspaces cover everything except `apps/raycast`, which keeps npm because Raycast's build tools expect it; it uses `@ward/api` through a `file:` dependency.

See [maintenance, installed paths and removal](docs/OPERATIONS.md) before changing the resolver, moving the checkout or uninstalling Ward. Keep private provider settings and logs local; the shared example contains only a public endpoint.

## Development

```sh
bun install --frozen-lockfile
bun run check
bun run test
```

`check` builds the browser and server; `bun run build:menubar` builds `apps/menubar/src-tauri/target/release/bundle/macos/Ward.app`. `bun run test` covers the shared API contract, the server's change rule, installer safeguards, client behavior and mocked privileged-helper scenarios without changing live DNS. The helper tests also require Python 3; check `python3 --version` (Apple's Command Line Tools normally provide it), or install it with `mise use -g python`. `bun run test:menubar` runs the menu bar app's Rust tests: its menu, its HTTP requests and the shared status fixtures in `packages/api/fixtures`.

For a foreground panel, stop the installed panel agent first to free port 43173, then run `bun run start` from the checkout. See [foreground development](docs/OPERATIONS.md#foreground-development).

For the Raycast/Tinycast extension, from `apps/raycast/`:

```sh
npm run lint
npm run build
npx tsc --noEmit
```

Local lint uses ESLint and Prettier without Store profile validation. `npm run lint:store` is only for a future Store submission and requires valid Store metadata, including a registered username in the manifest's `author` field.

## License & credits

[MIT](LICENSE). Ward uses [dnscrypt-proxy](https://github.com/DNSCrypt/dnscrypt-proxy) and builds its menu bar app with [Tauri](https://tauri.app/). The interface bundles [Geist](apps/web/public/fonts/geist-LICENSE.txt) and [JetBrains Mono](apps/web/public/fonts/jetbrains-mono-LICENSE.txt) under the SIL Open Font License.
