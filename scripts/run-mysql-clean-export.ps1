$ErrorActionPreference = 'Stop'
Write-Host 'FixLink logical backup: READ ONLY source dich_vu_sua_chua on recovery 3309 ONLY.' -ForegroundColor Cyan
Write-Host 'No connection to 3306/3307/3308/3310. No repair, migration, reset or seed.'
Write-Host 'Creates a NEW SQL backup under ignored D:\DATN\.cache\mysql-clean-recovery. No system tables exported.'
$userName = Read-Host 'Original MAIN database username (Enter = root)'
if ([string]::IsNullOrWhiteSpace($userName)) { $userName = 'root' }
$secret = Read-Host 'Original MAIN database password (hidden; Enter only if this account has NO password)' -AsSecureString
$ptr = [IntPtr]::Zero; $payload = $null; $proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $payload = @{ user = $userName; password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  $start = [Diagnostics.ProcessStartInfo]::new(); $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\mysql-clean-logical-backup.mjs"'; $start.WorkingDirectory = 'D:\DATN'
  $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start logical backup helper.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress)); $proc.StandardInput.Close(); $payload.Clear(); $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat; do not rerun or restore.' }
  Write-Host 'LOGICAL EXPORT VERIFIED. Restore is pending. Return to chat; main unchanged.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secret.Dispose(); if ($proc) { $proc.Dispose() }
}
