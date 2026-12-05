$ErrorActionPreference = 'Stop'
Write-Host 'FixLink Google schema rehearsal: ONLY the verified NEW clone on MariaDB 3308.' -ForegroundColor Cyan
Write-Host 'Creates two Google tables ONLY on fixlink_google_main_backup_1796400857675_cac45dc16a; tests constraints/rollback/concurrency.'
Write-Host 'No writes to fixlink_payment_test, no main 3306 connection, no Prisma migration or Google API call.'
$secure = Read-Host 'Existing root password for TEST 3308 (hidden)' -AsSecureString
$ptr = [IntPtr]::Zero
$payload = $null
$proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $payload = @{password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr); mode = 'initial'}
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\google-main-schema-rehearsal.mjs"'
  $start.WorkingDirectory = 'D:\DATN'
  $start.UseShellExecute = $false
  $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new()
  $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start Google schema rehearsal.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress))
  $proc.StandardInput.Close()
  $payload.Clear()
  $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.' }
  Write-Host 'GOOGLE SCHEMA REHEARSAL COMPLETE. Return to chat. Test source and main unchanged.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secure.Dispose()
  if ($proc) { $proc.Dispose() }
}
