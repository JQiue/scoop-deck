# ScoopDeck — agent notes

Windows-only Scoop package manager UI. TSX (nsh) for the UI, Rust for anything touching Scoop.

## Commands

- `nsh run` — dev host; TSX hot-reloads, Rust edits rebuild and restart the host. Run from the repo root.
- `nsh check` — TS typecheck + `cargo check`; regenerates `.nsh/` types and host crates. Run after changing exported Rust types/functions.
- `nsh test` — Rust unit tests + headless `ui/App.test.tsx`. UI tests mock `scoop-deck/native`, so no local Scoop install or bucket is needed.
- Ignored tests (real Scoop cache / desktop / network):
  `cargo test --manifest-path .nsh\rust\Cargo.toml -p scoop-deck -- --ignored`
- `nsh add nsh-omarchy@0.5.0` — installs/locks the component nshm (`nsh.json` `dependencies`, `nsh.lock`). Commit both changes.
- `scoop install nsh` / `scoop update nsh` — install or upgrade the nsh CLI from Scoop's `main` bucket; do not install it from an old GitHub URL manifest.
- `nsh package --target windows` — writes `.nsh\out\ScoopDeck.zip` (and a directory). An Inno Setup installer is added only when Inno Setup is installed; a local installer failure does not invalidate the zip.
- `cargo fmt` before finishing Rust edits; `nsh check` does not format.
- `python scripts/mock-scoop.py` — in-memory URL-manifest mock server for download testing: serves `/<app>.json` and generated zips at a fixed `RATE_KIB`/`DEFAULT_SIZE`. No subcommands, no state files; apps start at 0.1.0.

## Branch / CI / release

- Develop on `dev`; release on `main`. Version tags (`v*`) must point to a commit on `main`; the release workflow rejects tags elsewhere.
- CI runs on PRs, pushes to `dev` and `main`, and manual dispatch; there is no scheduled run. README/LICENSE/`docs/` changes are skipped. Concurrency is per ref (`ci-${{ github.ref }}`), so newer pushes cancel superseded runs on the same branch/PR.
- CI uses `nsh check` + `nsh test`; release packaging runs the full build.
- CI and the release workflow install the pinned nsh CLI with `native-shell/setup-nsh@v1` (`version: v0.10.1`); bump that input together with `nsh-core`/`nsh-omarchy` (nsh-core 0.10 requires Rust 1.97+). `nsh add` does not bump the direct `nsh-core` dependency in `Cargo.toml`. Keep the Cargo/nshm cache step: setup-nsh only caches the NSH distribution and optional runtime components, not `~/.nsh` project nshms.
- Release workflow checks `nsh.json` version == tag, packages, generates `scoop-deck.json` with the zip hash, and uploads zip + manifest. Do not commit a static manifest hash.
- Release notes are generated from `CHANGELOG.md` (same pattern as waline-mini): [git-cliff](https://github.com/orhun/git-cliff) is configured under `[package.metadata.git-cliff]` in `Cargo.toml`. The Release workflow installs git-cliff 2.14.2, runs `git cliff --tag <tag> --ignore-tags <tag> -o CHANGELOG.md` (the tag already exists there; `--ignore-tags` avoids a duplicate empty section), creates the GitHub release with `taiki-e/create-gh-release-action@v1` (`changelog: CHANGELOG.md`), uploads assets with `softprops/action-gh-release` (no body, so the release body is kept), then commits `CHANGELOG.md` back to `main` as `chore(release): update changelog for <tag>`. Do not edit `CHANGELOG.md` by hand. Keep commit subjects in Conventional Commit form (`feat`/`fix`/`docs`/`perf`/`refactor`/`style`/`test`/`chore`/`ci`); `chore(release)` commits are skipped, so the changelog bot commit stays out of the next release notes.
- Release artifacts are the portable `ScoopDeck.zip` and generated `scoop-deck.json`; no installer is currently guaranteed.
- Default GitHub branch is `dev`; `main` is the release branch.

## Architecture

- `App.tsx` is a one-line entry: `import "./ui/App";`. All TS/TSX source lives in `ui/`.
- `ui/App.tsx` — shell, tabs, window/tray, startup checks.
- `ui/deck.ts` — shared signals, loaders, detail/bucket actions, context.
- `ui/queue.ts` — download/install queue, progress, cancel, retry.
- `ui/filters.ts` / `ui/search.ts` — installed filters and catalog search.
- `ui/InstalledTab.tsx`, `SearchTab.tsx`, `BucketsTab.tsx`, `SettingsTab.tsx`, `DetailSheet.tsx`, `QueueIndicator.tsx`, `JobSlot.tsx`, `ErrorBanner.tsx`, `ScoopSetup.tsx` — screens/widgets.
- `ui/omarchy.ts` — central re-export of `nsh-omarchy`; import controls from here.
- `ui/errors.ts` — parses `scoopdeck:<code>:<detail>` errors and localizes the title.
- `ui/notifications.ts` — background task notifications (hidden window only); permission requested on enqueue.
- `ui/trayHint.tsx` — first-close tray explanation dialog.
- `ui/confirm.tsx` — themed `confirm()` and its `ConfirmHost` (Omarchy `Dialog`); mounted once in `ui/App.tsx`.
- `ui/toast.tsx` — `notify()` and the bottom-right `ToastHost`; icon, text and close button are vertically centered.
- `ui/tooltip.tsx` — `HintTooltip` for long or dynamic tooltip text; wraps inside 320pt instead of overflowing the bubble.
- `ui/theme.ts` / `ui/i18n.ts` — theme and language preferences in nsh `Storage`.
- `src/lib.rs` — `#[native_module("scoop-deck/native")]`, `Scoop` API, manifests, tests. `download.rs`, `process.rs`, `settings.rs` split `impl Scoop` on purpose.
- App root is the repo root (`nsh.json`, `tsconfig.json`, `.nsh/`, `target/`); all TS/TSX stays under `ui/`.
- `.nsh/` is generated and gitignored: never edit. After a major nsh upgrade delete it; stale generated crates fail with `nsh-app-…-hack`.

## nsh / Omarchy rules

- nsh 0.10 nshm: install `nsh-omarchy@0.5.0` with `nsh add nsh-omarchy@0.5.0`. Do not vendor it or add a `register_components` bridge; components are registered by their own `nsh-omarchy` native module.
- Import Omarchy controls through `./omarchy`, which re-exports from `"nsh-omarchy"`.
- Use `notify()` (backed by `ui/toast.tsx`) for transient feedback and `confirm()` from `ui/confirm.tsx` for confirmations. Do not use `nsh-omarchy`'s `Toaster`/`toast`: its icon is top-aligned and misaligns with multi-line text.
- Tooltips: use `HintTooltip` (`ui/tooltip.tsx`) for URLs, descriptions and help text so they wrap inside the bubble; Omarchy's `Tooltip` only for short static labels.
- Keep `theme.json` (copied from nsh-omarchy) as `nsh.json` `"theme"`. Switch with `setColorScheme("system" | "light" | "dark")`.
- Do not call `Omarchy.followSystem()` on Windows: it reads a Linux Omarchy theme path, falls back to Tokyo Night, and locks the app to dark.
- The installed/search/bucket lists use `nsh/base` `Table` because Omarchy table cells are text-only and cannot hold row actions/version arrows. Other UI uses Omarchy.
- Use theme tokens (`bg-background`, `border-border`, `text-muted-foreground`, `rounded-(--radius)`); never hardcode colors. Check light and dark.
- nsh reactivity: values read in a component body are evaluated once. Use `computed(...)` or read signals inside JSX props/children.
- `numberOfLines` belongs in `style={{ numberOfLines: 1 }}`, not as a prop.

## i18n

- All user-facing copy goes through `t("key")` from `ui/i18n.ts`; keys live in `locales/app.yml` with both `en` and `zh-CN`.
- Comments stay in Simplified Chinese; identifiers in English. Use `%{name}` placeholders rather than concatenation.
- Language preference (`system` / `zh-CN` / `en`) is stored under `language.preference`; theme under `theme.preference`.
- Add new UI text to both languages in the same commit. nsh `t()` has no plural support; use neutral wording or separate keys.
- Rust-produced errors are wrapped as `scoopdeck:<code>:<detail>` (`coded()` in `src/lib.rs`); `ui/errors.ts` maps `code` to a localized title and `ErrorBanner` keeps the raw detail expandable/copyable. Never translate the cancellation code: `ERR_CANCELLED` is `scoopdeck:cancelled`, checked with `parseError().code`, not by matching UI copy.
- Background task results (success/failure/batch summary) also call `notifyBackground()` from `ui/notifications.ts` when the main window is hidden; notifications permission is requested when a job is enqueued. Notification press brings the main window back.

## Testing and responsive checks

- UI tests live in `ui/App.test.tsx` and `open("../App.tsx")`; opening `./App.tsx` makes nsh treat `ui/` as the app root and miss root `locales/`.
- They stub `scoop-deck/native` (`Scoop.available`, `Scoop.catalog`, etc.) and assert the catalog count; update the fixture and assertions together.
- Wait for the catalog to load before typing in the search test; input sent during loading is dropped.
- Layout: tables switch to cards and setting rows stack below `900` points (`COMPACT_WIDTH` in `ui/ui.tsx`). Verify both layouts after UI changes.
- `nsh test` builds a headless runner first; the tests themselves are fast. `nsh check` does not format.

## Scoop integration invariants

- Install/update: our downloader populates Scoop's cache, then `scoop install|update` verifies/extracts/links. Cache name must match `<app>#<version>#<sha256(raw url incl. fragment)[0..7]><ext>` exactly; write `<name>.download` then rename.
- URL-manifest installs skip prefetch: the Search tab's dialog calls `Scoop.installUrl(url, name)` (`scoop install <url>`); `name` is the manifest file's stem, and the queue keeps `job.url` so retries stay URL installs. Progress is parsed from Scoop's output.
- If prefetch fails, always let Scoop download; never fail the install because prefetch failed.
- Settings read/write `%USERPROFILE%\.config\scoop\config.json` directly (atomic, preserve unknown keys); only `FLAG_KEYS`/`TEXT_KEYS` in `src/lib.rs` are writable. `use_sqlite_cache` is intentionally excluded.
- Downloads run in parallel (`MAX_DOWNLOADS = 3`) but install/uninstall is serial. `CURRENT_CHILD`/`CURRENT_JOB` and per-app flags enforce this.
- Read both manifest families: `scoop-manifest.json`/`scoop-install.json` and legacy `manifest.json`/`install.json`.
- Self-update: never run `scoop update` in-process for the running ScoopDeck app; Scoop's running-process check aborts it. `Scoop.isSelf(name)` detects the running app, and `Scoop.selfUpdate(name)` spawns a detached PowerShell helper that waits for the app to exit, runs `scoop update <name>`, verifies the version changed, shows a MessageBox on failure, and restarts the new exe. `updateAll` updates other apps first and only schedules the self-update helper when the batch finishes with no failures or cancellations (`onIdle` from `queue.ts`); otherwise it shows `deck.selfUpdateDeferred`.
- Cancel only during `preparing`/`downloading`/`waiting`; never kill Scoop in `verifying`/`extracting`/`finalizing`. Uninstall has no cancel.
- `cleanup_partial` removes incomplete version dirs and `.download` files, never the `current` target.
- Catalog cache: `%LOCALAPPDATA%\ScoopDeck\catalog.json`, keyed by bucket git HEAD; delete to force a rescan.
- Installed startup snapshot: `%LOCALAPPDATA%\ScoopDeck\installed.json`, written after each successful `installed()`; `installedCached()` is only a first-paint cache and the UI always refreshes with `installed()`. `get_installed_app` scans apps in parallel (up to 8 threads); URL-installed apps still fetch their remote manifest during the refresh. A missing/corrupt snapshot just falls back to the normal loading text.
- Scoop behavior source of truth: `%USERPROFILE%\scoop\apps\scoop\current\lib\*.ps1`.

## Conventions

- Keep files split by screen/concern; no extra abstractions beyond nsh + local signals.
- Settings rows: a label that needs explaining carries a small decorative `info` icon whose tooltip holds the text (hover only, not in the Tab order); omit it when the label and control already say it (theme, language, debug). Keep a second line only for live status (last update time, cache path, exported path).
- Settings sections are a controlled Omarchy `Accordion` (`multiple`); common sections (appearance, download, update) open by default, the rest collapsed, open state stored under `settings.openSections`. Add new sections as `AccordionItem`s.
- Detail sheet shows core facts first (version, source, installed, update, size, install path) and puts manifest-only fields in the collapsible `Manifest details` section.
- Keyboard shortcuts: `Ctrl+F` focuses the active page's input (Search/Installed/Buckets), `Ctrl+1..4` switches tabs, `F5` reloads installed/buckets/catalog, `Escape` clears the Search/Installed query (dialogs/popovers handle their own Escape first). Bind with `keymap` from `nsh`; bindings in a component body go away with it.
- URL manifest installs derive and validate the app name (`manifestUrlName`, letters/digits/`. _ + -`); the URL dialog shows `Will install as <name>` and disables Install until valid. Manifest-sourced `homepage` links only render as links when `isUrlSource()` (http/https) is true.
- First window close shows `TrayHintHost` (`tray.hintShown` in Storage) with Minimize / Quit; backdrop click and Escape dismiss it and leave the window open, and only Minimize hides to tray. After that closing hides to tray directly. Tray menu still has Quit.
- Installed row actions: update is on the left, uninstall (trash) on the right; when there is no update job and no update available, the update group is omitted entirely (an empty flex item would add the gap and push the trash icon right). Both icon buttons carry Tooltips and use the neutral variant; danger styling belongs to the confirm dialog.
- The Update badge in the Installed table/cards sits in a self-center wrapper because Omarchy `Badge` sets `self_start` internally.
- Windows 10 1809+/11 only; no Node/npm. `nsh` owns build, typecheck, test, package.
- Docs are English (`README.md`) and Simplified Chinese (`README.zh-CN.md`); keep install/release instructions in sync.
