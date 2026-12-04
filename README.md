<p align="center">
  <img src="assets/guijam-readme.jpg" alt="GUIJam" width="560" />
</p>

<p align="center">
  <strong>Draw on your running app. Get live UI variants. Keep the one you like as a real source edit.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/guijam"><img src="https://img.shields.io/npm/v/guijam?color=0d99ff&label=npm" alt="npm version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e" alt="MIT license" /></a>
</p>

---

## Introduction

GUIJam turns the app running in your dev server into an editable canvas. Point at an element, circle it, or sketch what you want, describe the change in plain words, and GUIJam previews it live in the page before anything touches your files. When you keep a change, it lands as a minimal edit in the component that renders it, with one-click undo.

GUIJam drives the AI coding CLI you already use and are logged into, such as Claude Code, Codex or OpenCode. There are no API keys to configure and no credentials leave your machine. Everything runs only in development: production builds are the same with or without it.

## Quick start

In your app's folder, run:

```bash
npx guijam@latest init
```

`init` walks you through the setup:

1. Detects your package manager, framework and styling.
2. Adds `guijam` as a dev dependency.
3. Wires GUIJam into your framework's config, as shown in [Supported frameworks](#supported-frameworks). If the config is too dynamic to edit safely, it shows the lines to add.
4. Lists the AI coding CLIs on your machine and saves the one you pick. With OpenCode it also lets you choose the model, such as DeepSeek or GLM.
5. Runs that CLI's own login if you aren't logged in yet. GUIJam never reads your credentials.

Then start your dev server as usual, for example `npm run dev`. The GUIJam toolbar appears at the bottom right of your page.

| Tool | What to do |
|---|---|
| **Select** | Click any element. Tweak its layout, fill, radius, stroke, typography, shadows and opacity in a Figma-style panel, or drag the pink handles on the element to change its padding and gap, then **Apply**. |
| **Select** (copy style) | In an element's panel, choose **Copy style** (`Alt+Shift+C`). Then click other elements: each one previews the copied style, and **Apply** writes it. Untick groups in the paste bar to leave them out; `Esc` stops. |
| **Select** (sketch) | Click an element, then **Sketch what you want for this component**. Draw over it and describe the change: the sketch goes to the AI with your prompt, and the AI changes that component to match. |
| **Draw** | Circle an element and describe the change. Pick one of three live variants and **Use** it. Up to three drawings can generate at once, each behind a numbered badge. |
| **Draw** (sketch) | Sketch a card, a section or an icon where you want it. GUIJam works out the component and where it goes. |
| **History** | Lists every change GUIJam applied in this project, newest first. **Undo** any one of them, even an older one in a file you changed since, and **Redo** it later. Changes made on other pages show under **All pages** and open their page. |
| **Ask** | Ask a question about what you see, such as "what's the path of this image?" |

Padding and gap handles snap to your spacing scale (`p-4`, `p-5`…). Hold `Shift` to move them by one pixel, or `Alt` to change the opposite side too. They also take the arrow keys.

Every applied change shows an **Undo** for 10 seconds, and `Alt+Shift+M` hides the toolbar. Drag any panel by its header to move it out of the way (double-click the header to put it back), and once a drawing's variants show, the eye next to the close button hides your strokes so you can see the variant.

Modals, popovers, menus and tooltips stay open while you use GUIJam on them, including the browser's own `<dialog>` and `popover`: open one, then pick a tool. A tooltip you hover can't wait for a click on the toolbar, so hover it and press `Alt+Shift+S` or `Alt+Shift+D` instead. While a panel is open, the page stops reacting to the mouse hovering, so a tooltip you picked stays open. A tooltip made only with CSS `:hover` still closes when the pointer leaves it; select its trigger instead.

See [Commands](#commands) for everything else, including how to switch the AI tool.

## Commands

Run these in your app's folder.

| Command | What it does |
|---|---|
| `npx guijam init` | Sets up GUIJam: adds the package, wires your framework's config, and picks your AI tool and logs it in. Safe to run again. |
| `npx guijam doctor` | Checks Node, your framework, the config wiring, the `gjd` daemon and your AI tool's login. |
| `npx guijam doctor --probe` | Also sends one short test request to your AI tool, to show it answers. Spends a few tokens. |
| `npx guijam update` | Installs the newest guijam with your package manager. Restart the dev server afterwards. |
| `npx guijam provider list` | Lists the AI coding CLIs GUIJam can drive, and whether each is installed and logged in. |
| `npx guijam provider use <id>` | Switches the AI tool: `claude-code`, `codex`, `opencode`, `qwen-code` or `gemini-cli`. |
| `npx guijam provider use opencode --model <id>` | With OpenCode, also picks the model, such as `deepseek/deepseek-chat`. |
| `npx guijam provider use <id> --effort <level>` | Fixes how hard the AI tool thinks: `low`, `medium` or `high`. Without it, GUIJam uses low for small edits and questions and medium for sketches and open-ended changes. Claude Code and Codex use it. |
| `npx guijam figma login` | Saves a Figma personal access token so GUIJam can read frames you link. It is checked with Figma, then kept in Windows Credential Manager, or in `~/.config/guijam/figma-token` (readable only by you) on macOS and Linux. |
| `npx guijam figma status` | Shows whether a token is saved and Figma accepts it. Add `--json` for scripts. |
| `npx guijam figma logout` | Forgets the saved Figma token. |
| `npx guijam --help` | Shows every command and option. |

Options for `init`:

| Option | What it does |
|---|---|
| `-y`, `--yes` | Uses the defaults instead of asking |
| `--provider <id>` | The AI tool to use |
| `--model <id>` | The model to use with it |
| `--skip-install` | Doesn't add `guijam` to `package.json` |
| `--cwd <dir>` | Runs in another folder |

The AI tool you pick is saved for your user in `~/.config/guijam/config.toml`, applies to every project, and takes effect on your next request without restarting the dev server.

### In the page

| Key | What it does |
|---|---|
| `Esc` | Closes the open panel, then leaves the active tool. The page doesn't see it while GUIJam uses it. |
| `Alt+Shift+S` | Starts or leaves Select |
| `Alt+Shift+D` | Starts or leaves Draw |
| `Alt+Shift+H` | Opens or closes History |
| `Alt+Shift+M` | Hides or shows the toolbar |
| `Alt+Shift+C` | Copies the selected element's style so you can paste it onto other elements |

### Settings

| Variable | What it does |
|---|---|
| `GUIJAM_GJD_BIN` | Path to a `gjd` binary to use instead of the one installed from npm |
| `GUIJAM_BROWSER` | Path to the Chromium-based browser that takes screenshots of links in your prompts. By default GUIJam finds Chrome, Brave, Edge or Chromium. |
| `XDG_CONFIG_HOME` | Moves the saved AI tool choice to `$XDG_CONFIG_HOME/guijam/config.toml`. Without it, the choice is saved in `~/.config/guijam/` on macOS and Linux and in `%APPDATA%\guijam\` on Windows. |
| `GUIJAM_FIGMA_TOKEN` | A Figma personal access token to use instead of the saved one |
| `GUIJAM_FIGMA_API` | Base URL of the Figma REST API, for tests. Defaults to `https://api.figma.com`. |
| `GUIJAM_SPEECH_MODEL` | Path to a whisper.cpp model file for voice prompts, used instead of the built-in one |
| `GUIJAM_NO_UPDATE_CHECK` | Set to `1` to stop the daily check for a newer guijam. The check is also off in CI. |

GUIJam keeps its run state, logs and undo journal in `.guijam/` in your project. `init` adds that folder to `.gitignore`.

Once a day, when the dev server starts, GUIJam asks npm for the newest guijam version number and prints one line if yours is older. It sends nothing about your project, and keeps the answer in `.guijam/update-check.json`.

## Supported frameworks

| Framework | What `init` adds | Previews |
|---|---|---|
| Vite 6, 7 or 8 with React, Preact, Solid, Vue or Svelte | `guijam()` first in `vite.config` | Live, through hot reload |
| Laravel, Inertia, or any backend that renders the HTML | `guijam()` first in `vite.config` | Live. GUIJam loads from your Vite script entries. |
| SvelteKit | `guijam()` before `sveltekit()` | Live |
| Nuxt 4 | `'guijam/nuxt'` in `modules` | Live |
| React Router 7 or 8, framework mode | `guijam()` before `reactRouter()` | Live |
| SolidStart 2 (needs Node 24) | `guijam()` before `solidStart()` | Live |
| Astro 7 | `guijam()` from `guijam/astro` in `integrations` | Fine-tune changes the page in place. AI variants re-render the page, and the panel comes back after the reload. Islands update live. |
| Next.js 16.3 or later, App Router, Turbopack or webpack | `withGuijam(...)` from `guijam/next` around your config | Live, for client and server components |

**Styling.** Fine-tune writes Tailwind CSS classes when your project uses Tailwind, `color` and `rounded` props on Vuetify components, and inline styles everywhere else. Draw and Ask work with any CSS.

**Not supported yet:** Windows on Arm, Angular, SolidStart 1 (vinxi) and the Next.js Pages Router. In Next.js, a sketch that would create new component files can't be previewed yet.

### Requirements

- Node `^20.19.0` or `>=22.12.0` on macOS (Apple silicon or Intel), Linux (x64 or arm64) or Windows (x64). SolidStart 2 itself needs Node 24.
- One of the frameworks above.
- An AI coding CLI, installed and logged in: [Claude Code](https://claude.com/claude-code), [Codex](https://github.com/openai/codex), [OpenCode](https://opencode.ai), [Gemini CLI](https://github.com/google-gemini/gemini-cli) or [Qwen Code](https://github.com/QwenLM/qwen-code). `init` helps you pick one and log in, and `npx guijam doctor --probe` shows whether it answers.
  - OpenCode needs a key for the model you pick, added with `opencode auth login` (for example DeepSeek, OpenRouter or OpenCode Zen). OpenCode's free `opencode/*` models only answer OpenCode itself, and an OpenCode Zen model must be switched on in the Zen console, with credit.
  - Gemini CLI needs a `GEMINI_API_KEY` (from [AI Studio](https://aistudio.google.com/apikey)) chosen with `gemini`, then `/auth`, then "Use Gemini API Key". Google no longer serves Gemini CLI to a personal Google login. GUIJam uses `gemini-3-flash-preview` unless you pick another model with `npx guijam provider use gemini-cli --model <id>`.
  - Qwen Code needs a Qwen plan or another provider's key, set with `qwen`, then `/auth`. Qwen's free OAuth tier ended on 2026-04-15.

### Pages rendered by a backend

With Laravel's `@vite` directive, Inertia, or any server that renders the HTML itself, Vite never sees an `index.html`. GUIJam then loads from the script entries in `build.rollupOptions.input`, which `laravel-vite-plugin` already sets. No extra setup is needed.

## Core features

- **Source-mapped elements.** Every element knows the file, line and column that rendered it, in JSX, Vue, Svelte and Astro templates, including polymorphic components such as `asChild` buttons and Vue component usages.
- **Live previews, never written early.** Previews are served from memory through Vite's module graph or, in Next.js, through files GUIJam keeps in `.guijam/`. Switching between variants never changes your source files.
- **Fine-tune like a design tool.** The panel reads the element's real classes and styles: padding and gap, fill, radius, stroke, typography, drop and inner shadows, and opacity. It prefers your theme tokens (`text-lg`, `shadow-sm`, `p-4`), writes the shortest form (`px-6 pt-4 pb-3`), and changes one line, with no AI.
- **Speak your prompt.** Click the mic in the Ask AI panel and say what to change. When you stop talking, GUIJam counts down for a second, then sends it. Speech is turned into text on your machine by the whisper.cpp built into `gjd`, with no extra install. `npx guijam speech setup` downloads a larger model (547 MB) that is more accurate, best on Apple silicon.
- **Three variants per request, as they arrive.** GUIJam asks your CLI for three takes at once, one per run, and shows each the moment it is ready. The first one previews right away; you can switch, Use or Discard before the others land. The wait it quotes comes from your own recent runs with the same tool and model.
- **Exact edits without AI.** Prompts like "make it blue and pill-shaped", "bold" or "padding 16px" become a precise edit instantly, with no model call. Ask for AI variations when you want them.
- **Answers, not just edits.** Ask about an element and get an answer that points at the files involved.
- **References across the page.** "Use the image from the navbar here" works, because GUIJam indexes your project's assets and the page you are looking at.
- **Sketch to UI.** Rough out a layout or an icon. GUIJam sends the sketch and a screenshot of the page, then places the new markup in the right component. A self-contained piece becomes one component file, split into atoms and molecules only when its parts are reused.
- **Sketch over a component.** Select an element and draw on it what you want: a new shape, an icon, an arrow at the part to change. The AI gets the page, a close-up of the element with your strokes and your prompt, and changes that component instead of adding a new one.
- **Inspiration and links.** Paste or drop images next to your prompt, or paste up to 5 links. GUIJam reads each page's text, colors, fonts and code examples, follows up to 2 links on the same site one level deep, and takes a screenshot with your installed Chromium browser. Pages built by JavaScript are read in that browser. Links to code on GitHub, GitLab or a gist send the file itself.
- **Figma frames as references.** Paste a link to a Figma frame (Copy link to selection) and the variants match it: layout, auto layout, spacing, colors, type and text, mapped to your theme tokens and components. GUIJam reads up to 2 frames with your own token (`npx guijam figma login`) before the AI runs, and stops with the reason if a frame can't be read, so no tokens are spent.
- **3D and motion when asked.** Requests that need three.js, Motion or GSAP can use them, after you approve the install.
- **Safe writes.** Edits are journaled with the exact previous bytes, conflicts with your own unsaved work are refused, and undo restores files exactly.
- **Undo any change, in any order.** History undoes one change and keeps everything written after it, including your own edits elsewhere in the file. When a later change touched the same lines, it names that change instead of guessing.
- **Your CLI, your login.** GUIJam runs the provider CLI headlessly with no write tools and never reads its credentials.

## Jira (optional)

GUIJam can work from Jira tickets and report back to them. Your Jira admin [installs GUIJam for Jira](https://developer.atlassian.com/console/install/9f6e7bd4-561f-42c1-967c-534533ca84fd?signature=AYABeNHZxmIIzqskV6bj6ZDb2BwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB9X7SgA05cnObTkvhYN1xbQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNEhzAe7TPWDBVqk6wIBEIA7keQSd6CapbYmtUGdkeKKsGD9awYJ3ooCpMpwMF2EDUNbpBp%2F9PeiHpLYzLpKRCnH1ToDtNvaJyOei0kAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEaeJ%2BkdCobmSDv47DLtIySAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMGEExVBpjK5bbUYmTAgEQgDvy5cWJv19sweBbrSFr5C3xdwywv%2BBv20pRtihL1aMr7o8uQnVvR9vasue1xGfDidyWyh8RzUzmiGXFBQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWqyfoA4bYp55SbOGUdCdOkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwmXimEV%2FsYgm0GihwCARCAO2yT52i7N%2B%2BDNBN%2F2F87pJutoitrvTBVazhVeMuRbv%2BmP8xV9sDbTccsGcHKl%2BfdohjSFjjtL%2BQGx983AgAAAAAMAAAQAAAAAAAAAAAAAAAAAKlWUN4JXPX85evX3RKxCVz%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLbFlcEhVS0TGlPnle4N%2FWi6ZPs4%2FxogfU6%2BLKHwDp0vbTyhpPRk4JYHRWIvoxpoJGa%2F4o%2Fn8CSg1cuvGh0MKv91WQ%3D&product=jira) once per site ([source](https://github.com/francistinao/gui-jam/tree/main/integrations/jira-forge)), then each developer pairs once:

```bash
npx guijam jira pair <code>   # the code comes from Pair GUIJam in any ticket's GUIJam panel
```

- **Tickets in.** In the Select or Draw panel, choose **Link a Jira ticket**. The ticket's text and screenshots become the prompt; edit it or keep it.
- **Results out.** When you apply a change, GUIJam posts it to the ticket once Undo is no longer offered (10 seconds): before and after screenshots, the element's file and line, the diff, and optionally a status move such as In Review. Undo before then and nothing is posted; undo later and the ticket says it was reverted.
- **Report to Jira.** QA and designers running the app can file a ticket from any element. The screenshot, file and line, and page address are added for them.
- **For the team in Jira.** The GUIJam panel on each ticket shows the result without running GUIJam, and `guijamStatus = queued` finds tickets waiting for a developer.

Privacy: with Jira paired, GUIJam sends the screenshots and diffs of changes you link, only to your own Jira site, through the app your admin installed. Your Atlassian password and API tokens are never on your machine; GUIJam keeps only a pairing token, revocable from Jira, in `~/.config/guijam/trackers.toml` (readable only by you). The Jira app makes no AI calls.

## Architecture

```
 Browser                       Dev server                      gjd daemon (Rust)               Provider CLI
┌──────────────────┐        ┌────────────────────────┐   WS    ┌───────────────────────┐ stdio ┌──────────────┐
│ GUIJam widget    │◀──────▶│ guijam() plugin, or    │◀───────▶│ inspect · patch ·     │◀─────▶│ Your AI CLI  │
│ in a shadow root │        │ withGuijam() in Next   │  token  │ journal · routing ·   │       │ (headless)   │
└──────────────────┘        └────────────────────────┘         │ providers             │       └──────────────┘
                                                               └───────────────────────┘
```

- **The widget** lives in a shadow root, so your app's styles never leak into it and its styles never leak out. It talks only to your dev server: Vite's hot-reload channel, or a localhost relay in Next.js.
- **The Vite plugin** adds source locations to elements, serves previews from memory in place of the files on disk, and reports whether each hot update succeeded.
- **In Next.js**, `withGuijam()` adds a loader that marks elements and serves previews, loads the toolbar through `instrumentationClientInject`, and starts a relay on localhost that connects the page to `gjd` with a per-session token.
- **The `gjd` daemon** is the only process that writes to your project. It reads the element's source, routes each request, runs your CLI, validates every proposed edit against the current file, and journals each commit for undo. It listens on localhost only and requires a per-session token.
- **Your CLI** receives the relevant code inline and answers with structured edits. It is never given tools that can change files.

## Development

Requirements: Node 22.18 or later, pnpm 10, Rust (the pinned toolchain in `rust-toolchain.toml` is installed by rustup), and CMake with a C++ compiler, which build the whisper.cpp inside `gjd`. A `gjd` built from source has no speech model next to it: set `GUIJAM_SPEECH_MODEL=$(node scripts/speech-model.mjs)` to try voice prompts.

```bash
git clone https://github.com/francistinao/gui-jam.git
cd gui-jam
pnpm install
pnpm exec playwright install chromium
cargo build -p gjd-daemon
pnpm build
```

Run the example app against your own checkout:

```bash
GUIJAM_GJD_BIN=$PWD/target/debug/gjd pnpm --filter small-react-tailwind4 dev
```

Try GUIJam in one of your own Vite apps without changing its tracked files, then remove it again:

```bash
scripts/try-guijam.sh setup ../my-app
scripts/try-guijam.sh clean ../my-app
```

Create fresh apps for every supported framework with their official starters and a real `guijam init`, then test them all:

```bash
scripts/playground.sh
pnpm test:playground
```

Try the setup CLI on any app:

```bash
GUIJAM_GJD_BIN=$PWD/target/debug/gjd node packages/guijam/dist/cli.js init --skip-install --cwd ../my-app
```

Run every check the CI runs, stopping at the first failure:

```bash
scripts/gate.sh
```

| Command | What it does |
|---|---|
| `pnpm build` | Builds every package; the fixtures use the built output |
| `pnpm check` | Lints and formats with Biome |
| `pnpm typecheck` | Type-checks the packages and the fixtures |
| `pnpm test` | Runs the unit tests (Vitest) |
| `pnpm test:e2e` | Builds, then runs the browser tests (Playwright) against the fixtures |
| `pnpm test:playground` | Builds, then runs the browser tests against the apps `scripts/playground.sh` creates |
| `pnpm contracts:gen` | Regenerates the TypeScript and Rust types from `contracts/` |
| `pnpm contracts:check` | Fails if the generated contracts are out of date |
| `cargo fmt --all --check` | Checks Rust formatting |
| `cargo clippy --workspace --all-targets -- -D warnings` | Lints the Rust code |
| `cargo test --workspace` | Runs the Rust tests |
| `scripts/smoke-package.sh` | Packs `guijam`, installs it outside the workspace, and checks that it loads and type-checks |
| `scripts/try-guijam.sh setup\|clean <app>` | Adds GUIJam to one of your Vite apps without touching tracked files, or removes it |
| `scripts/playground.sh [app]` | Creates or refreshes the playground apps; `GUIJAM_SPEC=guijam@X.Y.Z` installs a published version |
| `cargo run -p gjd-daemon -- provider list` | Lists the AI CLIs as the daemon sees them |
| `cargo run -p gjd-daemon -- provider test claude-code --runs 5` | Runs a real CLI five times and reports timings (spends tokens) |
| `GUIJAM_LIVE_PROVIDER=<id> pnpm exec playwright test tests/e2e/live-provider.spec.ts` | Runs a real Draw and a question through the widget with a real AI tool; `GUIJAM_LIVE_MODEL` picks the model (spends tokens) |

| Path | What it is |
|---|---|
| `packages/guijam` | The published package: `guijam/vite`, `guijam/nuxt`, `guijam/astro`, `guijam/next` and the `guijam` CLI |
| `packages/vite-plugin` | Source locations, in-memory previews, hot-update tracking, and the Next.js loader and relay |
| `packages/overlay` | The browser widget (React in a shadow root) |
| `packages/contracts-ts` | TypeScript types generated from `contracts/` |
| `contracts/` | JSON Schemas shared by every process |
| `crates/gjd-core` | Source inspection, the patch engine and the journal |
| `crates/gjd-providers` | Provider CLI adapters |
| `crates/gjd-daemon` | The `gjd` binary |
| `fixtures/` | Apps the tests run against |
| `tests/e2e/` | Playwright suites |
| `tests/playground/` | Playwright suite for the apps `scripts/playground.sh` creates |

### Releasing

Versions come from the release tag; nothing in the repo needs a version bump.

1. Publish a GitHub release tagged `vX.Y.Z-rc.N` and marked as a pre-release. CI runs every check on the tag, builds `gjd` for macOS (arm64, x64), Linux (x64, arm64) and Windows (x64), publishes it as `@guijam/gjd-<os>-<arch>` packages, which `guijam` installs as optional dependencies, then publishes `guijam` under the `next` dist-tag. Packages already on npm are skipped, so a failed release can be run again.
2. Try it from npm: `npx guijam@next init` in an app, or `GUIJAM_SPEC=guijam@X.Y.Z-rc.N scripts/playground.sh` followed by `pnpm test:playground`.
3. Publish the release `vX.Y.Z` to move `latest`.

npm requires two-factor authentication to publish. For CI, either set up npm trusted publishing on each of the six packages (GitHub Actions, workflow `release.yml`, environment `npm`), or store a granular token with "Bypass two-factor authentication" as the `NPM_TOKEN` secret. The `npm-check` workflow (Actions, then Run workflow) confirms that the token works and belongs to the `guijam` organization, and publishes nothing.

## Credits

- [FigUI](https://github.com/anxndsgn/figui) by anxndsgn (MIT), the Figma-style components the widget is built from
- [Base UI](https://base-ui.com), [React](https://react.dev) and [Tailwind CSS](https://tailwindcss.com)
- [Vite](https://vite.dev) and the [oxc](https://oxc.rs) parser
- [Tokio](https://tokio.rs) and [axum](https://github.com/tokio-rs/axum)
- [Clack](https://github.com/bombshell-dev/clack) and [magicast](https://github.com/unjs/magicast), behind `guijam init`
- [Claude Code](https://claude.com/claude-code), [Codex](https://github.com/openai/codex) and [OpenCode](https://opencode.ai), the CLIs GUIJam drives

## License

[MIT](LICENSE)
