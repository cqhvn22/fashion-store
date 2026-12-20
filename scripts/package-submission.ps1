. "$PSScriptRoot/ops.ps1"
$archive="$state/FashionHub-$(Get-Date -Format yyyyMMdd-HHmmss).zip"
$files=git -c core.quotePath=false ls-files --cached --others --exclude-standard -- .github ai-service backend docs frontend infrastructure scripts README.md Makefile .env.example .gitignore
if ($LASTEXITCODE) {throw 'Cannot enumerate source'}
$zip=[IO.Compression.ZipFile]::Open($archive,'Create')
try {
    foreach ($file in $files) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf) -or $file -match '(?i)(^|/)(\.env(?!\.example$)|\.ops/|node_modules/|target/|dist/|__pycache__/)|\.(pem|key|log|dump|rar|zip|pfx)$') {continue}
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Resolve-Path -LiteralPath $file).Path,$file) | Out-Null
    }
} finally { $zip.Dispose() }
Write-Host $archive
