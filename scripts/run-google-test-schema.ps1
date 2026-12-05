$ErrorActionPreference = 'Stop'
Write-Host 'FixLink Google: apply reviewed TWO tables only on fixlink_payment_test / 127.0.0.1:3308.' -ForegroundColor Cyan
Write-Host 'Stop test backend 3001 and SQL clients for that database. Keep MariaDB 3308 running.'
Write-Host 'Creates a fresh backup, verifies restore into a NEW clone, then applies the two CREATE TABLE statements.'
Write-Host 'No main 3306 connection, no .env changes, no Google call, no Prisma migration history changes.'
$secure = Read-Host 'Existing root password for TEST 3308 (hidden)' -AsSecureString
$ptr = [IntPtr]::Zero; $payload = $null; $proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $payload = @{password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\google-test-schema.mjs"'
  $start.WorkingDirectory = 'D:\DATN'; $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start Google schema helper.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress)); $proc.StandardInput.Close()
  $payload.Clear(); $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.' }
  Write-Host 'GOOGLE TEST SCHEMA COMPLETE. Return to chat. Google login remains OFF.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secure.Dispose(); if ($proc) { $proc.Dispose() }
}
