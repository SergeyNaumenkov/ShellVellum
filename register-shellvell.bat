@echo off
setlocal DisableDelayedExpansion

set "SHELLVELLUM_ASSOC_EXE=%~dp0shellvellum.exe"
if not exist "%SHELLVELLUM_ASSOC_EXE%" set "SHELLVELLUM_ASSOC_EXE=%~dp0target\release\shellvellum.exe"
if not exist "%SHELLVELLUM_ASSOC_EXE%" set "SHELLVELLUM_ASSOC_EXE=%~dp0target\debug\shellvellum.exe"
if not "%~1"=="" set "SHELLVELLUM_ASSOC_EXE=%~f1"
if not exist "%SHELLVELLUM_ASSOC_EXE%" (
    echo ShellVellum executable was not found. 1>&2
    echo Usage: %~nx0 "C:\path\to\shellvellum.exe" 1>&2
    exit /b 1
)

powershell.exe -NoLogo -NoProfile -NonInteractive -Command ^
    "$ErrorActionPreference = 'Stop';" ^
    "$exe = Get-Item -LiteralPath $env:SHELLVELLUM_ASSOC_EXE;" ^
    "if ($exe.PSIsContainer -or $exe.Extension -ne '.exe') { throw 'Expected a path to the ShellVellum executable.' };" ^
    "$quote = [char]34;" ^
    "$source = '[System.Runtime.InteropServices.DllImport(' + $quote + 'shell32.dll' + $quote + ')] public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);';" ^
    "$shell = Add-Type -MemberDefinition $source -Name AssociationNotifier -Namespace ShellVellum -PassThru;" ^
    "$root = 'Software\Classes\'; $progId = 'ShellVellum.Notebook';" ^
    "$registry = [Microsoft.Win32.Registry]::CurrentUser;" ^
    "$registry.CreateSubKey($root + $progId).SetValue('', 'ShellVellum Notebook');" ^
    "$registry.CreateSubKey($root + $progId + '\DefaultIcon').SetValue('', ('{0}{1}{0},0' -f $quote, $exe.FullName));" ^
    "$command = '{0}{1}{0} {0}%%1{0}' -f $quote, $exe.FullName;" ^
    "$registry.CreateSubKey($root + $progId + '\shell\open\command').SetValue('', $command);" ^
    "$extension = $registry.CreateSubKey($root + '.shellVell');" ^
    "if (-not $extension.GetValue('')) { $extension.SetValue('', $progId) };" ^
    "$extension.CreateSubKey('OpenWithProgids').SetValue($progId, '', [Microsoft.Win32.RegistryValueKind]::String);" ^
    "$shell::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero);"
if errorlevel 1 exit /b 1

echo .shellVell registered for the current user.
echo If another app is selected, choose ShellVellum in Windows Open with.
