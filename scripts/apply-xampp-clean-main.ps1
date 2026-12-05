#Requires -RunAsAdministrator
param([switch]$Rollback)
$ErrorActionPreference = 'Stop'
$serviceName = 'FixLinkMariaDBMain'
$nodeExe = (Get-Command node -ErrorAction Stop).Source
$active = Get-Content -LiteralPath 'D:\DATN\.cache\xampp-main-integration\active.json' -Raw | ConvertFrom-Json
$run = $active.run
if ($active.target -ne 'D:/FixLinkData/mariadb-main' -or $run -notmatch '^D:/DATN/\.cache/xampp-main-integration/prepare-\d+_[a-f0-9]+$') { throw 'Preparation scope mismatch.' }
$prepared = Get-Content -LiteralPath "$run/prepare-result.json" -Raw | ConvertFrom-Json
if (!$prepared.success) { throw 'Offline preparation not verified.' }
$paths = @{ mysql='C:\xampp\mysql\bin\my.ini'; phpmyadmin='C:\xampp\phpMyAdmin\config.inc.php'; control='C:\xampp\xampp-control.ini' }
$drafts = @{ mysql='my.ini'; phpmyadmin='config.inc.php'; control='xampp-control.ini' }
$result = [ordered]@{ success=$false; stage='PREFLIGHT'; service=$serviceName; target=$active.target; port=3306; migrationsRun=$false; seedRun=$false; mainOldDataWritten=$false; configApplied=$false; serviceInstalled=$false; serviceStarted=$false; mode=$(if($Rollback){'ROLLBACK'}else{'APPLY'}) }
function Service-Info { Get-CimInstance Win32_Service -Filter "Name='$serviceName'" }
function Assert-Own-Service($service) {
  if (!$service -or $service.PathName -notmatch '(?i)C:\\xampp\\mysql\\bin\\mysqld\.exe' -or $service.PathName -notmatch '(?i)defaults-file=.*C:\\xampp\\mysql\\bin\\my\.ini' -or $service.PathName -notmatch $serviceName) { throw 'Service identity mismatch. STOP.' }
}
function Assert-Main-Stopped {
  $lines = & "$env:SystemRoot\System32\netstat.exe" -ano -p tcp
  if ($lines | Where-Object { $_ -match '^\s*TCP\s+\S+:(3306|3311|3000)\s+\S+\s+LISTENING\s' }) { throw 'Main/Clean/backend port still listening. STOP.' }
  $processes = Get-CimInstance Win32_Process -Filter "Name='mysqld.exe'"
  if ($processes | Where-Object { $_.ExecutablePath -ieq 'C:\xampp\mysql\bin\mysqld.exe' }) { throw 'XAMPP MariaDB process is not stopped. STOP.' }
}
function Close-Old-Panels {
  # These are only the XAMPP controller windows; database processes are never killed.
  foreach ($process in @(Get-Process -Name xampp-control -ErrorAction SilentlyContinue)) {
    if ($process.Path -ine 'C:\xampp\xampp-control.exe') { throw 'Unknown XAMPP controller. STOP.' }
    Stop-Process -Id $process.Id -ErrorAction Stop
    $process.WaitForExit(5000) | Out-Null
  }
}
try {
 if ($Rollback) {
   $result.stage='VERIFY_ROLLBACK_SERVICE'; $service=Service-Info
   if ($service) { Assert-Own-Service $service; if ($service.State -ne 'Stopped') { Stop-Service -Name $serviceName; (Get-Service $serviceName).WaitForStatus('Stopped',[TimeSpan]::FromSeconds(30)) }; & sc.exe delete $serviceName | Out-Null; if ($LASTEXITCODE -ne 0) { throw 'Cannot unregister only the new service.' } }
   Assert-Main-Stopped; Close-Old-Panels
   foreach ($key in $paths.Keys) { $backup="$run/admin-config-backup/$key"; if (!(Test-Path -LiteralPath $backup)) { throw 'Rollback backup missing.' }; Copy-Item -LiteralPath $backup -Destination $paths[$key] -Force }
   $result.success=$true; $result.stage='CONFIG_ROLLBACK_COMPLETE_DATABASES_NOT_STARTED'
 } else {
   if ((Test-Path -LiteralPath "$run/admin-apply-result.json") -or (Test-Path -LiteralPath "$run/admin-apply.lock")) { throw 'Apply already attempted. Do not rerun.' }
   $lock=[IO.File]::Open("$run/admin-apply.lock",[IO.FileMode]::CreateNew);$lock.Dispose()
   Assert-Main-Stopped; if (Service-Info) { throw 'Target service already exists.' }
   & $nodeExe 'D:\DATN\backend\src\scripts\xampp-main-integrity.mjs' --before-start
   if ($LASTEXITCODE -ne 0) { throw 'Protected data integrity failed.' }
   foreach ($key in $drafts.Keys) { $hash=(Get-FileHash -LiteralPath "$run/drafts/$($drafts[$key])" -Algorithm SHA256).Hash.ToLowerInvariant(); if ($hash -ne $prepared.drafts.($drafts[$key])) { throw 'Draft config changed.' } }
   $result.stage='BACKUP_AND_APPLY_CONFIG'; Close-Old-Panels
   New-Item -ItemType Directory -Path "$run/admin-config-backup" -ErrorAction Stop | Out-Null
   foreach ($key in $paths.Keys) {
     Copy-Item -LiteralPath $paths[$key] -Destination "$run/admin-config-backup/$key" -ErrorAction Stop
     if ((Get-FileHash -LiteralPath $paths[$key]).Hash -ne (Get-FileHash -LiteralPath "$run/admin-config-backup/$key").Hash) { throw 'Config backup mismatch.' }
   }
   foreach ($key in $paths.Keys) { Copy-Item -LiteralPath "$run/drafts/$($drafts[$key])" -Destination $paths[$key] -Force }
   $result.configApplied=$true
   $result.stage='INSTALL_MANUAL_SERVICE'
   & 'C:\xampp\mysql\bin\mysqld.exe' --install-manual FixLinkMariaDBMain '--defaults-file=C:\xampp\mysql\bin\my.ini'
   if ($LASTEXITCODE -ne 0) { throw 'Service registration failed.' }
   $service=Service-Info; Assert-Own-Service $service; $result.serviceInstalled=$true
   & sc.exe config FixLinkMariaDBMain start= demand | Out-Null
   if ($LASTEXITCODE -ne 0) { throw 'Cannot set manual start.' }
   $service=Service-Info
   if ($service.StartMode -ne 'Manual' -or $service.State -ne 'Stopped') { throw 'Unexpected service mode/state.' }
   Assert-Main-Stopped
   & $nodeExe 'D:\DATN\backend\src\scripts\xampp-main-integrity.mjs' --before-start
   if ($LASTEXITCODE -ne 0) { throw 'Post-configuration integrity failed.' }
   $result.success=$true; $result.stage='XAMPP_CONFIGURED_SERVICE_MANUAL_AND_STOPPED'
 }
} catch {
 $result.error = $_.Exception.Message
 # Stop here. Backups and new data remain for explicit, reviewed rollback.
} finally {
 $file=if($Rollback){"$run/admin-rollback-$(Get-Date -Format yyyyMMddHHmmssfff).json"}else{"$run/admin-apply-result.json"}
 if (!(Test-Path -LiteralPath $file)) { [IO.File]::WriteAllText($file,($result|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false)) }
 $result|ConvertTo-Json -Depth 6
}
if (!$result.success) { throw 'STOPPED. Return to chat. No reset, migration or retry.' }
Write-Host 'XAMPP CONFIGURATION COMPLETE. Service is MANUAL and STOPPED. Return to chat for Start/Stop verification.' -ForegroundColor Green
