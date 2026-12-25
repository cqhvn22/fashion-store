param([switch]$Build)
. "$PSScriptRoot/ops.ps1"
& "$PSScriptRoot/setup/ensure-ollama.ps1" -EnvFile $envFile
$env:COMPOSE_PARALLEL_LIMIT='2'
if (Test-Path "$state/current.json") {
    if ($Build) {throw 'Managed deployment. Use deploy.ps1 instead of rebuilding pinned images.'}
    Invoke-Stack @monitor -f "$state/current.json" up -d --no-build
} elseif ($Build) {
    Invoke-Stack @monitor up -d --build
} else {
    Invoke-Stack @monitor up -d
}
& ./scripts/health-check.ps1
Get-Versions
