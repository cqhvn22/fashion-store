param([switch]$CI,[switch]$DryRun,[switch]$WorkingTree)
. "$PSScriptRoot/ops.ps1"
$sha=git rev-parse HEAD
if ($LASTEXITCODE) {throw 'Git checkout required'}
if ($CI -and ($env:GITHUB_ACTIONS -ne 'true' -or $env:GITHUB_EVENT_NAME -ne 'push' -or $env:GITHUB_SHA -ne $sha -or $WorkingTree)) {throw 'Invalid CI context'}
if (git status --porcelain) {
    if (!$WorkingTree) {throw 'Commit first or use -WorkingTree for local verification'}
    $sha+="-local-$(Get-Date -Format yyyyMMddHHmmss)"
}
$last=if (Test-Path "$state/version") {(Get-Content "$state/version" -Raw).Trim()} else {'bootstrap'}
$changed=@($apps)
if ($last -match '^[a-f0-9]{40}$' -and !$WorkingTree) {
    git cat-file -e "$last^{commit}" 2>$null
    if (!$LASTEXITCODE) {
        $paths=@(git diff --name-only $last $sha)
        if ($LASTEXITCODE) {throw 'Git diff failed'}
        $changed=@(Get-ChangedApps $paths)
    }
}
Write-Host "Deploy $last -> $sha [$changed]"
if ($DryRun) {return}
$lock=[IO.File]::Open("$state/deploy.lock",'OpenOrCreate','ReadWrite','None')
$switched=$false
try {
    if (!$CI) {
        Invoke-Engine build -f backend/verify.Dockerfile backend
        Push-Location frontend
        try {
            foreach ($cmd in 'ci','test -- --maxWorkers=2 --minWorkers=1','run build') {
                $arguments=$cmd.Split(' ')
                & npm.cmd @arguments
                if ($LASTEXITCODE) {throw "npm $cmd failed"}
            }
        } finally {Pop-Location}
        $python=if (Test-Path .ops/venv/Scripts/python.exe) {"$PWD/.ops/venv/Scripts/python.exe"} else {'python'}
        Push-Location ai-service
        try {
            & $python -m compileall -q app
            if ($LASTEXITCODE) {throw 'Compile failed'}
            & $python -m pytest -q
            if ($LASTEXITCODE) {throw 'pytest failed'}
        } finally {Pop-Location}
    }
    & "$PSScriptRoot/setup/ensure-ollama.ps1" -EnvFile $envFile
    $env:COMPOSE_PARALLEL_LIMIT='2'
    Invoke-Stack up -d --wait --no-recreate postgres kafka mailpit
    Invoke-Stack @monitor up -d stats prometheus grafana
    if ($paths -match '^infrastructure/monitoring/' -or $last -eq 'bootstrap') {
        Invoke-Stack @monitor restart stats prometheus grafana
    }
    if (!$changed.Count) {
        & ./scripts/health-check.ps1
        Write-History unchanged $sha @()
        Set-Content "$state/version" $sha
        return
    }
    $old=Get-Versions
    $next=@{}
    foreach ($app in $apps) {
        if ($old[$app]) {
            $id=Invoke-Stack ps -a -q $app
            $image=Invoke-Engine inspect --format '{{.Image}}' $id
            if ($old[$app] -notmatch ':[a-f0-9]{40}(-local-\d+)?$') {
                $old[$app]="fashionhub-${app}:backup-"+$image.Substring(7,12)
                Invoke-Engine tag $image $old[$app]
            }
        }
        $tag=if ($app -in $changed) {"fashionhub-${app}:$sha"} else {$old[$app]}
        if (!$tag) {throw "Missing base version $app"}
        $next[$app]=@{image=$tag}
    }
    @{services=$next} | ConvertTo-Json -Depth 5 | Set-Content "$state/candidate.json"
    Invoke-Stack -f "$state/candidate.json" build @changed
    $canRestore=$old.Count -eq $apps.Count
    if ($canRestore) {
        @{sha=$last;images=$old;changed=$changed} | ConvertTo-Json -Depth 5 | Set-Content "$state/previous.json"
    }
    if ($canRestore -and ($WorkingTree -or $last -eq 'bootstrap' -or $paths -match '/(db/migration|migrations)/')) {
        & ./scripts/backup-db.ps1
    }
    $switched=$true
    # --no-deps bypasses the normal first-run gate. Only bootstrap a new stack.
    if ($last -eq 'bootstrap' -and $old.Count -eq 0) {
        Invoke-Stack -f "$state/candidate.json" up -d --no-deps --no-build --pull never auth-service catalog-service order-service notification-service
        Invoke-Stack -f "$state/candidate.json" run --rm --no-deps -T demo-seed
    }
    Invoke-Stack -f "$state/candidate.json" up -d --no-deps --no-build --pull never @changed
    if ('api-gateway' -in $changed -and 'frontend' -notin $changed) {
        Invoke-Stack exec -T frontend nginx -s reload
    }
    & ./scripts/health-check.ps1
    Copy-Item "$state/candidate.json" "$state/current.json" -Force
    Set-Content "$state/version" $sha
    Write-History success $sha $changed
    Get-Versions
} catch {
    Write-History failed $sha $changed
    if ($switched -and $canRestore) { & ./scripts/rollback.ps1 }
    throw
} finally { $lock.Dispose() }
