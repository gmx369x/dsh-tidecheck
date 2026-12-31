<p align="center"><img src="assets/banner.svg" width="100%" alt="TideCheck: “Done” should mean done. Runs your project’s own tests when DeepSeek says it has finished."></p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.4.11_early-0f766e" alt="Version 0.4.11, early version">
  <img src="https://img.shields.io/badge/DeepSeek_Harness-0.3_and_0.4-2563eb" alt="For DeepSeek Harness 0.3 and 0.4">
  <img src="https://img.shields.io/badge/automatic_tests-204-15803d" alt="204 automatic tests">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-64748b" alt="MIT licence"></a>
</p>

<p align="center"><a href="#install">Install</a> · <a href="#what-you-see">What you see</a> · <a href="#how-it-works">How it works</a> · <a href="#better-work">Better work</a> · <a href="#harder-tests">Harder tests</a> · <a href="#health-page">Health</a> · <a href="#limits-and-settings">Settings</a> · <a href="#safety-and-privacy">Safety</a> · <a href="#what-it-cannot-do">What it cannot do</a></p>

An AI can say "Done, all works!" about code that is broken. **TideCheck does not take its word for it.** It is a plugin for DeepSeek Harness that runs your project's own tests after a coding task, sends mistakes back to be fixed, and shows you the real result.

- ✅ **Checks the work.** Runs tests, code style, types and build, where your project has them.
- 🔁 **Sends mistakes back.** DeepSeek gets the error and up to 2 tries to fix it.
- 🕵️ **Notices weakened tests.** Deleting or skipping a test does not count as a fix.
- 🎯 **Agrees on the goal first.** You see what "done" means while DeepSeek works, and can change it.
- 🌱 **Helps projects without tests.** DeepSeek can write a few, and TideCheck finds out whether they notice anything.
- 🖱️ **Uses your web page like a person.** It opens the page in a hidden browser and tries clicks, drags, keys and holding still.
- 🔬 **Tests the tests.** It puts small mistakes into a copy of the code and looks whether the tests notice.
- ⚖️ **Gets a second opinion.** A separate AI request works out answers without seeing the code. If they differ, you decide.
- ⏸️ **Pauses runaway tasks.** Limits for time, steps and cost.
- 🩺 **Shows what is wrong.** The Health page names plugins that fail and what changed.
- 🧪 **Tries updates first.** A plugin update is tested in a separate copy before you install it.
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

A card under DeepSeek's answer. The plugin writes it, not the AI. A result that needs nothing from you is one line. Click it to see the details: tests, points, time and steps.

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
| **Partly checked** | Something was not fully checked, for example a test was skipped or deleted, or DeepSeek wrote all the tests itself |
| **Failed** | A check still fails, usually after DeepSeek's tries to fix it |
| **Not verified** | Nothing was checked, and the card says why |
| **Paused** | The task reached a limit. Press **Continue** to go on |
| **Interrupted** | The app closed in the middle of a task. The card shows the last finished step. **Continue** asks DeepSeek to look at the files first, so nothing is done twice |

## How it works

<p align="center"><img src="assets/how-it-works.svg" width="100%" alt="1: DeepSeek says it is done and code files changed. 2: TideCheck finds the project's checks. 3: You allow them once, until they change. 4: The checks run on your PC. If something fails, DeepSeek gets the error and up to 2 tries. Then you see Passed, Partly checked, Failed, Not verified or Paused."></p>

### What it can check

| Your project | What TideCheck runs |
|---|---|
| JavaScript, TypeScript | The `test`, `lint`, `typecheck` and `build` scripts, with npm, pnpm or yarn |
| Python | `unittest` or `pytest`, whichever your tests use |
| Rust | `cargo test` |
| Go | `go test ./...` |

It looks in the main folder and in the project around each changed file, up to five folders.

## Better work

### What "done" means

Before a coding task, TideCheck asks DeepSeek to write 1 to 5 short points that say what must be true at the end. They appear in one line above the message box while it works. Work does not wait for you. Click the line to see every point and to press **Change** or **Skip points**. A point that says several things needs a test for each of them. If DeepSeek starts to write code without points, TideCheck reminds it once.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/goal-line-dark.png">
    <img src="assets/goal-line-light.png" width="680" alt="One slim line that starts with the words Done means, then the time and three short points">
  </picture>
  <br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/goal-dark.png">
    <img src="assets/goal-light.png" width="680" alt="The same line after a click: a list of three points, with the buttons Change and Skip points">
  </picture>
  <br><sub>Closed and open, while DeepSeek works on a sample task.</sub>
</p>

At the end, the result card shows each point:

- ✅ **Covered by a passing test**, with the name of the test, so you can judge whether it fits.
- 👁️ **No passing test for this,** or its test also passes on empty code. Look at it yourself.

DeepSeek cannot tick, remove or reword its own points. TideCheck only counts a test that exists, was not skipped and passed. In Deep PTC mode there are no points, because that mode has a task card of its own.

### Tests for projects that have none

When code changed and the project has no tests, TideCheck asks whether DeepSeek may write 3 to 8 small ones. This works for JavaScript (`.js`, `.mjs`, `.cjs`) and Python.

Then TideCheck runs them twice in a temporary copy: with the real code, and with an empty version of it. Good tests fail on the empty version. If fewer than half do, DeepSeek gets one try to improve them.

The request also names cases from real life that fit the task: money, dates, files, text from people, lists, numbers or web answers. Examples are an amount that ends in half a cent, 29 February, an empty file and names with accents.

The best result is **Partly checked**, because DeepSeek tested its own work. Read the tests, and press **Accept these tests** if you agree with them. After that they count like your own.

### Web pages

When a task changes a plain web page (an `.html` file that opens without a build step), TideCheck opens it in a hidden Microsoft Edge. It looks for errors, missing files and an empty page. If you asked for a page that works offline, it also looks for links to the internet that the page needs.

If the page has buttons, keys or mouse actions, a small AI request of its own writes 2 to 6 page tests for what you asked. It reads your last messages, the points and the page, but not the rest of the chat. The tests are plain data, such as "hold the left button still on the picture for 1 second, then see that the well is on". TideCheck plays them with real mouse and key actions. A drag is tried quickly and slowly.

- A test that also passes when nothing is clicked proves nothing, and the card says so.
- If a result cannot be read from the page, for example on a canvas, DeepSeek adds a small `data-` attribute that shows it.
- An AI wrote these tests, so the card says **Partly checked** until you accept them. They then stay with the project and cost nothing when they run again.
- DeepSeek cannot change them. If a test that you accepted no longer fits the page, TideCheck may correct it and shows you that.
- The card shows what the tests cost.

### Harder tests

Tests that pass can still be too easy. When all checks pass, TideCheck tests harder. It asks once for each project before it starts.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/result-dark.png">
    <img src="assets/result-light.png" width="680" alt="A result card that says Partly checked. 7 of 7 tests passed, 14 of 15 small mistakes were noticed, and 6 of 7 answers agree. For final_price with price 10.02 and 25 percent, the code gives 7.51 and the second opinion 7.52. A button says Decide.">
  </picture>
  <br><sub>The plugin's own card, with sample results.</sub>
</p>

**Mistake test.** TideCheck puts small mistakes into a temporary copy of the changed code, one at a time, such as `<` instead of `<=`. Then it runs the tests. Good tests fail. If more than one mistake and more than 10% are missed, DeepSeek gets one request that names them. This runs on your PC: at most 60 tries and about 45 seconds each time.

**Second opinion.** A separate AI request gets your last messages and the names and inputs of the functions, but not the code inside them. It also gets the points as a checklist, but your own words decide. It works out 6 to 10 answers, with one on each side of a limit such as "the first 100 units", and has 4 minutes. The card says how many points it tried and names the others. If it does not finish, the card says **Not finished**. TideCheck calls the real code with the same inputs, in a copy, and compares. Functions that read or write files are tried too: the second AI makes up small files, and TideCheck puts them into the copy. If the code reads a table correctly, TideCheck also tries the same table as Excel saves it, with a hidden mark at the start, with Windows line ends, and with an empty line at the end. If an answer differs, the second AI must work it out again. Only if it stays the same do you get a question:

> **final_price(price = 10.02, percent = 25): which answer is right?**
> The code: 7.51 · The second opinion: 7.52 · Not sure

If you choose the second opinion, DeepSeek must fix the code and add a test. While an answer is undecided, the card never says **Passed**.

**Blind spots.** Where the normal answer is right, TideCheck goes on by itself, without AI: text or nothing where a number belongs, zero, "not a number", an empty list, a missing field, a date that does not exist, a file with semicolons, accents or nothing in it, and the same call twice. A program that you start yourself is started without input and with wrong input. The card warns you about messages that people will not understand, wrong answers, and code that never finishes. It also names what nobody tried, and why. No tool finds everything, so look at those parts yourself.

| Language | Mistake test | Second opinion | Writes tests where there are none |
|---|---|---|---|
| Python | Yes | Yes | Yes |
| JavaScript | Yes | Yes | Yes |
| TypeScript | Yes | Yes | No |
| Go, Rust | Yes, but only tried with a pretend test program so far | No | No |

### Fewer tools, less confusion

Plugins add tools, and DeepSeek reads all of them in every chat. On the new-chat screen, the button **All tools** lets you pick a set. Its bars show how much DeepSeek has to read with each one. The standard set for new chats is on the **Health** page.

| Set | What it hides |
|---|---|
| **All tools** | Nothing. This is the standard |
| **Coding tools** | Agent teams, paper reading, making images, drawn cards, messengers |
| **Research tools** | Agent teams, making images, messengers, settings snapshots |
| **Image tools** | Agent teams, paper reading, messengers, settings snapshots |

Tools that TideCheck does not know always stay. Nothing is uninstalled. A chat keeps its set after the first message.

## Health page

Open **Health** in the side menu.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/health-dark.png">
    <img src="assets/health-light.png" width="720" alt="The Health page. It says that 1 plugin did not start, why, and what changed since everything last worked. Below it is Try an update first, with a list to choose a plugin.">
  </picture>
  <br><sub>The Health page with a sample plugin that was broken on purpose.</sub>
</p>

- **Problems:** plugins that did not start or had an error in the last 7 days, in plain words.
- **Changes:** what was added, updated or removed, and what changed since everything last worked.
- **Numbers:** how long the last start took, and how many tools DeepSeek has to choose from.

### Try an update first

Pick a plugin, or paste a name or link. The newest version comes from where you installed the plugin: the plugin registry or GitHub. For a plugin installed from a file, paste its link. TideCheck then:

1. copies your plugin setup to a temporary folder, without chats, sign-ins or saved keys,
2. starts the copy as it is today, so old problems are not blamed on the update,
3. installs the new version in the copy and starts it again,
4. has four pretend chats (talk, answer again, write a file, read a file) and opens the screen in a hidden Microsoft Edge,
5. tells you the result and deletes the copy.

| Result | What it means |
|---|---|
| **It works** | It started, all pretend chats worked and the screen had no new error |
| **It works, but slower** | The same, but starting or chatting took clearly longer |
| **Do not install this** | Something broke. The result names the plugin and the error |
| **Could not be tested** | For example, the download failed |

It uses no AI credit, because the AI in the copy is a pretend one. It needs Windows, and about as much free disk space as your plugins use.

## Limits and settings

| Setting | Standard | What it does |
|---|---|---|
| `minutes` | 30 | Pause a task after this long. Waiting for your answer does not count |
| `steps` | 150 | Pause after this many steps |
| `dollars` | 0.10 | Pause after about this much AI credit with DeepSeek Flash |
| `dollarsPro` | 0.50 | The same for DeepSeek V4 Pro, which costs more |
| `fixes` | 2 | How often a failed check is sent back, from 0 to 5 |
| `points` | true | Points that say what "done" means |
| `starter` | true | Offer to write tests where a project has none |
| `pages` | true | Page check |
| `mistakes` | true | Mistake test |
| `second` | true | Second opinion |

To change them, add this to your profile's `cordis.patch.yml`, then restart the app:

```yaml
- id: dsh-tidecheck
  config: { minutes: 30, steps: 150, dollars: 0.10, dollarsPro: 0.50, fixes: 2 }
```

**What it costs:** the checks run on your PC and use no AI credit. A fix does, and so do starter tests, because DeepSeek works on them. The second opinion is one small AI request for each coding task, or up to three if answers differ or an example is missing. In real tasks it cost 1 to 2 cents with V4 Pro, and it counts towards the cost limit. If it does not finish, it may still cost a little, which TideCheck cannot count. The page tests are one or two small AI requests, and sometimes a small edit of the page. The result card shows their price: in the first real task with version 0.4.4 it was 1.4 cents with V4 Pro. The points add under 400 tokens to what DeepSeek reads.

## Safety and privacy

- **It asks first.** You see the exact commands before the first run. **Allow and run** asks again if a command, or a script file behind it, changes. **Always allow and run** never asks again in that workspace folder, also for new projects in it and for changed commands. Choose it only for a folder you trust. You can undo it on the Health page.
- **Checks are ordinary programs.** They can do anything you can do on your PC, so allow them only in projects you trust.
- **A rehearsal runs the plugin's code on your PC,** as installing it would. The copy protects your setup, not your PC, so only try plugins you trust. Your other plugins start in the copy too, and may go online as usual.
- **The page check runs your page's own code,** in a separate hidden Edge without your sign-ins or history. The page may go online as usual. Its files are only offered to this PC while the check runs.
- **Your data stays with your AI model.** Approvals and results stay on your PC, in `.dsh/tidecheck`. When TideCheck asks for a fix, the error text goes to your AI model as part of the chat. The second opinion sends your last five messages of the chat and the names and inputs of the changed functions to the same AI model, as a separate request. If a function takes a file, its description (the comment or docstring at the function) goes along, because it says how the file must look. Set `second: false` to switch it off. The page tests send the same messages, the points and the page to the same AI model. Set `pages: false` to switch them off.
- **Wrong code is kept away from harm.** The mistake test and the second opinion leave out code that deletes files, starts programs, or uses the internet, a database or your home folder, and code that uses such code. They find it by its words, so this is careful but not perfect.
- **The second AI never gives TideCheck code to run.** Its answer is read as plain data, and a fixed small program calls your function with it.
- **If TideCheck has a fault,** your chat goes on normally and the card says so. After three faults it switches itself off for a day.

## What it cannot do

- **It cannot prove that code is right.** "Passed" means the tests passed, not that the code is perfect. The mistake test shows how much the tests notice.
- **The second opinion can be wrong too.** It may also misunderstand a task in the same way as DeepSeek, because it is the same AI model. It has run in only three real tasks so far. In one of them, with version 0.4.1, it ran out of time.
- **Some missed mistakes do not matter,** because they change nothing for the user.
- **Harder tests need tests that run in a copy.** Projects that need installed packages or have over 500 files are left out.
- **A passing test may not fit its point.** TideCheck shows the name of the test, but cannot judge whether it tests the right thing.
- **DeepSeek still decides whether to write points.** Version 0.3.1 asks more clearly than before. In its first real task, DeepSeek wrote its points before the code.
- **The page check cannot judge looks.** It sees whether things react, not whether they are beautiful. It reads text and attributes, not the picture: if a page says that it is paused but still moves, TideCheck does not notice. It needs Microsoft Edge, and leaves out pages that need a build step or a server.
- **Starter tests do not cover** TypeScript and code that needs a browser. Projects that need installed packages cannot be tried on empty code, and the card says so.
- **A tool set hides tools, not every text about them.** Another plugin's own instructions may still mention a hidden tool. DeepSeek is told that it is not available.
- **pytest must be installed** for tests written for pytest. Without it the card says **Not verified**.
- **It works with every model** you can choose in DeepSeek Harness. The checks themselves use no AI. But small or old models may ignore the points or write weaker tests, and so far only DeepSeek models were tried in real tasks.
- **The cost limit knows only DeepSeek Flash and V4 Pro,** at the prices of 26 December 2026. It is checked between steps, so a task can go slightly over. The time and step limits work with every model.
- **The card appears when the task ends.** During the checks, the app shows its normal "working" line.
- **A rehearsal cannot find everything.** It misses problems that need hours, a real AI, or a button nobody pressed. It tests the web version of the app, which shares its plugins with the desktop version.
- **Very large folders** (over 8,000 files) are not watched. Use `/check` there.
- **Time per check:** 3 minutes for one check, 5 minutes for all together.

**Tested on** Windows 11 with DeepSeek Harness 0.3.0-rc.5 and 0.4.0-rc.1. Not tested on macOS or Linux.

## For developers

Run `npm test`. You need [Node.js](https://nodejs.org); there is nothing else to install. Some tests also use Python if you have it.

| File | What it holds |
|---|---|
| `src/engine.js` | The rules: when to check, ask, fix and pause |
| `src/checks.js` | Finds a project's checks |
| `src/run.js` | Runs a check and reads its result |
| `src/protect.js` | Notices weakened tests |
| `src/goals.js` | The points that say what "done" means |
| `src/starter.js` | Starter tests and the run on empty code |
| `src/page.js` | The page check |
| `src/writer.js` | The request for page tests |
| `src/mutate.js` | The mistake test |
| `src/situations.js` | Cases from real life, by topic |
| `src/second.js` | The second opinion |
| `src/files.js` | Small example files for the second opinion |
| `src/blind.js` | Unusual input, repeated calls, programs, and what nobody tried |
| `src/copy.js` | The temporary copy of a project |
| `src/focus.js` | Tool sets |
| `src/limits.js` | Time, step and cost limits |
| `src/health.js`, `src/watchdog.js` | Faults, changes and the last good start |
| `src/rehearse.js`, `src/probe.js`, `src/screen.js`, `src/judge.js` | The rehearsal: copy, pretend chats, screen, result |
| `src/work.js` | Finds work that was cut off |
| `src/host.js` | Connects the engine to DeepSeek Harness |
| `lib/client.js` | The cards, the tool choice and the Health page |

Changes are listed in [CHANGELOG.md](CHANGELOG.md). Found a problem? [Open an issue](https://github.com/gmx369x/dsh-tidecheck/issues) and remove private text from any output you paste.

## Licence

[MIT](LICENSE). TideCheck is an independent plugin. It is not made or endorsed by DeepSeek.
