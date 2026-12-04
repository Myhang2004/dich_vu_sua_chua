param([ValidateSet('integration','diagnose','backend')][string]$Mode='integration')
$ErrorActionPreference = 'Stop'
Write-Host 'FixLink Google integration: ONLY fixlink_payment_test on 127.0.0.1:3308.' -ForegroundColor Cyan
Write-Host 'Stop backend test 3001 and SQL clients for this database. No schema changes or main .env reads.'
if ($Mode -eq 'backend') { Write-Host 'Real Google customer login on TEST only. No main .env, schema changes, email or startup workers.' }
else { Write-Host 'Google provider is STUB_ONLY in this test; no real Google login or email is sent.' }
if ($Mode -eq 'diagnose') { Write-Host 'DIAGNOSE ONLY: read-only preflight, no test accounts, credential changes or cleanup writes.' }
$secure = Read-Host 'Existing root password for TEST 3308 (hidden)' -AsSecureString
$ptr = [IntPtr]::Zero; $payload = $null; $proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $payload = @{password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr); mode = $Mode}
  $start = [Diagnostics.ProcessStartInfo]::new(); $start.FileName = (Get-Command node -ErrorAction Stop).Source
  if ($Mode -eq 'backend') { $start.Arguments = '"D:\DATN\backend\node_modules\tsx\dist\cli.mjs" "D:\DATN\backend\src\scripts\google-test-backend.ts"' }
  else { $start.Arguments = '"D:\DATN\backend\node_modules\tsx\dist\cli.mjs" "D:\DATN\backend\src\scripts\google-auth.integration.ts"' }
  $start.WorkingDirectory = 'D:\DATN'; $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start Google integration test.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress)); $proc.StandardInput.Close(); $payload.Clear(); $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.' }
  if ($Mode -eq 'diagnose') {
    Write-Host 'GOOGLE READ-ONLY DIAGNOSIS COMPLETE. Return to chat. No integration test was run.' -ForegroundColor Green
  } elseif ($Mode -eq 'backend') {
    Write-Host 'Google test backend stopped. Main backend unchanged.' -ForegroundColor Green
  } else {
    Write-Host 'GOOGLE DATABASE INTEGRATION COMPLETE. Return to chat. Real Google login not yet tested.' -ForegroundColor Green
  }
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secure.Dispose(); if ($proc) { $proc.Dispose() }
}
