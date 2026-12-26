# Changes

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
