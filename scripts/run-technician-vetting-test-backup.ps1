$ErrorActionPreference = 'Stop'
Write-Host 'FixLink technician vetting preparation: backup TEST 3308 and restore into a NEW clone only.' -ForegroundColor Cyan
Write-Host 'Stop only backend test 3001 and SQL clients using fixlink_payment_test. Keep MariaDB 3308 running.'
Write-Host 'No main 3306 connection, no migration, no external API call, no .env changes.'
$secure = Read-Host 'Existing root password for TEST 3308 (hidden)' -AsSecureString
$ptr = [IntPtr]::Zero
$payload = $null
$proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $payload = @{password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\technician-vetting-test-backup.mjs"'
  $start.WorkingDirectory = 'D:\DATN'
  $start.UseShellExecute = $false
  $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new()
  $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start technician vetting test backup helper.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress))
  $proc.StandardInput.Close()
  $payload.Clear()
  $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.' }
  Write-Host 'TECHNICIAN VETTING TEST BACKUP AND RESTORE VERIFIED. Return to chat. No migration performed.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secure.Dispose()
  if ($proc) { $proc.Dispose() }
}
