[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding
$ProgressPreference = 'SilentlyContinue'
$tnMarker = [guid]::NewGuid().ToString()
[Console]::WriteLine($tnMarker)
while ($null -ne ($tnLine = [Console]::ReadLine())) {
    $tnFailed = $false
    $global:LASTEXITCODE = 0
    try {
        $tnSource = ConvertFrom-Json -InputObject $tnLine
        $tnBlock = [scriptblock]::Create($tnSource)
        . $tnBlock *>&1 | ForEach-Object {
            if ($_ -is [Management.Automation.ErrorRecord]) { $tnFailed = $true }
            $_
        } | Out-String -Stream -Width 240 | ForEach-Object { [Console]::WriteLine($_) }
    } catch {
        $tnFailed = $true
        [Console]::WriteLine($_.ToString())
    }
    if ($global:LASTEXITCODE -ne 0) {
        $tnFailed = $true
        [Console]::WriteLine("Exit code: $global:LASTEXITCODE")
    }
    [Console]::WriteLine($tnMarker + [int]$tnFailed)
}
