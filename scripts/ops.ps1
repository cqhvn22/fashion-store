#requires -Version 7.4
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$state=$env:FASHION_STATE ?? "$PWD/.ops"
$envFile=$env:FASHION_ENV ?? "$PWD/.env"
New-Item $state -ItemType Directory -Force | Out-Null
$base=@('compose','--env-file',$envFile,'-f','infrastructure/docker/compose.yaml')
$monitor=@('-f','infrastructure/monitoring/compose.yaml')
$apps=@('auth-service','catalog-service','order-service','notification-service','ai-service','api-gateway','frontend')
$databases='fashion_auth','fashion_catalog','fashion_order','fashion_notification','fashion_ai'
function Invoke-Engine {
    & docker @args
    if ($LASTEXITCODE) {throw "Docker failed ($LASTEXITCODE) on $($args[0])"}
}
function Invoke-Stack { Invoke-Engine @base @args }
function Get-DbRole { (Invoke-Stack exec -T postgres printenv POSTGRES_USER).Trim() }
function Get-Versions {
    $map=@{}
    foreach ($app in $apps) {
        $id=Invoke-Stack ps -a -q $app
        if ($id) { $map[$app]=Invoke-Engine inspect --format '{{.Config.Image}}' $id }
    }
    return $map
}
function Set-Images($map,$services) {
    $config=@{}
    foreach ($app in $map.Keys) { $config[$app]=@{image=$map[$app]} }
    @{services=$config} | ConvertTo-Json -Depth 5 | Set-Content "$state/images.json"
    Invoke-Stack -f "$state/images.json" up -d --no-deps --no-build --pull never @services
}
function Write-History($event,$version,$changed) {
    @{time=[datetime]::UtcNow;result=$event;version=$version;services=@($changed)} |
        ConvertTo-Json -Compress | Add-Content "$state/history.jsonl"
}

function Get-ChangedApps([string[]]$paths) {
    $apps | Where-Object {
        $app=$_
        $paths -match '^infrastructure/docker/compose.yaml$' -or
        ($app -in 'frontend','ai-service' -and $paths -match "^$app/") -or
        ($app -notin 'frontend','ai-service' -and $paths -match "^backend/($app/|common/|pom.xml|.dockerignore)")
    }
}
