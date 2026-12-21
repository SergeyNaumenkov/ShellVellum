<p align="center">
  <img src="assets/logo.svg" width="92" height="92" alt="ShellVellum logo">
</p>
<h1 align="center">ShellVellum</h1>
<p align="center">
  A Windows notebook for PowerShell, forms and reusable automation<br>
  <a href="https://github.com/SergeyNaumenkov/termnote/releases/latest">Download</a> ·
  <a href="#run-from-source">Build</a> ·
  <a href="#example-notebooks">Examples</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="LICENSE">MIT license</a>
</p>

Write instructions in Markdown, run PowerShell commands one block at a time, and save the output alongside the steps that produced it.

All command blocks in a project share one PowerShell session. Define a variable in one block, use it in another, and rerun either block as you work.

![Disk Space Explorer with a folder form, action buttons and execution results](docs/screenshots/actions.png)

## Run from source

You need Windows, Windows PowerShell (`powershell.exe`), the Microsoft Edge WebView2 Runtime, and a Rust toolchain that supports the 2024 edition. For the MSVC toolchain, install Visual Studio Build Tools with the **Desktop development with C++** workload.

### Build ShellVellum with ShellVellum

Download the Windows executable from [GitHub Releases](https://github.com/SergeyNaumenkov/termnote/releases/latest) and use it to build the current source code. The build notebook also needs Git, rustfmt and Clippy. If you use rustup, run `rustup component add rustfmt clippy` to install the two Rust tools.

1. Clone this repository or download and extract its source ZIP.
2. Launch the downloaded ShellVellum executable from outside the source tree.
3. Press **Ctrl+O** and open [build.shellvellum.shellVell](build.shellvellum.shellVell) in the repository root, next to `Cargo.toml`.
4. Review the commands and click **Run all**. ShellVellum checks the toolchain and formatting, runs Clippy and the tests, then builds the release executable. If a step fails, the notebook stops at that block.

The new executable is `target\release\shellvellum.exe` by default. Close the notebook without saving to keep the checked-in copy free of local build logs.

![ShellVellum building itself with Clippy, tests and a release build completed in the Obsidian Black theme](docs/screenshots/build.png)

### Build manually with Cargo

From the directory containing `Cargo.toml`, run the development build with

```powershell
cargo run --locked
```

To build a release executable:

```powershell
cargo build --release --locked
.\target\release\shellvellum.exe
```

Cargo embeds the interface and PowerShell runner in the executable. No Node.js installation or separate frontend build is required.

## Settings

Open **File → Settings**, click the gear in the title bar, or press **Ctrl+,**. Changes are previewed immediately. Choose **Save settings** to keep them, or **Cancel** to undo the preview. **Reset all** restores the defaults for all four sections until you save or cancel.

- **General** — Choose the interface language and which sidebars to show on startup.
- **Appearance** — Choose a theme and accent color, change notebook width, or use compact blocks.
- **Editor** — Adjust the font, text size, indentation, line numbers, wrapping, and automatic bracket pairing.
- **Terminal** — Set the maximum output height, follow new output, or hide execution times.

### Themes

Choose ShellVellum Dark (default), Obsidian Black, ShellVellum Light, Dracula, Nord or Tokyo Night under **Settings → Appearance**. Select **A** to follow the theme's accent. A manual accent stays selected across themes.

![Appearance settings with six theme previews and ShellVellum Light selected](docs/screenshots/themes.png)

To add a theme, create `%APPDATA%\ShellVellum\themes\` and save a UTF-8 file such as `ocean.json` there. Restart ShellVellum to load it.

```json
{
  "name": "Ocean",
  "scheme": "dark",
  "colors": {
    "canvas": "#091725",
    "panel": "#102539",
    "accent": "#66D9EF"
  }
}
```

Omitted colors inherit from [ShellVellum Dark](ui/themes/shellvellum-dark.json) or [ShellVellum Light](ui/themes/shellvellum-light.json) according to the scheme. Use the same keys and six-digit hex values. Invalid themes are skipped. Keep the filename stable because it identifies the saved selection.

### Interface language

ShellVellum starts in English on first launch. Choose **Language** in the title bar to switch between English and Russian, even while a command is running.

ShellVellum stores user preferences in `%APPDATA%\ShellVellum\settings.json`, separately from project files. Switching languages leaves command output and the active PowerShell session unchanged.

```json
{
  "language": "en"
}
```

The supported values are `en` and `ru`. If you edit the file manually, restart ShellVellum to apply the change. When `settings.json` is missing, ShellVellum can also import the previous language from `language.txt`.

On the first launch after upgrading from Termnote, ShellVellum imports preferences from `%APPDATA%\Termnote`. Themes in the old folder are still available. If both theme folders contain a file with the same name, ShellVellum uses the file from its own folder.

If the file contains malformed JSON or is not a JSON object, ShellVellum saves a copy as `settings-invalid-*.bak` in the same folder before restoring the defaults.

## Example notebooks

Open a notebook with **Ctrl+O** and review its commands before running it.

- [Disk Space Explorer](examples/disk.space.explorer.shellVell) — Scan a folder, list the largest files and break down disk usage by folder.
- [Release Readiness Report](examples/Release.Readiness.Report.shellVell) — Check the current Git branch and working tree before a release.
- [Forms](examples/forms.shellVell) — Preview deployment settings without connecting to a server.
- [Run conditions](examples/conditions.shellVell) — Simulate a build failure and compare the success, failure and cleanup paths.

## Your first notebook

Press **Ctrl+N** to create a project, then use the **+** button for a command block.

1. In the first block, set the address to check. Press **Shift+Enter** to run it.

   ```powershell
   $addr = "127.0.0.1"
   ```

2. Add a second command block and run it with **Shift+Enter**.

   ```powershell
   Write-Host "Checking $addr"
   ping.exe -n 2 $addr
   ```

3. Change the address in the first block and run it again. Rerun the second block to check the new address. Editing a variable assignment only changes the notebook text until you execute it.
4. Press **Ctrl+S** and save the project as `network-check.shellVell`.

To run both steps with one click, enable **Run next** on the first block and press its play button. The down-arrow toggle sits next to the execution status.

## Navigating a notebook

The **Outline** sidebar lists Markdown headings and the first line of each command. Select an entry to jump to that block. The highlight follows the notebook as you scroll. Press **Ctrl+B** to hide or show the sidebar.

The **Results** sidebar shows each command's latest status, duration and a short output preview. Select a row to jump to the command. Use the rightmost toolbar button to toggle the panel. On narrow windows it opens over the notebook.

Each command shows its elapsed time from dispatch to completion, including PowerShell startup for the first command in a session. Each step in a chain has its own timer. Saving a project keeps the last duration alongside the result.

### Session variables

Open **Variables** in the right sidebar to inspect the live PowerShell session. Search by name or type. The list refreshes when opened and after a run or chain finishes.

Try these two blocks. Run the first, edit `$port` with the pencil button, then run only the second.

```powershell
$port = 8080
$ports = 80, 443
$server = [pscustomobject]@{ Name = 'localhost'; Port = $port }
```

```powershell
Write-Output $port
```

Edits preserve the original type and affect the live session only. Rerunning an assignment overwrites the edited value. Stopping the shell or switching projects clears the session. Variable snapshots are excluded from project files. Plain strings can be visible in the sidebar, including secrets.

The inspector shows up to 100 user variables. Expand one-dimensional arrays, hashtables and custom object note properties to preview up to 20 entries each (200 total). Previews truncate long strings. Editing supports short single-line strings, Boolean, Int32, Int64, Double and Decimal. Use a period as the decimal separator.

### Forms

Choose **+ Form** to create a named group of inputs. Give each field a key, an optional display label and a type. Dropdown choices are separated by commas. Use the sliders button in the block header to edit the form.

Open [the example](examples/forms.shellVell) and change the port. Run this command to read it from PowerShell.

```powershell
$forms.deploy.port
```

Commands receive fresh values before each run, regardless of block order. Text and dropdowns produce strings, checkboxes produce booleans, and empty number fields produce `$null`. The notebook reserves `$forms` after the first form is used. Update command references manually after renaming a form or field.

**Values are saved in plain text.** Keep passwords and tokens out of forms.

![Deployment form with text, number, dropdown and checkbox fields](docs/screenshots/forms.png)

### Named source blocks

Choose **+ Source**, select a language and edit the name after `$blocks.`. Names are case-insensitive, up to 64 characters, and use ASCII letters, digits and underscores. Start with a letter or underscore. Renaming a source requires updating references in commands manually.

The terminal icon in the source header inserts a separate command below it. Review the command and run it with **Shift+Enter**. For Python, the generated command sends multi-line text through standard input to preserve quotes on Windows.

```powershell
$blocks.myScript | python -X utf8 -
```

PowerShell runs in the current session. Python, JavaScript, Bash and SQL templates use locally installed Python 3, Node.js, Bash and SQLite CLI respectively. SQL uses an in-memory database. Source blocks themselves are skipped by **Run all** and chains. Commands referencing them run as usual. ShellVellum reserves `$blocks` for the source map once a notebook uses it. Treat source text as executable code when reviewing shared projects.

## Working with blocks

Use the **Text prompt** button on a PowerShell block to set a question. Before running that block, ShellVellum shows the question and a text field under its editor. This also works during **Run all** and **Run next**. Press Enter or click **Run** to pass the answer as a string in `$blockInput` in the current PowerShell session. Canceling the prompt stops the chain before executing the block. The notebook saves the question. An answer can appear in the saved output if a command prints it.

- **Run one block** with the play button or **Shift+Enter**. Output appears below the command as it arrives.
- **Run a chain** by enabling **Run next** on each block that should continue to the next nonempty command. Markdown and blank commands are skipped.
- **Run all** processes nonempty commands in document order, including collapsed blocks. By default, an error stops normal execution. A PowerShell warning or native stderr with a successful exit shows a yellow warning and allows the next block to run. PowerShell errors and a nonzero final `$LASTEXITCODE` take precedence.
- **Stop** cancels the queue and terminates the PowerShell session and its child processes. The next run starts a fresh session.
- **Organize blocks** by dragging the six-dot handle or using the arrow buttons. Hover between blocks to insert a command or Markdown block. Duplicating a block copies its source without its output or automatic continuation setting.
- **Preview Markdown** with **Shift+Enter**. Double-click the preview to edit it again. The current renderer supports paragraphs and three heading levels.
- **Collapse** an entire block with its chevron, or hide only the output to keep the command visible.

| Border | Meaning |
| --- | --- |
| Green | Completed successfully |
| Yellow | Running or manually stopped |
| Red | Command failed or the shell exited unexpectedly |

Editing a command clears its previous result and status.

### Action buttons and command names

Use **+ Actions** and **Add button** to link a button to a command block. Each button can ask for confirmation. It follows the target's **Run next** setting. **Run all** skips the Actions block itself.

Use the pencil in a command header to give it a name. That name appears in the outline, results and action target picker. For an example, open **Disk Space Explorer**, click **Scan folder**, then click **Largest files**. Change the limit and click **Largest files** again to reuse the scan.

### Run conditions

Click the branching arrow next to **Text prompt** in a command header. Click the displayed condition to edit it again. Conditions apply to individual runs, **Run next** chains and **Run all**.

| Mode | When the command runs |
| --- | --- |
| Default | No command has failed in this run. |
| Always | Even after an error, for example to clean up. |
| On success | The last executed command in this run succeeded, including warnings. |
| On failure | The last executed command in this run failed. |
| PowerShell expression | No earlier failure and the expression returns exactly one Boolean, for example `$forms.deploy.environment -eq 'Production'`. |

A new run starts without a previous result. Both **On success** and **On failure** skip the first command if assigned to it. Skipped commands do not prompt for input, consume execution numbers or replace the previous outcome used for branching. A successful handler does not clear the overall failure. **Stop** and prompt cancellation discard the remaining queue, including **Always** blocks.

Expressions run as real PowerShell code in a child scope before the input prompt. Review them like commands. They can read live variables, forms and named source blocks. An invalid expression fails the block.

![Run conditions and the results of a simulated build failure](docs/screenshots/conditions.png)

## Projects and sessions

Project files store block order, source text, captured output, execution numbers, results, and display settings as JSON. Opening a project restores the saved notebook without executing commands.

New notebooks use the `.shellVell` extension by default. ShellVellum reads version 1 and 2 JSON. Notebooks with actions, run conditions or skipped results use version 2 so older builds cannot silently ignore conditions.

Run [register-shellvell.bat](register-shellvell.bat) to open `.shellVell` files by double-clicking them in Explorer. See [file associations](docs/file-associations.md) for executable locations and command-line examples.

PowerShell variables, functions, and working-directory changes live only in the running session. After reopening a project, rerun the setup blocks before commands that depend on them. A new session starts in the project file's directory if the project has a file path. Otherwise, it inherits ShellVellum's working directory.

> **Before sharing or running a project:** Review its commands and saved output. Commands run with your Windows account's permissions. The JSON file can contain secrets printed by a command or written directly into a block.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl+, | Open settings |
| Ctrl+N | Create a project |
| Ctrl+O | Open a project |
| Ctrl+B | Toggle the outline sidebar |
| Ctrl+S | Save |
| Ctrl+Shift+S | Save as |
| Shift+Enter | Execute a command or preview Markdown |
| Tab / Shift+Tab | Indent / outdent |
| Esc | Cancel a block drag or dismiss a dialog |

## Current limitations

- Commands run sequentially in one Windows PowerShell process with `-NoProfile` and `-NonInteractive`. Programs that require interactive input are unsupported.
- Captured output is limited to approximately 1 MiB or 10,000 lines per block. The command can continue running after output capture stops.

## Roadmap

These are proposed improvements. Priorities may change with feedback.

- [ ] **Session management** — Name PowerShell sessions and run independent tasks in parallel.
- [ ] **Interactive input** — Respond to prompts while a command is running.
- [ ] **Markdown** — Render lists, tables, links, and fenced code blocks.
- [ ] **Project recovery** — Reopen recent notebooks and recover unsaved changes after a crash.
- [ ] **Navigation** — Search across blocks and filter the outline.
- [ ] **Shell support** — Add PowerShell 7 and explore Bash through WSL.

## Development

Run the Rust tests on Windows with `cargo test --locked`. The runner tests start real PowerShell processes.

| File | Responsibility |
| --- | --- |
| [src/main.rs](src/main.rs) | Application lifecycle and message routing |
| [src/window.rs](src/window.rs) | Window creation, resizing, and embedded WebView assets |
| [src/project.rs](src/project.rs) | File dialogs and project writes |
| [src/settings.rs](src/settings.rs) | User preferences, migration, and recovery |
| [src/storage.rs](src/storage.rs) | Atomic writes for projects and settings |
| [src/runner.rs](src/runner.rs) and [src/runner.ps1](src/runner.ps1) | PowerShell session, output streaming, and process cleanup |
| [ui/cells.js](ui/cells.js) and [ui/editor.js](ui/editor.js) | Block controls and CodeMirror integration |
| [ui/execution.js](ui/execution.js) and [ui/events.js](ui/events.js) | Execution queue and responses from Rust |
| [ui/project.js](ui/project.js) | JSON validation, restoration, and unsaved changes |

Rebuild after editing files under `ui/` so the executable picks up the changes.

## License

ShellVellum is distributed under the [MIT License](LICENSE). The bundled CodeMirror editor retains its [own MIT license](ui/vendor/codemirror/LICENSE).

