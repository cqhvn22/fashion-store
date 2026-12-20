. "$PSScriptRoot/ops.ps1"
$role=Get-DbRole
Get-Content scripts/seed/defense.sql -Raw | docker @base exec -T postgres psql -U $role -d fashion_catalog
if ($LASTEXITCODE) {throw 'Demo seed failed'}
Write-Host 'http://localhost:3000/products/demo-polo-3370'
