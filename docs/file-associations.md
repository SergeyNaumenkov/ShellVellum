# Opening Termnote projects from Windows Explorer

Status: planned for consideration in v0.2.0.

## Agreed behavior

Double-clicking a project opens it directly in Termnote, skipping the welcome
screen. **Opening a project must never execute commands or start PowerShell.**
The same rule applies to every way of opening a file.

- Restore block order, source text, Markdown, collapsed sections, saved output,
  execution numbers, and result colors.
- Restore **Run next** settings without starting a chain. A saved result is
  historical and does not imply that a command ran in the current session.
- Start a fresh PowerShell session only when the user explicitly runs a command
  or chooses **Run all**. Variables and working directories from previous
  sessions are not restored.

## Proposed file format

Use `.termnote` for new projects, for example `deployment.termnote`. Keep the
existing version 1 JSON schema. The alternative extension discussed was
`.jsontm`. Confirm the extension before registering it with Windows.

- Continue opening existing `.termnote.json` projects.
- Preserve the current file path on **Save**. Offer the new extension through
  **Save as** and support importing and exporting JSON.
- Associate only the Termnote extension with the app. Leave the system handler
  for ordinary `.json` files unchanged.

## Proposed Windows integration

- Accept a project path as a command-line argument, including paths with spaces
  and non-ASCII characters. For example, `termnote.exe "My Projects\demo.termnote"`.
- Reuse the existing project validation and loading code for Explorer, the
  command line, the Open dialog, and drag and drop.
- Open each project launched from Explorer in a new window. When replacing a
  project in the current window, keep the unsaved-changes prompt.
- Add **Settings → File associations** with **Register** and **Remove association**
  actions for the current Windows user. Respect the user's default app choice.
- Give project files a document icon distinct from the application icon.
- Allow users to register again after moving the portable executable. Consider
  an installer later to provide a stable executable path.

## Acceptance checks

1. Double-click a project with saved results and **Run next** enabled. Verify
   that the notebook opens, no PowerShell process starts, and the execution
   counter stays unchanged.
2. Run the first block manually. Verify that the chain starts only then and
   stops on an error.
3. Open an older `.termnote.json` project, save a copy with the new extension,
   and reopen it. Compare the block contents and saved results.
4. Open a missing or malformed file. Show a localized error and preserve any
   open project and unsaved edits.
5. Test registration, removal, and re-registration after moving the executable.
   Verify that unrelated JSON files still open in their original application.
