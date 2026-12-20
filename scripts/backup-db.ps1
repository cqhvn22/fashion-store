param([string]$Destination)
. "$PSScriptRoot/ops.ps1"
if (!$Destination) { $Destination="$state/backup-$(Get-Date -Format yyyyMMdd-HHmmss)" }
New-Item $Destination -ItemType Directory | Out-Null
$role=Get-DbRole
foreach ($db in $databases) {
    # Keep binary archives out of the PowerShell pipeline.
    $temp="/tmp/$db-$([guid]::NewGuid()).dump"
    Invoke-Stack exec -T postgres pg_dump -U $role -Fc -f $temp $db
    Invoke-Stack exec -T postgres pg_restore --list $temp | Out-Null
    Invoke-Stack cp "postgres:$temp" "$Destination/$db.dump"
    Invoke-Stack exec -T postgres unlink $temp
}
Get-FileHash "$Destination/*.dump" | Select-Object @{n='file';e={Split-Path $_.Path -Leaf}},Hash | ConvertTo-Json | Set-Content "$Destination/checksums.json"
Write-Host "Backup $Destination"
