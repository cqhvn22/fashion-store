param([int]$Attempts=30)
. "$PSScriptRoot/ops.ps1"
$urls=@(8080..8084 | ForEach-Object {"http://127.0.0.1:$_/q/health"}) + @('http://127.0.0.1:8000/health','http://127.0.0.1:3000/login','http://127.0.0.1:3000/api/v1/products?limit=1')
foreach ($i in 1..$Attempts) {
    try {
        foreach ($url in $urls) {
            $res=Invoke-WebRequest $url -TimeoutSec 5
            if ($url -match '/health' -and ($res.Content | ConvertFrom-Json).status -notin 'UP','ok') { throw "Not ready $url" }
            if ($url -match 'products' -and !($res.Content | ConvertFrom-Json).success) {throw 'Catalog smoke failed'}
            if ($url -match 'login' -and $res.Content -notmatch 'id="root"') {throw 'Frontend smoke failed'}
        }
        $urls | ForEach-Object {Write-Host "OK $_"}
        return
    } catch { if ($i -eq $Attempts) {throw "Failed $url $_"}; Start-Sleep 3 }
}
