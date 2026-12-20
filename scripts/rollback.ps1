param([string]$Manifest)
. "$PSScriptRoot/ops.ps1"
if (!$Manifest) {$Manifest="$state/previous.json"}
$old=Get-Content $Manifest -Raw | ConvertFrom-Json -AsHashtable
$services=@($old.changed)
if (!$services.Count -or ($services | Where-Object {$_ -notin $apps})) {throw 'Invalid manifest'}
try {
    foreach ($app in $services) {Invoke-Engine image inspect $old.images[$app] --format '{{.Id}}' | Out-Null}
    Set-Images $old.images $services
    if ('api-gateway' -in $services -and 'frontend' -notin $services) {
        Invoke-Stack exec -T frontend nginx -s reload
    }
    & ./scripts/health-check.ps1
    Copy-Item "$state/images.json" "$state/current.json" -Force
    Set-Content "$state/version" $old.sha
    Write-History rollback $old.sha $services
    Get-Versions
} catch {
    Write-History rollback_failed $old.sha $services
    throw
}
