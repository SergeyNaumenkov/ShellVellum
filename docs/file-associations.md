# Opening ShellVellum notebooks from Windows Explorer

ShellVellum saves new notebooks with the `.shellVell` extension. They contain
JSON in version 1 or 2 of the notebook format. Use **Open** for either extension.
**Save** keeps the current filename, and **Save As** lets you choose between
a ShellVellum notebook and a JSON file.

## Register the extension

Run [register-shellvell.bat](../register-shellvell.bat) as your regular Windows
user. The script looks for `shellvellum.exe` next to itself, then in
`target\release` and `target\debug`. You can also pass the full executable path.

```powershell
.\register-shellvell.bat "C:\Apps\ShellVellum\shellvellum.exe"
```

Double-click a `.shellVell` file to open it in a new ShellVellum window.
If Windows already uses another app for this extension, choose ShellVellum
through **Open with** and set it as the default. The script leaves your
existing Windows choice and the `.json` association alone. Run the script
again after moving the executable.

## Open from the command line

```powershell
.\shellvellum.exe "My Projects\Demo.shellVell"
```

Opening a file restores the saved notebook without executing any blocks.
PowerShell starts when you explicitly run a command block.

Possible follow-ups include drag-and-drop opening, a dedicated document icon,
and controls in Settings to register or remove the association.
