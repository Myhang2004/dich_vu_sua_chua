$ErrorActionPreference = 'Stop'
Write-Host 'FixLink technician vetting MAIN preparation: BACKUP ONLY. Main 3306 read-only; restore to NEW clone on 3308.' -ForegroundColor Cyan
Write-Host 'Stop backend 3000 and test backend 3001, close FixLink SQL clients. Keep MariaDB 3306/3308 running.'
Write-Host 'No migration, no vetting enablement, no .env read/change. Backup remains in ignored D:\DATN\.cache.'
$confirm = Read-Host 'Type BACKUP to confirm backends are stopped and authorize backup + new restore clone'
if ($confirm -cne 'BACKUP') { throw 'STOPPED. No database connection was made.' }
$mainUser = Read-Host 'MAIN 3306 database username (Enter = root)'
if ([string]::IsNullOrWhiteSpace($mainUser)) { $mainUser = 'root' }
$mainSecret = Read-Host 'Existing MAIN 3306 password (hidden; Enter only if this account has NO password)' -AsSecureString
$testSecret = Read-Host 'Existing TEST 3308 root password (hidden; NOT main password)' -AsSecureString
$mainPtr = [IntPtr]::Zero; $testPtr = [IntPtr]::Zero; $payload = $null; $proc = $null
try {
  $source = & node 'D:\DATN\backend\src\scripts\technician-vetting-main-source-backup.mjs'
  if ($LASTEXITCODE -ne 0) { throw 'SOURCE BACKUP FAILED. No database action attempted.' }
  Write-Host $source
  $mainPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($mainSecret)
  $testPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($testSecret)
  $payload = @{ confirmation = 'BACKUP'; mainUser = $mainUser; mainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($mainPtr); testPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($testPtr) }
  $start = [Diagnostics.ProcessStartInfo]::new(); $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\technician-vetting-main-backup.mjs"'; $start.WorkingDirectory = 'D:\DATN'
  $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start backup verification.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress)); $proc.StandardInput.Close(); $payload.Clear(); $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.' }
  Write-Host 'TECHNICIAN VETTING MAIN BACKUP AND RESTORE VERIFIED. Return to chat. No migration performed.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($mainPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($mainPtr) }
  if ($testPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($testPtr) }
  $mainSecret.Dispose(); $testSecret.Dispose(); if ($proc) { $proc.Dispose() }
}
