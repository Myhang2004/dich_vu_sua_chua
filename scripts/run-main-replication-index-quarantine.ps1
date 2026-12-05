param([switch]$Authorized)
$ErrorActionPreference = 'Stop'
Write-Host 'XAMPP 3306: quarantine ONLY the rehearsed, corrupt multi-master.info. No table repair or migration.' -ForegroundColor Cyan
Write-Host 'Keep MySQL 3306 and backends stopped. This helper does NOT start MySQL.'
if (!$Authorized) {
  $approval = Read-Host 'Type QUARANTINE to authorize renaming this ONE main metadata file, preserving backup'
  if ($approval -cne 'QUARANTINE') { throw 'STOPPED. No main file was changed.' }
}
$dataRoot = [IO.Path]::GetFullPath('C:\xampp\mysql\data')
$indexPath = [IO.Path]::GetFullPath((Join-Path $dataRoot 'multi-master.info'))
$backupRoot = 'D:\DATN\.cache\mysql-main-cold-backup\1796365453193_ce2befa5d0'
$verifiedCopy = 'D:\DATN\.cache\mysql-recovery-clone\1796365849271_60d5cab005'
$verifyAudit = Get-ChildItem -LiteralPath $verifiedCopy -Directory -Filter 'verification-*' | Sort-Object Name -Descending | Select-Object -First 1 | ForEach-Object { Join-Path $_.FullName 'result.json' }
$stamp = (Get-Date -Format 'yyyyMMddHHmmss') + '_' + [Guid]::NewGuid().ToString('N').Substring(0,10)
$run = Join-Path 'D:\DATN\.cache\mysql-main-index-quarantine' $stamp
$disabledName = 'multi-master.info.disabled-' + $stamp
$disabledPath = [IO.Path]::GetFullPath((Join-Path $dataRoot $disabledName))
$report = [ordered]@{ success=$false; stage='PREFLIGHT'; mainPort=3306; indexRenamed=$false; databaseSqlExecuted=$false; repairExecuted=$false; migrationRun=$false; serviceStarted=$false; quarantineDirectory=$run }
function Assert-MainStopped {
  $socket = [Net.Sockets.TcpClient]::new()
  try {
    $pending = $socket.ConnectAsync('127.0.0.1',3306)
    try { $finished=$pending.Wait(1500) } catch { $finished=$true }
    if (!$finished -or $socket.Connected) { throw 'MAIN_PORT_NOT_CONFIRMED_CLOSED' }
    if (!$pending.IsFaulted -or $pending.Exception.GetBaseException().SocketErrorCode -ne [Net.Sockets.SocketError]::ConnectionRefused) { throw 'MAIN_PORT_CHECK_INCONCLUSIVE' }
  } finally { $socket.Dispose() }
  $running = @(Get-Process mysqld -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('C:\xampp\mysql\',[StringComparison]::OrdinalIgnoreCase) })
  if ($running.Count -gt 0) { throw 'XAMPP_MYSQL_PROCESS_STILL_RUNNING' }
}
function Get-DataHashes {
  $out = @{}
  Get-ChildItem -LiteralPath $dataRoot -File -Recurse | ForEach-Object {
    $relative = $_.FullName.Substring($dataRoot.Length + 1)
    if ($relative -ne 'multi-master.info' -and $relative -ne $disabledName) { $out[$relative] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
  }
  return $out
}
try {
  Assert-MainStopped
  if ([IO.Path]::GetDirectoryName($indexPath) -ne $dataRoot -or [IO.Path]::GetDirectoryName($disabledPath) -ne $dataRoot -or (Test-Path -LiteralPath $disabledPath)) { throw 'MAIN_PATH_GUARD_FAILED' }
  $audit = Get-Content -LiteralPath $verifyAudit -Raw | ConvertFrom-Json
  if (!$audit.success -or $audit.port -ne 3309 -or $audit.database -ne 'dich_vu_sua_chua' -or $audit.businessTablesReadable -ne 39 -or !$audit.systemPrivilegeTablesReadable -or !$audit.readOnly) { throw 'RECOVERY_COPY_NOT_VERIFIED' }
  if ($audit.replicationChannels -ne 0 -or !$audit.originalIndexContainsOnlyLogs -or !$audit.originalReplicationConfigAbsent -or $audit.coldBackupFilesVerified -ne 294) { throw 'REPLICATION_AND_BACKUP_PRECONDITION_NOT_VERIFIED' }
  if ((Get-Date).ToUniversalTime() - (Get-Item -LiteralPath $verifyAudit).LastWriteTimeUtc -gt [TimeSpan]::FromHours(1)) { throw 'PREFLIGHT_PROOF_EXPIRED' }
  $expected = 'AF6A5B965565B93AC2C5AC6D35A1F703C71125B05779E6AA7D4AAB5B2A7155FD'
  foreach ($file in @($indexPath,(Join-Path $backupRoot 'data\multi-master.info'),(Join-Path $verifiedCopy 'quarantine\multi-master.info'))) {
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) { throw 'REHEARSED_INDEX_HASH_CHANGED' }
  }
  $before = Get-DataHashes
  New-Item -ItemType Directory -Path $run -ErrorAction Stop | Out-Null
  $copyPath = Join-Path $run 'multi-master.info.original'
  Copy-Item -LiteralPath $indexPath -Destination $copyPath -ErrorAction Stop
  if ((Get-FileHash -LiteralPath $copyPath -Algorithm SHA256).Hash -ne $expected) { throw 'QUARANTINE_BACKUP_HASH_MISMATCH' }
  $before | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $run 'before-hashes.json') -Encoding UTF8
  Assert-MainStopped
  $report.stage='RENAME_SINGLE_METADATA_FILE'
  Rename-Item -LiteralPath $indexPath -NewName $disabledName -ErrorAction Stop
  $report.indexRenamed=$true; $report.disabledFile=$disabledPath
  if ((Get-FileHash -LiteralPath $disabledPath -Algorithm SHA256).Hash -ne $expected -or (Test-Path -LiteralPath $indexPath)) { throw 'RENAMED_INDEX_VERIFICATION_FAILED' }
  $after = Get-DataHashes
  if ($before.Count -ne $after.Count) { throw 'OTHER_DATA_FILE_SET_CHANGED' }
  foreach ($key in $before.Keys) { if ($after[$key] -ne $before[$key]) { throw 'OTHER_DATA_FILE_CHANGED' } }
  Assert-MainStopped
  $report.otherDataFilesUnchanged=$true; $report.filesVerified=$before.Count; $report.originalIndexPreserved=$true
  $report.success=$true; $report.stage='COMPLETE'
} catch {
  $report.code = if ($_.Exception.Message -cmatch '^[A-Z][A-Z0-9_]+$') { $_.Exception.Message } else { 'MAIN_INDEX_QUARANTINE_STOP' }
} finally {
  if (!(Test-Path -LiteralPath $run)) { New-Item -ItemType Directory -Path $run | Out-Null }
  $report | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $run 'result.json') -Encoding UTF8
  $report | ConvertTo-Json -Depth 4 | Write-Host
}
if (!$report.success) { throw 'STOPPED. Do not start MySQL, rename more files or rerun. Return to chat.' }
Write-Host 'MAIN REPLICATION INDEX QUARANTINED. MySQL remains OFF. Return to chat.' -ForegroundColor Green
