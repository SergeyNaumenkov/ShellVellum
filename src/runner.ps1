[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding
$ProgressPreference = 'SilentlyContinue'
$tnMarker = [guid]::NewGuid().ToString()
$tnOwnBlocks = $false
$tnInitialNames = @(Get-Variable -Name * | ForEach-Object { $_.Name })
[Console]::WriteLine($tnMarker)
while ($null -ne ($tnLine = [Console]::ReadLine())) {
    $tnFailed = $false
    $tnWarning = $false
    try {
        $tnSource = ConvertFrom-Json -InputObject $tnLine
        # Source blocks travel as JSON data, never as part of the command text.
        # Refresh the mapping on every run, including after the last block is deleted.
        if ($tnSource -isnot [string] -and $null -ne $tnSource.code) {
            if ($tnSource.snippets.Count -gt 0 -or $tnOwnBlocks) {
                $blocks = @{}
                foreach ($tnSnippet in $tnSource.snippets) {
                    $blocks[$tnSnippet.name] = $tnSnippet.source
                }
                $tnOwnBlocks = $true
            }
            $tnSource = $tnSource.code
        } elseif ($tnSource -isnot [string]) {
            try {
                Invoke-TermnoteVariables $tnSource.change
            } catch {
                [Console]::WriteLine($tnMarker + '1')
                continue
            }
            [Console]::WriteLine($tnMarker + '0')
            continue
        }
        $global:LASTEXITCODE = 0
        $tnBlock = [scriptblock]::Create($tnSource)
        . $tnBlock *>&1 | ForEach-Object {
            # Windows PowerShell wraps native stderr in ErrorRecords, including
            # notices from successful programs. Preserve the message without
            # PowerShell's error metadata and check the exit code below.
            if ($_ -is [Management.Automation.ErrorRecord] -and
                $_.FullyQualifiedErrorId -in @('NativeCommandError', 'NativeCommandErrorMessage')) {
                $tnWarning = $true
                # ToString() substitutes the exception type for an empty stderr line.
                $_.Exception.Message
            } else {
                if ($_ -is [Management.Automation.ErrorRecord]) { $tnFailed = $true }
                if ($_ -is [Management.Automation.WarningRecord]) { $tnWarning = $true }
                $_
            }
        } | Out-String -Stream -Width 240 | ForEach-Object { [Console]::WriteLine($_) }
    } catch {
        $tnFailed = $true
        [Console]::WriteLine($_.ToString())
    }
    if ($global:LASTEXITCODE -ne 0) {
        $tnFailed = $true
        [Console]::WriteLine("Exit code: $global:LASTEXITCODE")
    }
    if ($tnFailed) {
        [Console]::WriteLine($tnMarker + '1')
    } elseif ($tnWarning) {
        [Console]::WriteLine($tnMarker + '2')
    } else {
        [Console]::WriteLine($tnMarker + '0')
    }
}
