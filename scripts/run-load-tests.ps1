param([switch]$Smoke)
. "$PSScriptRoot/ops.ps1"
$levels=10,30,50
$warm=30; $steady=120; $repeat=3
if ($Smoke) {$levels=@(2); $warm=2; $steady=6; $repeat=1}
$dir="$PWD/.ops/load-$(Get-Date -Format yyyyMMdd-HHmmss)"
New-Item $dir -ItemType Directory | Out-Null
Write-Host $dir
foreach ($level in $levels) {
    python scripts/lab_test.py load
    if ($LASTEXITCODE) {throw 'Start lab.ps1 first'}
    foreach ($i in 1..$repeat) {
        $run="$level-$i-$(Get-Date -Format yyyyMMddHHmmss)"
        $before=python scripts/lab_test.py stock
        if ($LASTEXITCODE -or [int]$before -lt $level) {throw 'Check lab stock'}
        $job=Start-Job -ArgumentList $dir,$run -ScriptBlock {
            param($dir,$run)
            while ($true) {
                $containers=docker ps --filter label=com.docker.compose.project=fashionlab -q
                if ($containers) {
                    docker stats --no-stream --format '{{json .}}' @containers | ForEach-Object {
                        $s=$_ | ConvertFrom-Json
                        [pscustomobject]@{time=[datetime]::UtcNow;container=$s.Name;cpu=$s.CPUPerc;memory=$s.MemUsage} | Export-Csv "$dir/$run-resources.csv" -Append
                    }
                }
                Start-Sleep 3
            }
        }
        try {
            Invoke-Engine run --rm --network fashionlab_default -v "${PWD}/scripts/load.js:/load.js:ro" -v "${PWD}/.ops/load.json:/data/load.json:ro" -v "${dir}:/results" -e "WARM=$warm" -e "STEADY=$steady" -e "USERS=$level" -e "RUN=$run" grafana/k6:1.2.3 run --quiet /load.js
        } finally {Stop-Job $job; Remove-Job $job}
        $after=python scripts/lab_test.py stock
        if ($LASTEXITCODE) {throw 'Stock check failed'}
        $m=(Get-Content "$dir/$run.json" -Raw | ConvertFrom-Json).metrics
        $v=$m.steady_ms.values
        [pscustomobject]@{run=$run;vus=$level;warmup=$warm;seconds=$steady;avg=$v.avg;p50=$v.med;p95=$v.'p(95)';p99=$v.'p(99)';rps=$m.steady_requests.values.count/$steady;errorRate=$m.steady_errors.values.rate;before=$before;after=$after} | Export-Csv "$dir/summary.csv" -Append
        Import-Csv "$dir/summary.csv" | ConvertTo-Html -Title 'FashionHub k6' | Set-Content "$dir/report.html"
        if ($before -ne $after) {throw 'Stock mismatch'}
    }
}
Import-Csv "$dir/summary.csv" | Format-Table
python scripts/summarize-load.py $dir
if ($LASTEXITCODE) {throw "Aggregation failed"}
Import-Csv "$dir/levels.csv" | Format-Table
