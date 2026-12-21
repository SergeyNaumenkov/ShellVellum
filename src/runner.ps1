[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding
$ProgressPreference = 'SilentlyContinue'
$svMarker = [guid]::NewGuid().ToString()
$svOwnBlocks = $false
$svOwnForms = $false
$svInitialNames = @(Get-Variable -Name * | ForEach-Object { $_.Name })
[Console]::WriteLine($svMarker)
while ($null -ne ($svLine = [Console]::ReadLine())) {
    $svFailed = $false
    $svWarning = $false
    try {
        $svSource = ConvertFrom-Json -InputObject $svLine
        # Source blocks travel as JSON data, never as part of the command text.
        # Refresh the mapping on every run, including after the last block is deleted.
        if ($svSource -isnot [string] -and $null -ne $svSource.code) {
            if ($svSource.blockInput -is [string]) {
                $blockInput = $svSource.blockInput
            }
            if ($svSource.snippets.Count -gt 0 -or $svOwnBlocks) {
                $blocks = @{}
                foreach ($svSnippet in $svSource.snippets) {
                    $blocks[$svSnippet.name] = $svSnippet.source
                }
                $svOwnBlocks = $true
            }
            # Keep JSON types intact. Never interpolate form values into script source.
            if ($svSource.forms.Count -gt 0 -or $svOwnForms) {
                $forms = @{}
                foreach ($svForm in $svSource.forms) {
                    $forms[$svForm.name] = @{}
                    foreach ($svField in $svForm.fields) {
                        $forms[$svForm.name][$svField.key] = $svField.value
                    }
                }
                $svOwnForms = $true
            }
            # Evaluate once in a child scope, before asking for input. A check
            # never executes the command body, even if both arrive together.
            if ($null -ne $svSource.condition) {
                $global:LASTEXITCODE = 0
                $svMatch = & {
                    $ErrorActionPreference = 'Stop'
                    & ([scriptblock]::Create($svSource.condition))
                }
                if ($svMatch -isnot [bool] -or $global:LASTEXITCODE -ne 0) {
                    throw 'Run condition must return one Boolean ($true or $false).'
                }
                if ($svMatch) { [Console]::WriteLine($svMarker + '0') }
                else { [Console]::WriteLine($svMarker + '3') }
                continue
            }
            $svSource = $svSource.code
        } elseif ($svSource -isnot [string]) {
            try {
                Invoke-ShellVellumVariables $svSource.change
            } catch {
                [Console]::WriteLine($svMarker + '1')
                continue
            }
            [Console]::WriteLine($svMarker + '0')
            continue
        }
        $global:LASTEXITCODE = 0
        $svBlock = [scriptblock]::Create($svSource)
        . $svBlock *>&1 | ForEach-Object {
            # Windows PowerShell wraps native stderr in ErrorRecords, including
            # notices from successful programs. Preserve the message without
            # PowerShell's error metadata and check the exit code below.
            if ($_ -is [Management.Automation.ErrorRecord] -and
                $_.FullyQualifiedErrorId -in @('NativeCommandError', 'NativeCommandErrorMessage')) {
                $svWarning = $true
                # ToString() substitutes the exception type for an empty stderr line.
                $_.Exception.Message
            } else {
                if ($_ -is [Management.Automation.ErrorRecord]) { $svFailed = $true }
                if ($_ -is [Management.Automation.WarningRecord]) { $svWarning = $true }
                $_
            }
        } | Out-String -Stream -Width 240 | ForEach-Object { [Console]::WriteLine($_) }
    } catch {
        $svFailed = $true
        [Console]::WriteLine($_.ToString())
    }
    if ($global:LASTEXITCODE -ne 0) {
        $svFailed = $true
        [Console]::WriteLine("Exit code: $global:LASTEXITCODE")
    }
    if ($svFailed) {
        [Console]::WriteLine($svMarker + '1')
    } elseif ($svWarning) {
        [Console]::WriteLine($svMarker + '2')
    } else {
        [Console]::WriteLine($svMarker + '0')
    }
}
