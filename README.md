# ScoopDeck

English | [简体中文](./README.zh-CN.md)

![GitHub Release](https://img.shields.io/github/v/release/JQiue/scoop-deck)
![GitHub Issues or Pull Requests](https://img.shields.io/github/issues/JQiue/scoop-deck)
![GitHub commit activity](https://img.shields.io/github/commit-activity/t/JQiue/scoop-deck)
![GitHub Downloads (all assets, all releases)](https://img.shields.io/github/downloads/JQiue/scoop-deck/total)
![GitHub License](https://img.shields.io/github/license/JQiue/scoop-deck)
![Code Lines](https://img.shields.io/endpoint?url=https://ghloc.vercel.app/api/JQiue/scoop-deck/badge?filter=(\.rs|\.tsx?)$)

A native Windows desktop GUI for the [Scoop](https://scoop.sh) package manager. The interface is built with TSX, nsh, and nsh-omarchy components; Rust reads and writes Scoop's manifests, cache, and configuration, while `scoop` performs the actual installs, updates, and uninstalls.

ScoopDeck works directly on your local Scoop environment, turning it into a searchable, filterable, queue-driven desktop app.

> Windows 10 1809+ and Windows 11. The interface supports Simplified Chinese and English, follows the Windows language by default, and can be switched in Settings.

## Screenshots

| Installed | Package details |
| --- | --- |
| ![Installed packages](docs/screenshots/installed.png) | ![Package details](docs/screenshots/details.png) |

![Settings](docs/screenshots/settings.png)

## Features

- **Local Scoop overview**: Reads installed apps and bucket manifests directly from the local Scoop environment, so the catalog always reflects what is actually available.
- **Fast package discovery**: Searches every added bucket by name and description, ranks name matches first, and caps the rendered list to keep large catalogs responsive.
- **Detailed package context**: Brings manifest information and local install state into a side sheet, with one-click package-name copying.
- **Install from URL**: Installs a package from a Scoop manifest URL, prefetches it with ScoopDeck's downloader, and keeps that URL as its update source.
- **Parallel downloads, serial installs**: Fetches up to three packages at once, then runs installs and uninstalls one at a time with stage and percentage feedback.
- **Safe task control**: Cancels queued and downloading jobs; once verification, extraction, or finalization starts, the job runs to completion. Failed jobs can be retried or ignored.
- **Bucket management**: Adds known or custom buckets, edits their source URLs, and removes them while leaving installed apps in place.
- **Scoop settings and maintenance**: Centralizes common Scoop configuration, Scoopfile backup and restore, and cache cleanup.
- **Desktop-native behavior**: Runs as a single instance, restores the last window placement, and turns tables into cards in narrow windows.

## Installation

### Requirements

- Windows 10 1809+ or Windows 11.
- [Scoop](https://scoop.sh) installed and available on `PATH`. ScoopDeck also checks the default install path.

### Install with Scoop

The latest release includes a generated `scoop-deck.json` manifest with the archive hash. Installing through it also creates a Start menu shortcut:

```powershell
scoop install https://github.com/JQiue/scoop-deck/releases/latest/download/scoop-deck.json
```

Update later with:

```powershell
scoop update scoop-deck
```

### Download from GitHub Releases

Download `ScoopDeck.zip` from the [latest release](https://github.com/JQiue/scoop-deck/releases/latest), or from PowerShell:

```powershell
Invoke-WebRequest "https://github.com/JQiue/scoop-deck/releases/latest/download/ScoopDeck.zip" -OutFile ScoopDeck.zip
Expand-Archive ScoopDeck.zip -DestinationPath .
.\ScoopDeck\ScoopDeck.exe
```

Keep the `nsh/` folder next to `ScoopDeck.exe` and run the extracted copy. To verify the archive, compare its SHA-256 with the `hash` in the release's `scoop-deck.json`:

```powershell
(Get-FileHash .\ScoopDeck.zip -Algorithm SHA256).Hash.ToLower()
```

Windows SmartScreen may warn; continue only after the hash matches.

## How It Works and Data Files

- **Installed list**: reads the manifests under `<Scoop Root>\apps\<app>\current` using both the new and legacy filename pairs, in parallel per app. Latest versions come from bucket manifests; URL-installed apps try the remote manifest first and fall back to the local one. The last snapshot is cached in `installed.json` and shown immediately at startup while the list refreshes in the background.
- **Catalog cache**: scans every bucket's manifests and caches the result by git `HEAD`, or by directory modification time for non-git buckets.
- **Prefetch**: resolves the download URL for the target architecture and writes into Scoop's cache using its exact filename rule, `<app>#<version>#<sha256(raw url with fragment)[0..7]><ext>`. It writes `<name>.download`, verifies the manifest hash when available, renames the file, then lets Scoop install or update the package. If any step fails, Scoop downloads the file itself.
- **Progress**: parses redirected Scoop output for the download total and the Verifying, Extracting, and Finalizing stages while watching the cache file grow.
- **Self-update**: updating ScoopDeck itself closes the app, runs `scoop update scoop-deck` in an external helper, and restarts the new version automatically. When updating all apps, ScoopDeck itself is updated last and only if the other updates had no failures or cancellations.
- **Settings writes**: rewrites Scoop's config file with an atomic replace that preserves unknown keys. Only whitelisted flags and text keys are writable.

### Data and state paths

| Path | Purpose |
| --- | --- |
| `%USERPROFILE%\.config\scoop\config.json` | Scoop configuration. |
| `%LOCALAPPDATA%\ScoopDeck\settings.json` | ScoopDeck settings. |
| `%LOCALAPPDATA%\ScoopDeck\catalog.json` | Cached package catalog. |
| `%LOCALAPPDATA%\ScoopDeck\installed.json` | Last installed-apps snapshot shown instantly at startup while refreshing. |
| `%APPDATA%\io.github.jqiue.scoopdeck\storage.json` | UI state: window placement, theme, and language. |
| `<Scoop Root>\cache\` | Scoop download cache, usually `%USERPROFILE%\scoop\cache`. |

## Development

Building requires Rust 1.97+ with the MSVC toolchain and nsh 0.10.1+.

| Command | Description |
| --- | --- |
| `nsh run` | Start the dev host; TSX hot-reloads and Rust edits rebuild and restart the host. |
| `nsh check` | TypeScript typecheck and `cargo check`; regenerates `.nsh/` types and host crates. |
| `nsh test` | Rust unit tests and the headless `ui/App.test.tsx` suite. |
| `nsh package --target windows` | Package the Windows app under `.nsh\out`. |
| `nsh add nsh-omarchy@0.5.0` | Install the pinned nshm dependency in `nsh.json`. |
| `cargo fmt` | Format Rust code. |

Tests that use the network, real Scoop cache, or desktop dialogs are ignored by default:

```powershell
cargo test --manifest-path .nsh\rust\Cargo.toml -p scoop-deck -- --ignored
```

```text
.
├─ App.tsx                 # nsh entry, imports ui/App
├─ nsh.json / nsh.lock     # App manifest and locked nshm dependencies
├─ theme.json              # Flexoki Light and Tokyo Night tokens
├─ locales/app.yml         # Simplified Chinese and English copy
├─ assets/                 # App icon
├─ docs/screenshots/       # README screenshots
├─ ui/
│  ├─ App.tsx              # Window, tabs, tray, startup checks
│  ├─ deck.ts              # Shared signals, loaders, and actions
│  ├─ queue.ts             # Download and install queue
│  ├─ InstalledTab.tsx     # Installed list and filters
│  ├─ SearchTab.tsx        # Catalog search
│  ├─ BucketsTab.tsx       # Bucket management
│  ├─ SettingsTab.tsx      # Settings and maintenance
│  ├─ DetailSheet.tsx      # Package details
│  ├─ QueueIndicator.tsx   # Queue status chip and popover
│  ├─ toast.tsx / tooltip.tsx # Notifications and wrapping hints
│  ├─ theme.ts / i18n.ts   # Appearance and language
│  └─ ui.tsx / types.ts    # Shared styles, helpers, and types
├─ src/
│  ├─ lib.rs               # Scoop API, manifests, catalog cache
│  ├─ download.rs          # Prefetch and hash checks
│  ├─ process.rs           # Scoop process and progress parsing
│  └─ settings.rs          # Config read/write, cache stats, import/export
└─ AGENTS.md               # Development conventions and Scoop invariants
```

Development happens on `dev`; releases merge `dev` into `main`, and version tags beginning with `v` are created only on `main`. The release workflow verifies that the tag is on `main` and that its version matches `nsh.json`, then publishes the Windows archive with a generated Scoop manifest.

CI runs on pull requests, pushes to `dev` and `main`, and manual dispatch; there are no scheduled runs. Docs-only changes are skipped, and newer pushes on the same branch cancel superseded runs.

For framework caveats and Scoop integration rules, see [AGENTS.md](AGENTS.md).

## Troubleshooting

- **No packages available yet**: add a bucket on the Buckets tab, click **Update now**, or delete `%LOCALAPPDATA%\ScoopDeck\catalog.json` and restart.
- **Download fails or stays on Waiting for data**: check the network and proxy settings, and set a **GitHub download proxy** if GitHub is slow. If prefetching fails, ScoopDeck falls back to Scoop's downloader; click the top error toast for the full message.
- **The process stays alive after closing the window**: closing hides the app to the tray so queued downloads can finish. Choose **Quit** from the tray menu to terminate it.
- **`no module scoop-deck/native` after upgrading nsh**: delete `.nsh` and rebuild.

## License

[MIT](LICENSE) © 2026 JQiue
