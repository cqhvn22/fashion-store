param([Parameter(Mandatory)][string]$Source,[ValidatePattern('^[a-z][a-z0-9_]{0,25}$')][string]$Prefix='restored',[switch]$Sandbox)
. "$PSScriptRoot/ops.ps1"
if ($Sandbox) {
    $base+=@('-p','fashionrestore','-f','infrastructure/docker/lab.yaml')
    Invoke-Stack up -d --wait postgres
}
$role=Get-DbRole
$manifest=Get-Content "$Source/checksums.json" -Raw | ConvertFrom-Json
foreach ($db in $databases) {
    if ((Get-FileHash "$Source/$db.dump").Hash -ne ($manifest | Where-Object file -eq "$db.dump").Hash) {throw "Checksum mismatch $db"}
}
foreach ($db in $databases) {
    $target="${Prefix}_$db"
    Invoke-Stack exec -T postgres createdb -U $role $target
    $temp="/tmp/$db-$([guid]::NewGuid()).dump"
    Invoke-Stack cp "$Source/$db.dump" "postgres:$temp"
    Invoke-Stack exec -T postgres pg_restore -U $role --no-owner --single-transaction -d $target $temp
    Invoke-Stack exec -T postgres unlink $temp
    Write-Host "Restored $target"
}
