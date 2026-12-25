param(
    [string]$ModelsPath = 'D:\Fashion-OllamaModels',
    [int]$Port = 11435,
    [switch]$InstalledOnly
)

$ErrorActionPreference = 'Stop'
$ollama = (Get-Command ollama -ErrorAction SilentlyContinue)?.Source
if (!$ollama) { $ollama = "$env:LOCALAPPDATA/Programs/Ollama/ollama.exe" }
if (!(Test-Path -LiteralPath $ollama)) { throw 'Chưa tìm thấy Ollama.' }
if ($InstalledOnly -and !(Test-Path -LiteralPath $ModelsPath)) { throw 'Chưa cài mô hình trên ổ D.' }
$resolved = [IO.Path]::GetFullPath($ModelsPath)
New-Item -ItemType Directory -Path $resolved -Force | Out-Null
$env:OLLAMA_MODELS = $resolved
$env:OLLAMA_HOST = "127.0.0.1:$Port"
$endpoint = "http://127.0.0.1:$Port"

try {
    $null = Invoke-RestMethod -Uri "$endpoint/api/tags" -TimeoutSec 2
} catch {
    Start-Process -FilePath $ollama -ArgumentList 'serve' -WindowStyle Hidden
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Seconds 1
        try {
            $null = Invoke-RestMethod -Uri "$endpoint/api/tags" -TimeoutSec 2
            $ready = $true
            break
        } catch { }
    }
    if (-not $ready) { throw "Ollama could not start at $endpoint" }
}

$installed = @((Invoke-RestMethod -Uri "$endpoint/api/tags").models | ForEach-Object name)
foreach ($model in @('qwen3-embedding:0.6b')) {
    if ($model -notin $installed) {
        if ($InstalledOnly) { throw "Thiếu mô hình $model ở $ModelsPath" }
        & $ollama pull $model
        if ($LASTEXITCODE -ne 0) { throw "Could not pull $model" }
    }
}
Write-Output "Ollama RAG ready at $endpoint; models at $resolved"
