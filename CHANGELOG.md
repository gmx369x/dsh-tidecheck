# Changes

## 0.4.4 (26 December 2026)

- Page tests are written by a small AI request of its own. In 0.4.3 DeepSeek wrote them in the long chat, and in the first real task that took 10 minutes and 14 cents.
- The tests cover only what you asked for in this task, usually 2 to 4 tests.
- DeepSeek only touches the page if a test needs to read something that the page does not show. It cannot change the tests.
- Tests that fail or prove nothing get one more look before DeepSeek is asked to fix the page. A failed test must keep its actions, so this cannot hide a mistake.
- The result card shows what the page tests cost, and the question tells you what they cost in your last tasks.

## 0.4.3 (26 December 2026)

- New page check: opens a web page in a hidden Microsoft Edge, looks for errors, and plays small tests with real clicks, drags, keys and holding still. DeepSeek writes the tests. You accept them.
- A page that opens, but that nobody tried, is **Partly checked** and not **Passed**.
- DeepSeek is reminded once about points that no test shows.
- Points in a language that you do not write in are sent back once.
- The second opinion gets the points as a checklist and tries both sides of a limit, such as 100 and 101. The card says how many points it tried and names the others.
- Strange input: the card warns when text in place of a number gives a confusing error or is accepted. This is only a warning.
- New setting `pages` to switch the page check off.

## 0.4.2 (26 December 2026)

- The second opinion thinks less in its first round, works out up to 6 examples instead of 8, and has 4 minutes in all. Before, it could run out of time.
- The result card says when the second opinion did not finish or gave nothing to compare. Before, it said nothing.
- If the AI model cannot be told to think less, the second opinion is sent without that setting.

## 0.4.1 (26 December 2026)

- New choice "Always allow and run": no more questions about running checks in that workspace folder. The Health page lists these folders and can undo it.
- The points above the message box take one line. Click it to see all of them.
- The mistake test also tries rounding the wrong way.
- For tasks about money, the second opinion is asked for examples that end in exactly half a cent, and asked once more if it gives none.
- A point that refuses several things needs a test for each of them.
- "In a new folder" no longer makes TideCheck ask for tests about files.

## 0.4.0 (26 December 2026)

- New mistake test: puts small mistakes into a copy of the code and shows how many the tests notice. Works for Python, JavaScript, TypeScript, Go and Rust.
- New second opinion: a separate AI request works out answers without seeing the code. Where they differ, you decide which one is right.
- Requests for tests now name cases from real life that fit the task, and ask for 3 to 8 tests.
- A point no longer counts as covered when its test also passes on empty code.
- New settings `mistakes` and `second` to switch the new parts off.

## 0.3.1 (26 December 2026)

- DeepSeek is asked more clearly to write the points that say what "done" means, and reminded once if it starts to write code without them. With the first version it often wrote none.
- Smaller cards with small graphics: tests, points, tests that notice empty code, fixes, and time and steps.
- The tool choice on the new-chat screen matches the buttons next to it. Its menu shows how much DeepSeek has to read with each set.
- New look for the Health page: every plugin as a square, start times as bars, and changes on a timeline.

## 0.3.0 (26 December 2026)

- New points that say what "done" means. You can change them, and the result card shows which ones a passing test covers.
- New starter tests: where a project has none, DeepSeek can write a few. TideCheck also runs them on empty code to find out whether they notice anything.
- New tool sets: hide tools that a chat does not need.

## 0.2.1 (26 December 2026)

- **Try an update first** gets the newest version from where the plugin was installed. Before, it asked the npm registry also for plugins from GitHub.

## 0.2.0 (26 December 2026)

- New **Health** page: plugins that fail, what changed, start time and number of tools.
- New **Try an update first**: tests a plugin update in a separate copy before you install it.
- New **Interrupted** card when the app closed in the middle of a task, with the last finished step and **Continue**.

## 0.1.1 (26 December 2026)

- Finds projects in subfolders. Before, only the main folder was checked.
- Runs Python's built-in `unittest` tests. Before, it always used pytest.
- Has a cost limit for DeepSeek V4 Pro ($0.50 a task).
- Says **Not verified** when every test was skipped, and notices skipped `unittest` tests.
- Keeps a failure visible when the next change is in another folder.

## 0.1.0 (26 December 2026)

- First version.
