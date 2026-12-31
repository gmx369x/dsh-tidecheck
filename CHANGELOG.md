# Changes

## 0.4.12 (31 December 2026)

- The sleep of the PC does not count as working time, so a task is not paused when you open the lid again.

## 0.4.11 (30 December 2026)

- The time limit counts only the time in which DeepSeek works. The time between two answers no longer counts. Before, the clock went on while a team of agents worked or while you were away, and TideCheck then paused the chat at the moment the result arrived.

## 0.4.10 (27 December 2026)

- The second opinion, extra tests and page tests also work with AI models that allow only short answers. Before, such a model refused the request, so these checks were left out.

## 0.4.9 (27 December 2026)

- Works with DeepSeek Harness 0.4. Older versions from 0.3.0-rc.1 still work.
- Health and the rehearsal say in plain words when the app switched a plugin off because of its version.

## 0.4.8 (27 December 2026)

- The second opinion also tries functions that read or write files, for Python, JavaScript and TypeScript. The second AI makes up small files, and TideCheck puts them into the copy. Before, it left such functions out, and in a real task 3 of 4 rules could not be tried.
- If the code reads a table (CSV or TSV) correctly, TideCheck also tries the same table as Excel saves it, with a hidden mark at the start, with Windows line ends, and with an empty line at the end. If the answer changes, you decide whether the code should read such files. This needs no AI.
- For functions that take a file, the second AI also gets their description, because it says how the file must look. The code inside stays hidden. Because of this, each project asks you once more to allow the second opinion.
- Blind spots: TideCheck also tries what real use brings, in a copy and without AI. Empty fields, "not a number", zero, empty lists, missing fields, dates that do not exist, files with semicolons, accents or nothing in them, and the same call twice. It names code that never finishes, that gives another result the second time, or that changes the data it was given. These are warnings and never change the result.
- Programs that you start yourself are started once without input and once with wrong input. If they answer with a list of code lines, the card says so.
- The card names what nobody tried, and why: classes, code that uses the internet or deletes files, other languages, and functions without an example.
- For tasks about files, DeepSeek is reminded of Excel's hidden mark. For tasks that save something, it is reminded to test saving twice and a file that is open in Excel.

## 0.4.7 (27 December 2026)

- On Windows, DeepSeek is told before it writes tests that Python's temporary folders do not work in the app's protected mode, and what works instead. In two real tasks it found this out by trial and error, which cost minutes and left empty folders behind. The hint comes once per chat.

## 0.4.6 (27 December 2026)

- Extra tests for unnoticed mistakes cost much less. A small separate request writes them for Python and JavaScript, without the long chat. TideCheck tries each test in a copy and keeps only those that notice a mistake. DeepSeek then only creates the file. Before, DeepSeek did all of this in the chat, and in a real task it took over 10 minutes.
- The second opinion no longer says "yes" when code stops only because the example had the wrong form. A refusal counts only if the code accepts the same input without the wrong thing.
- A point such as "The full test suite passes" is now covered when all tests pass.
- Tests that need files use single temporary files. In the app's protected mode, Windows can block temporary folders made by Python, and empty folders stayed behind.

## 0.4.5 (27 December 2026)

- When a check finds a mistake and DeepSeek fixes it, TideCheck writes down what was wrong in its own folder on your PC (`fixed.json`, the last 50). TideMind can suggest a lesson from it. Nothing is sent anywhere, and TideCheck works the same without TideMind.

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
