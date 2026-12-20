<p align="center">
  <img src="assets/logo.svg" width="92" height="92" alt="Termnote logo">
</p>
<h1 align="center">Termnote</h1>
<p align="center">
  A Windows notebook for PowerShell and Markdown<br>
  <a href="#run-from-source">Build</a> ·
  <a href="#example-notebooks">Examples</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="LICENSE">MIT license</a>
</p>

Write instructions in Markdown, run PowerShell commands one block at a time, and save the output alongside the steps that produced it.

All command blocks in a project share one PowerShell session. Define a variable in one block, use it in another, and rerun either block as you work.

![The getting started notebook shows Markdown instructions and two PowerShell blocks that share variables to calculate a daily reading goal.](docs/screenshots/getting-started.png)

## Run from source

You need Windows, Windows PowerShell (`powershell.exe`), the Microsoft Edge WebView2 Runtime, and a Rust toolchain that supports the 2024 edition. For the MSVC toolchain, install Visual Studio Build Tools with the **Desktop development with C++** workload.

From the directory containing `Cargo.toml`, run:

```powershell
cargo run --locked
```

To build a release executable:

```powershell
cargo build --release --locked
.\target\release\termnote.exe
```

Cargo embeds the interface and PowerShell runner in the executable. No Node.js installation or separate frontend build is required.

## Interface language

Termnote starts in English on first launch. Choose **Language** in the title bar to switch between English and Russian, even while a command is running.

Termnote saves your choice in `%APPDATA%\Termnote\language.txt`. Switching languages leaves project files, command output, and the active PowerShell session unchanged.

## Example notebooks

Open either file with **Ctrl+O**. Both examples run offline using built-in PowerShell commands and sample data. They do not modify any files.

- [Getting started](examples/getting-started.termnote.json) — Calculate a reading goal across three blocks, then change one variable and rerun the calculation.
- [Analyze a build log](examples/build-log.termnote.json) — Parse sample build events, count warnings and errors, and filter the report by severity.

<details>
<summary>Screenshot of the build log notebook</summary>

![The build log notebook chains three commands, groups events by severity, and displays the two errors in a table.](docs/screenshots/build-log.png)

</details>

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
4. Press **Ctrl+S** and save the project as `network-check.termnote.json`.

To run both steps with one click, enable **Run next** on the first block and press its play button. The down-arrow toggle sits next to the execution status.

## Working with blocks

- **Run one block** with the play button or **Shift+Enter**. Output appears below the command as it arrives.
- **Run a chain** by enabling **Run next** on each block that should continue to the next nonempty command. Markdown and blank commands are skipped.
- **Run all** executes every nonempty command in document order, including collapsed blocks. Both chains and full runs stop on the first reported error.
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

## Projects and sessions

Project files store block order, source text, captured output, execution numbers, results, and display settings as JSON. Opening a project restores the saved notebook without executing commands.

PowerShell variables, functions, and working-directory changes live only in the running session. After reopening a project, rerun the setup blocks before commands that depend on them. A new session starts in the project file's directory if the project has a file path. Otherwise, it inherits Termnote's working directory.

> **Before sharing or running a project:** Review its commands and saved output. Commands run with your Windows account's permissions. The JSON file can contain secrets printed by a command or written directly into a block.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl+N | Create a project |
| Ctrl+O | Open a project |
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
- [ ] **Navigation** — Search across blocks and jump to Markdown headings.
- [ ] **Shell support** — Add PowerShell 7 and explore Bash through WSL.

## Development

Run the Rust tests on Windows with `cargo test --locked`. The runner tests start real PowerShell processes.

| File | Responsibility |
| --- | --- |
| [src/main.rs](src/main.rs) | Application lifecycle and message routing |
| [src/window.rs](src/window.rs) | Window creation, resizing, and embedded WebView assets |
| [src/project.rs](src/project.rs) | File dialogs and project writes |
| [src/runner.rs](src/runner.rs) and [src/runner.ps1](src/runner.ps1) | PowerShell session, output streaming, and process cleanup |
| [ui/cells.js](ui/cells.js) and [ui/editor.js](ui/editor.js) | Block controls and CodeMirror integration |
| [ui/execution.js](ui/execution.js) and [ui/events.js](ui/events.js) | Execution queue and responses from Rust |
| [ui/project.js](ui/project.js) | JSON validation, restoration, and unsaved changes |

Rebuild after editing files under `ui/` so the executable picks up the changes.

## License

Termnote is distributed under the [MIT License](LICENSE). The bundled CodeMirror editor retains its [own MIT license](ui/vendor/codemirror/LICENSE).

