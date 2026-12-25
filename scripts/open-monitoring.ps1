#requires -Version 7.4
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
$pages = @(
    'https://github.com/cqhvn22/fashion-store/actions'
    'http://localhost:9090/targets'
    'http://localhost:9090/alerts'
    'http://localhost:3001/d/fashionhub?from=now-5m&to=now&refresh=10s'
)
function Start-FashionHubRunner {
    $dir = 'D:\actions-runner'
    $config = Get-Content "$dir\.runner" -Raw | ConvertFrom-Json
    if ($config.gitHubUrl.TrimEnd('/') -ne 'https://github.com/cqhvn22/fashion-store') {
        throw 'Runner chưa được cấu hình cho kho FashionHub.'
    }
    $lock = [Threading.Mutex]::new($false, 'Local\FashionHubRunnerStartup')
    $held = $false
    try {
        try { $held = $lock.WaitOne(30000) } catch [Threading.AbandonedMutexException] { $held = $true }
        if (!$held) { throw 'Runner đang khởi động ở cửa sổ khác.' }
        $worker = $null
        for ($i = 0; $i -lt 25; $i++) {
            $listener = Get-Process -Name Runner.Listener -ErrorAction SilentlyContinue |
                Where-Object { $_.Path -eq "$dir\bin\Runner.Listener.exe" }
            if ($listener) {
                Write-Host "GitHub Runner $($config.agentName) đang chạy (PID $($listener.Id))."
                return
            }
            if (!$worker) {
                $worker = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c run.cmd' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
            } elseif ($worker.HasExited) { break }
            Start-Sleep 1
        }
        throw "Không khởi động được GitHub Runner. Xem nhật ký tại $dir\_diag."
    } finally {
        if ($held) { $lock.ReleaseMutex() }
        $lock.Dispose()
    }
}
try {
    Write-Host 'FashionHub | Đang kiểm tra Docker Desktop...'
    docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE) {
        docker desktop start --timeout 120
        if ($LASTEXITCODE) { throw 'Hãy mở Docker Desktop và thử lại.' }
    }
    $localEnv = $env:FASHION_ENV ?? 'D:/FashionOps/.env'
    & "$PSScriptRoot/setup/ensure-ollama.ps1" -EnvFile $localEnv
    try { Start-FashionHubRunner } catch {
        if ($CheckOnly) { throw }
        Write-Warning $_.Exception.Message
        Read-Host 'Nhấn Enter để tiếp tục mở giám sát' | Out-Null
    }
    $services = 'stats','prometheus','grafana'
    $missing = @()
    foreach ($service in $services) {
        $id = docker ps -aq --filter label=com.docker.compose.project=fashionhub --filter "label=com.docker.compose.service=$service"
        if ($LASTEXITCODE) { throw 'Không đọc được trạng thái Docker.' }
        if (!$id) { $missing += $service; continue }
        if ((docker inspect --format '{{.State.Running}}' $id) -ne 'true') {
            docker start $id
            if ($LASTEXITCODE) { throw "Không khởi động được $service." }
        }
    }
    if ($missing.Count) {
        $file = $env:FASHION_ENV
        if (!$file) { $file = if (Test-Path 'D:\FashionOps\.env') { 'D:\FashionOps\.env' } else { '.env' } }
        docker compose -p fashionhub --env-file $file -f infrastructure/docker/compose.yaml -f infrastructure/monitoring/compose.yaml up -d --no-deps --no-recreate @missing
        if ($LASTEXITCODE) { throw 'Không tạo được dịch vụ giám sát.' }
    }
    foreach ($url in 'http://localhost:9090/-/ready','http://localhost:3001/api/health') {
        $deadline = (Get-Date).AddSeconds(90)
        while ($true) {
            try {
                Invoke-WebRequest $url -TimeoutSec 4 | Out-Null
                Write-Host "OK  $url"
                break
            } catch {
                if ((Get-Date) -gt $deadline) { throw }
                Start-Sleep 2
            }
        }
    }
} catch {
    if ($CheckOnly) { throw }
    Write-Warning $_.Exception.Message
    Read-Host 'Nhấn Enter để tiếp tục mở các trang' | Out-Null
}
if (!$CheckOnly) {
    foreach ($page in $pages) { Start-Process -FilePath $page }
}
