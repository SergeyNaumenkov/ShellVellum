# Return only bounded data previews. Never serialize the original PowerShell
# objects: that could evaluate script properties or expose credential contents.
function Get-ShellVellumPreview($Value) {
    if ($null -eq $Value) { return '$null' }
    $kind = $Value.GetType()
    if ($Value -is [array]) { return "[$($Value.Length)]" }
    if ($Value -is [string] -or $kind.IsPrimitive -or $kind.IsEnum -or
        $Value -is [decimal] -or $Value -is [datetime]) {
        $text = [string]$Value
        if ($text.Length -gt 256) { return $text.Substring(0, 256) + '...' }
        return $text
    }
    return '<' + $kind.Name + '>'
}

function Invoke-ShellVellumVariables($Change) {
    $ErrorActionPreference = 'Stop'
    $items = @()
    $updated = $null -eq $Change
    $budget = 200
    # Commands are dot-sourced one scope above this helper.
    foreach ($entry in (Get-Variable -Scope 1)) {
        $name = $entry.Name
        if ($svInitialNames -contains $name -or $name -in @(
            'svMatch','svField','svForm','svSnippet','svInitialNames','svLine','svFailed','svWarning','svSource','svBlock','LASTEXITCODE',
            'args','input','this','PSItem','_','Matches','foreach','switch','StackTrace'
        )) { continue }
        if ($items.Count -ge 100) { break }
        $value = $entry.Value
        $kind = if ($null -eq $value) { 'Null' } else { $value.GetType().Name }
        $editable = $kind -in @('String','Boolean','Int32','Int64','Double','Decimal') -and
            $name -match '^[\w]+$' -and $entry.Options -eq 'None' -and
            ($kind -ne 'String' -or ($value.Length -le 256 -and $value -notmatch '[\r\n]'))
        if ($null -ne $Change -and $name -ceq $Change.name) {
            if (!$editable -or $Change.value -isnot [string] -or $Change.type -ne $kind) {
                throw 'Invalid variable change'
            }
            if ($kind -in @('Decimal','Double') -and $Change.value.Contains(',')) {
                throw 'Use a decimal point'
            }
            # Convert data to the existing type without parsing executable source.
            $value = [Convert]::ChangeType($Change.value, $value.GetType(), [cultureinfo]::InvariantCulture)
            $entry.Value = $value
            $updated = $true
        }
        $children = @()
        if ($value -is [array] -or $value -is [hashtable]) {
            $keys = if ($value -is [hashtable]) { $value.Keys | Select-Object -First 20 }
                    elseif ($value.Length -gt 0 -and $value.Rank -eq 1) { 0..([Math]::Min(20,$value.Length)-1) }
            foreach ($key in $keys) {
                if ($budget -le 0) { break }
                $children += @{name=(Get-ShellVellumPreview $key); value=(Get-ShellVellumPreview $value[$key])}
                $budget--
            }
        } elseif ($value -is [PSCustomObject]) {
            foreach ($prop in $value.PSObject.Properties) {
                if ($children.Count -ge 20 -or $budget -le 0) { break }
                if ($prop.MemberType -ne 'NoteProperty') { continue }
                $children += @{name=(Get-ShellVellumPreview $prop.Name); value=(Get-ShellVellumPreview $prop.Value)}
                $budget--
            }
        }
        $items += @{name=$name; type=$kind; value=(Get-ShellVellumPreview $value); editable=$editable; children=$children}
    }
    if (!$updated) { throw 'Variable unavailable' }
    [Console]::WriteLine((ConvertTo-Json -InputObject $items -Depth 5 -Compress))
}
