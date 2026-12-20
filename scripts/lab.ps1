param([ValidateSet('start','stop','seed')][string]$Action='start')
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
New-Item .ops -ItemType Directory -Force | Out-Null
$lab=@('compose','-p','fashionlab','--env-file','.ops/lab.env','-f','infrastructure/docker/compose.yaml','-f','infrastructure/docker/lab.yaml')
if (!(Test-Path .ops/lab.env)) { & ./scripts/setup.ps1 .ops/lab.env }
foreach ($key in 'RESEND_API_KEY','PAYOS_API_KEY','PAYOS_CLIENT_ID','PAYOS_CHECKSUM_KEY','AI_API_KEY','OPENROUTER_API_KEY','GEMINI_API_KEY') {
    Set-Item "Env:$key" ''
}
if ($Action -eq 'stop') { docker @lab stop; exit $LASTEXITCODE }
if ($Action -eq 'start') {
    docker @lab up -d --no-build postgres kafka auth-service catalog-service order-service notification-service ai-service api-gateway
    if ($LASTEXITCODE) {throw 'Lab start failed'}
    for ($i=0; $i -lt 60; $i++) {
        try { Invoke-RestMethod http://127.0.0.1:18080/api/v1/products -TimeoutSec 3 | Out-Null; break } catch {Start-Sleep 2}
    }
}
Get-Content scripts/seed/catalog-demo.sql -Raw | docker @lab exec -T postgres psql -U fashion -d fashion_catalog -v ON_ERROR_STOP=1
if ($LASTEXITCODE) {throw 'Lab seed failed'}
