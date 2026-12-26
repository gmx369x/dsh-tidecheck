<p align="center"><img src="assets/banner.svg" width="100%" alt="TideCheck: “Done” should mean done. Runs your project’s own tests when DeepSeek says it has finished."></p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.1.1_early-0f766e" alt="Version 0.1.1, early version">
  <img src="https://img.shields.io/badge/DeepSeek_Harness-0.3-2563eb" alt="For DeepSeek Harness 0.3">
  <img src="https://img.shields.io/badge/automatic_tests-71-15803d" alt="71 automatic tests">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-64748b" alt="MIT licence"></a>
</p>

<p align="center"><a href="#install">Install</a> · <a href="#what-you-see">What you see</a> · <a href="#how-it-works">How it works</a> · <a href="#limits-and-settings">Settings</a> · <a href="#safety-and-privacy">Safety</a> · <a href="#what-it-cannot-do">What it cannot do</a></p>

An AI can say "Done, all works!" about code that is broken. **TideCheck does not take its word for it.** It is a plugin for DeepSeek Harness that runs your project's own tests after a coding task, sends mistakes back to be fixed, and shows you the real result.

- ✅ **Checks the work.** Runs tests, code style, types and build, where your project has them.
- 🔁 **Sends mistakes back.** DeepSeek gets the error and up to 2 tries to fix it.
- 🕵️ **Notices weakened tests.** Deleting or skipping a test does not count as a fix.
- ⏸️ **Pauses runaway tasks.** Limits for time, steps and cost.
- 🤫 **Stays out of the way.** Ordinary chats run nothing and show nothing.

## Install

You need [Git](https://git-scm.com/downloads).

1. In DeepSeek Harness, open **Plugins → Add plugin**.
2. Paste this link and add it:
   ```
   https://github.com/gmx369x/dsh-tidecheck
   ```
3. Quit the app completely, including its tray icon, then open it again.

Now ask for a small coding task in a project that has tests. When DeepSeek finishes, TideCheck asks before it runs anything. Type `/check` to run the checks yourself at any time.

To remove TideCheck, turn it off or remove it on the **Plugins** page.

## What you see

A card under DeepSeek's answer. The plugin writes it, not the AI.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/cards-dark.png">
    <img src="assets/cards-light.png" width="720" alt="The five result cards: Passed, Partly checked, Failed, Not verified and Paused">
  </picture>
  <br><sub>The plugin's own cards, with sample results.</sub>
</p>

| Card | What it means |
|---|---|
| **Passed** | All the project's checks passed |
| **Partly checked** | Something was not fully checked, for example a test was skipped or deleted |
| **Failed** | A check still fails, usually after DeepSeek's tries to fix it |
| **Not verified** | Nothing was checked, and the card says why |
| **Paused** | The task reached a limit. Press **Continue** to go on |

## How it works

```mermaid
flowchart TD
    A([DeepSeek says it is done]) --> B{Did code change?}
    B -- No --> Z([No card])
    B -- Yes --> C[Find the project's checks]
    C -- None found --> N([Not verified])
    C --> D{Did you allow them?}
    D -- No --> N
    D -- Yes --> E[Run the checks]
    E -- All pass --> F{Tests weakened?}
    F -- No --> P([Passed])
    F -- Yes --> Q([Partly checked])
    E -- Something fails --> G{Tries left?}
    G -- Yes --> H[Send the error to DeepSeek]
    H --> A
    G -- No --> X([Failed])
```

### What it can check

| Your project | What TideCheck runs |
|---|---|
| JavaScript, TypeScript | The `test`, `lint`, `typecheck` and `build` scripts, with npm, pnpm or yarn |
| Python | `unittest` or `pytest`, whichever your tests use |
| Rust | `cargo test` |
| Go | `go test ./...` |

It looks in the main folder and in the project around each changed file, up to five folders.

## Limits and settings

| Setting | Standard | What it does |
|---|---|---|
| `minutes` | 30 | Pause a task after this long. Waiting for your answer does not count |
| `steps` | 150 | Pause after this many steps |
| `dollars` | 0.10 | Pause after about this much AI credit with DeepSeek Flash |
| `dollarsPro` | 0.50 | The same for DeepSeek V4 Pro, which costs more |
| `fixes` | 2 | How often a failed check is sent back, from 0 to 5 |

To change them, add this to your profile's `cordis.patch.yml`, then restart the app:

```yaml
- id: dsh-tidecheck
  config: { minutes: 30, steps: 150, dollars: 0.10, dollarsPro: 0.50, fixes: 2 }
```

**What it costs:** the checks run on your PC and use no AI credit. Only a fix does, because DeepSeek works on it.

## Safety and privacy

- **It asks first.** You see the exact commands before the first run. It asks again if a command, or a script file behind it, changes.
- **Checks are ordinary programs.** They can do anything you can do on your PC, so allow them only in projects you trust.
- **It sends nothing anywhere itself.** Your approvals and results stay on your PC, in `.dsh/tidecheck`. When it asks for a fix, the error text goes to your AI model as part of the chat.
- **If TideCheck has a fault,** your chat goes on normally and the card says so. After three faults it switches itself off for a day.

## What it cannot do

- **It is only as good as your tests.** "Passed" means the tests passed, not that the code is perfect.
- **It does not write tests.** A project without checks shows **Not verified**.
- **pytest must be installed** for tests written for pytest. Without it the card says **Not verified**.
- **The cost limit knows only DeepSeek Flash and V4 Pro,** at the prices of 26 December 2026. It is checked between steps, so a task can go slightly over. The time and step limits work with every model.
- **The card appears when the task ends.** During the checks, the app shows its normal "working" line.
- **Very large folders** (over 8,000 files) are not watched. Use `/check` there.
- **Time per check:** 3 minutes for one check, 5 minutes for all together.

**Tested on** Windows 11 with DeepSeek Harness 0.3.0-rc.5. Not tested on macOS or Linux.

## For developers

Run `npm test`. You need [Node.js](https://nodejs.org); there is nothing else to install. One test also uses Python if you have it.

| File | What it holds |
|---|---|
| `src/engine.js` | The rules: when to check, ask, fix and pause |
| `src/checks.js` | Finds a project's checks |
| `src/run.js` | Runs a check and reads its result |
| `src/protect.js` | Notices weakened tests |
| `src/limits.js` | Time, step and cost limits |
| `src/host.js` | Connects the engine to DeepSeek Harness |
| `lib/client.js` | The result card |

Changes are listed in [CHANGELOG.md](CHANGELOG.md). Found a problem? [Open an issue](https://github.com/gmx369x/dsh-tidecheck/issues) and remove private text from any output you paste.

## Licence

[MIT](LICENSE). TideCheck is an independent plugin. It is not made or endorsed by DeepSeek.
