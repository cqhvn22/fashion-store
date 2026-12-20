$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$folder="$PWD/.ops/demo-$(Get-Date -Format yyyyMMddHHmmss)"
New-Item "$folder/scripts" -ItemType Directory -Force | Out-Null
Copy-Item scripts/prepare-demo.ps1 "$folder/scripts/"
foreach ($file in git ls-files --cached --others --exclude-standard -- backend) {
    if (Test-Path -LiteralPath $file -PathType Leaf) {
        New-Item (Split-Path "$folder/$file") -ItemType Directory -Force | Out-Null
        Copy-Item -LiteralPath $file -Destination "$folder/$file"
    }
}
& "$folder/scripts/prepare-demo.ps1" V2
docker build -t fashionproof-catalog:v2 -f "$folder/backend/catalog-service/Dockerfile" "$folder/backend"
if ($LASTEXITCODE) {throw 'V2 build failed'}
& "$folder/scripts/prepare-demo.ps1" V1
$file='backend/catalog-service/src/main/java/com/fashion/catalog/CatalogResource.java'
if ((Get-FileHash $file).Hash -ne (Get-FileHash "$folder/$file").Hash) {throw 'V1 restore mismatch'}
& ./scripts/setup.ps1 .ops/proof.env
function Start-Proof([string]$tag,[bool]$v2) {
    $env:PROOF_TAG=$tag
    docker compose -p fashionproof --env-file .ops/proof.env -f infrastructure/docker/proof.yaml up -d --no-build
    if ($LASTEXITCODE) {throw 'Proof start failed'}
    foreach ($i in 1..30) {
        try {Invoke-RestMethod http://127.0.0.1:18082/q/health -TimeoutSec 3 | Out-Null; break}
        catch {if ($i -eq 30){throw};Start-Sleep 2}
    }
    if (!$script:seeded) {
        Get-Content scripts/seed/defense.sql -Raw | docker exec -i fashionproof-proofdb-1 psql -U proof -d proof
        if ($LASTEXITCODE) {throw 'Proof seed failed'}
        $script:seeded=$true
    }
    $p=(Invoke-RestMethod http://127.0.0.1:18082/api/v1/products/slug/demo-polo-3370).data
    if ($p.variants.Count -ne 3) {throw 'Lost demo data'}
    foreach ($v in $p.variants) {
        $expected=if ($v2) {$v.stockQuantity -in 1..5} else {$null}
        if ($v.lowStock -ne $expected) {throw "Wrong flag $($v.sku)"}
        Write-Host "$tag $($v.size) $($v.stockQuantity) lowStock=$($v.lowStock)"
    }
}
try {
    Start-Proof fashionhub-catalog-service:latest $false
    Start-Proof fashionproof-catalog:v2 $true
    Start-Proof fashionhub-catalog-service:latest $false
} finally {
    docker compose -p fashionproof --env-file .ops/proof.env -f infrastructure/docker/proof.yaml stop proofcatalog proofdb
}
