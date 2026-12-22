$ErrorActionPreference = 'Continue'
$repo = 'D:\workspace\dsh-purge-safe'
$log = Join-Path $repo 'unattended-update.log'
$node = 'D:\Node.js\node.exe'
$dsh = 'D:\dsh\resources\runtime\cli\bin\dsh.cmd'
$dshHome = 'C:\Users\Administrator\.dsh'
$profile = 'desktop'
$env:DSH_SURFACE = 'desktop'
$profileDir = Join-Path $dshHome "profiles\$profile"
$pkgDir = Join-Path $profileDir 'node_modules\dsh-purge-safe'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path 'D:\workspace' ".dsh-live-backup-$stamp"

function Write-Log([string]$message) {
  $line = "[$(Get-Date -Format o)] $message"
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
}

function Test-DshHost {
  $hit = Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'dsh-desktop-host' } | Select-Object -First 1
  return $null -ne $hit
}

function Stop-Dsh {
  taskkill /IM 'DeepSeek Harness.exe' 2>$null | Out-Null
  for ($i = 0; $i -lt 40; $i++) {
    if (-not (Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)) { return $true }
    Start-Sleep -Milliseconds 250
  }
  taskkill /IM 'DeepSeek Harness.exe' /F /T 2>$null | Out-Null
  for ($i = 0; $i -lt 40; $i++) {
    if (-not (Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)) { return $true }
    Start-Sleep -Milliseconds 250
  }
  return $false
}

function Start-Dsh([string]$exe) {
  if (-not $exe -or -not (Test-Path -LiteralPath $exe)) { return $false }
  $cmd = '"' + $exe + '"'
  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine = $cmd; CurrentDirectory = (Split-Path -Parent $exe)
  } -ErrorAction SilentlyContinue
  return ($r -and $r.ReturnValue -eq 0)
}

function Run-Node([string]$script, [string[]]$arguments) {
  $all = @($script) + @($arguments)
  $out = & $node @all 2>&1 | Out-String
  $code = $LASTEXITCODE
  Write-Log ("node " + ($all -join ' ') + " exit=$code")
  Write-Log ($out.Trim())
  return @{ code = $code; output = $out }
}

function Restore-Backup([string]$exe) {
  if (Test-DshHost) { Stop-Dsh | Out-Null }
  if (Test-Path -LiteralPath (Join-Path $backupRoot 'plugin')) {
    if (Test-Path -LiteralPath $pkgDir) { Remove-Item -LiteralPath $pkgDir -Recurse -Force }
    Copy-Item -LiteralPath (Join-Path $backupRoot 'plugin') -Destination $pkgDir -Recurse -Force
  }
  foreach ($pair in @(@('desktop-package.json', 'package.json'), @('desktop-pnpm-lock.yaml', 'pnpm-lock.yaml'))) {
    $src = Join-Path $backupRoot $pair[0]
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $profileDir $pair[1]) -Force }
  }
  $oldTgz = Join-Path $backupRoot 'dsh-purge-safe-2.0.7.tgz'
  if (Test-Path -LiteralPath $oldTgz) { Copy-Item -LiteralPath $oldTgz -Destination (Join-Path $dshHome 'plugins\packages\dsh-purge-safe-2.0.7.tgz') -Force }
  # Re-apply the previous 2.0.7 host patch set from the restored package.
  if (Test-Path -LiteralPath (Join-Path $pkgDir 'lib\reapply-cli.js')) {
    $env:DSH_HOME = $dshHome
    $r = & $node (Join-Path $pkgDir 'lib\reapply-cli.js') '--surface' 'desktop' 2>&1 | Out-String
    Write-Log ("rollback reapply exit=$LASTEXITCODE")
    Write-Log ($r.Trim())
  }
  if (-not (Test-DshHost)) {
    Start-Dsh $exe | Out-Null
    for ($i = 0; $i -lt 80; $i++) {
      if (Test-DshHost) { break }
      Start-Sleep -Milliseconds 250
    }
  }
}

Write-Log "unattended 2.0.8 orchestrator started; waiting 15s"
Start-Sleep -Seconds 15
$proc = Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match 'dsh-desktop-host' } | Select-Object -First 1
$exe = if ($proc) { $proc.ExecutablePath } else { 'D:\dsh\DeepSeek Harness.exe' }
Write-Log "target executable=$exe"
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
if (Test-Path -LiteralPath $pkgDir) { Copy-Item -LiteralPath $pkgDir -Destination (Join-Path $backupRoot 'plugin') -Recurse -Force }
if (Test-Path -LiteralPath (Join-Path $profileDir 'package.json')) { Copy-Item -LiteralPath (Join-Path $profileDir 'package.json') -Destination (Join-Path $backupRoot 'desktop-package.json') -Force }
if (Test-Path -LiteralPath (Join-Path $profileDir 'pnpm-lock.yaml')) { Copy-Item -LiteralPath (Join-Path $profileDir 'pnpm-lock.yaml') -Destination (Join-Path $backupRoot 'desktop-pnpm-lock.yaml') -Force }
$oldTgzPath = Join-Path $dshHome 'plugins\packages\dsh-purge-safe-2.0.7.tgz'
if (Test-Path -LiteralPath $oldTgzPath) { Copy-Item -LiteralPath $oldTgzPath -Destination (Join-Path $backupRoot 'dsh-purge-safe-2.0.7.tgz') -Force }
Write-Log "backup=$backupRoot"

$ok = $false
try {
  if (-not (Stop-Dsh)) { throw 'DSH did not stop' }
  $env:DSH_HOME = $dshHome
  $install = Run-Node (Join-Path $repo 'scripts\install-local.mjs') @('--profile', $profile, '--dsh', $dsh, '--dsh-home', $dshHome, '--no-restart')
  if ($install.code -ne 0) { throw 'install-local failed' }
  $check = Run-Node (Join-Path $repo 'scripts\check-installed-plugin.mjs') @('--profile', $profile, '--dsh-home', $dshHome)
  if ($check.code -ne 0) { throw 'installed content check failed' }
  $reapply = Run-Node (Join-Path $pkgDir 'lib\reapply-cli.js') @('--surface', 'desktop')
  if ($reapply.code -ne 0) { throw 'new plugin reapply failed' }
  $native = Run-Node (Join-Path $repo 'scripts\check-dsh-native.mjs') @()
  if ($native.code -ne 0) { throw 'DSH native permission check failed' }
  $status = Run-Node (Join-Path $pkgDir 'bin\dsh-purge-safe.js') @('--status')
  if ($status.code -ne 0) { throw 'new plugin status failed' }
  if (-not (Start-Dsh $exe)) { throw 'failed to start DSH' }
  $hostUp = $false
  for ($i = 0; $i -lt 100; $i++) {
    if (Test-DshHost) { $hostUp = $true; break }
    Start-Sleep -Milliseconds 250
  }
  if (-not $hostUp) { throw 'DSH host did not come back' }
  Start-Sleep -Seconds 12
  $checkAfter = Run-Node (Join-Path $repo 'scripts\check-installed-plugin.mjs') @('--profile', $profile, '--dsh-home', $dshHome)
  if ($checkAfter.code -ne 0) { throw 'post-start installed content check failed' }
  $ok = $true
  Write-Log 'LIVE_UPDATE_OK: 2.0.8 installed, host patches migrated, native permission check passed, DSH restarted'
} catch {
  Write-Log "LIVE_UPDATE_FAILED: $($_.Exception.Message)"
  Restore-Backup $exe
  Write-Log "rollback backup=$backupRoot"
}
if (-not $ok) { Write-Log 'LIVE_UPDATE_ROLLED_BACK' }
