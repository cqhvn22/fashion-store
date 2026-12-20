param([string]$EnvFile='.env')
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
if (!(Test-Path $EnvFile)) {
    Copy-Item .env.example $EnvFile
    $text=Get-Content $EnvFile -Raw
    $text=$text.Replace('POSTGRES_PASSWORD=change-me','POSTGRES_PASSWORD='+[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(20)))
    Set-Content $EnvFile $text -Encoding utf8NoBOM
}
if (!(Select-String -Path $EnvFile -Pattern '^GRAFANA_PASSWORD=.+' -Quiet)) {
    $text=(Get-Content $EnvFile -Raw) -replace '(?m)^GRAFANA_PASSWORD=\s*$',''
    Set-Content $EnvFile ($text.TrimEnd()+"`nGRAFANA_PASSWORD="+[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(20))) -Encoding utf8NoBOM
}
& ./scripts/setup/prepare-env.ps1 -EnvFile $EnvFile
