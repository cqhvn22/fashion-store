param([string]$EnvFile)
# Only start the local instance configured by the FashionHub setup script.
if (!$IsWindows -or !(Test-Path -LiteralPath $EnvFile)) {return}
$entry = Get-Content -LiteralPath $EnvFile | Where-Object { $_ -match '^OLLAMA_BASE_URL=' } | Select-Object -Last 1
if ($entry -notmatch '^OLLAMA_BASE_URL=["'']?http://host\.docker\.internal:11435/?["'']?\s*$') {return}
try {
    & "$PSScriptRoot/start-ollama-rag.ps1" -InstalledOnly
} catch {
    Write-Warning "Không khởi động được Ollama. Kiểm tra scripts/setup/start-ollama-rag.ps1. $($_.Exception.Message)"
}
