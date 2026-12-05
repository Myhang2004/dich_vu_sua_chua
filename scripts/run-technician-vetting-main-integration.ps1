$ErrorActionPreference = 'Stop'
Write-Host 'FixLink technician vetting API integration: PINNED restored MAIN-DATA clone on TEST 3308 ONLY.' -ForegroundColor Cyan
Write-Host 'Close SQL clients using the vetting clone and fixlink_payment_test. Keep MariaDB 3308 running.'
Write-Host 'No schema changes, source test/main writes, email or external API. Uses synthetic fixture accounts only.'
$secure = Read-Host 'Existing root password for TEST 3308 (hidden)' -AsSecureString
$ptr = [IntPtr]::Zero
$payload = $null
$proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $payload = @{password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\node_modules\tsx\dist\cli.mjs" "D:\DATN\backend\src\scripts\technician-vetting-main.integration.ts"'
  $start.WorkingDirectory = 'D:\DATN'
  $start.UseShellExecute = $false
  $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new()
  $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start technician vetting integration helper.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress))
  $proc.StandardInput.Close()
  $payload.Clear()
  $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.' }
  Write-Host 'TECHNICIAN VETTING MAIN CLONE API INTEGRATION COMPLETE. Return to chat. Main and source test unchanged.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secure.Dispose()
  if ($proc) { $proc.Dispose() }
}
