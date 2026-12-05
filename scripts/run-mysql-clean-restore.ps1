param([switch]$ResumeReviewedFreshAccounts)
$ErrorActionPreference = 'Stop'
Write-Host 'FixLink CLEAN restore: ONLY new MariaDB 10.4.32 at port 3311.' -ForegroundColor Cyan
Write-Host 'No SQL connection to 3306/3307/3308/3309/3310. No migration, repair, reset or application seed.'
Write-Host 'Creates fresh local database accounts; imports ONLY the verified 39-table business SQL.'
Write-Host 'Keep both NEW passwords safely in your password manager. They are not saved by this helper.'
Write-Host 'On success, 3311 is shut down cleanly. Main cutover is NOT performed.'
$rootSecret = Read-Host 'NEW root password for CLEAN 3311 (at least 12 characters)' -AsSecureString
$rootConfirm = Read-Host 'Confirm NEW root password' -AsSecureString
$runtimeSecret = Read-Host 'NEW DIFFERENT password for fixlink_runtime (at least 12 characters)' -AsSecureString
$runtimeConfirm = Read-Host 'Confirm NEW fixlink_runtime password' -AsSecureString
$pointers = [Collections.Generic.List[IntPtr]]::new()
$payload = $null; $proc = $null; $rootText = $null; $runtimeText = $null; $confirmText = $null
try {
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($rootSecret); $pointers.Add($p)
  $rootText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($rootConfirm); $pointers.Add($p)
  $confirmText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  if ($rootText.Length -lt 12 -or $rootText -cne $confirmText) { throw 'Root confirmation mismatch or fewer than 12 characters. Database was not started.' }
  $confirmText = $null
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($runtimeSecret); $pointers.Add($p)
  $runtimeText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($runtimeConfirm); $pointers.Add($p)
  $confirmText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
  if ($runtimeText.Length -lt 12 -or $runtimeText -cne $confirmText -or $runtimeText -ceq $rootText) { throw 'Runtime confirmation mismatch, password too short or identical to root. Database was not started.' }
  $confirmText = $null
  $payload = @{ rootPassword = $rootText; runtimePassword = $runtimeText }
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\mysql-clean-restore.mjs"'
  if ($ResumeReviewedFreshAccounts) { $start.Arguments += ' --resume-reviewed-fresh-accounts' }
  $start.WorkingDirectory = 'D:\DATN'
  $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot launch clean restore helper.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress)); $proc.StandardInput.Close()
  $payload.Clear(); $payload = $null; $rootText = $null; $runtimeText = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, repair, reset or migrate.' }
  Write-Host 'CLEAN RESTORE AND TWO RESTARTS VERIFIED. Main remains unchanged. Return to chat before cutover.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  $rootText = $null; $runtimeText = $null; $confirmText = $null
  foreach ($p in $pointers) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
  $rootSecret.Dispose(); $rootConfirm.Dispose(); $runtimeSecret.Dispose(); $runtimeConfirm.Dispose()
  if ($proc) { $proc.Dispose() }
}
