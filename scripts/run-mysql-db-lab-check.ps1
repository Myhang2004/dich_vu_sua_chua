param([switch]$DiagnoseSystemTables)
$ErrorActionPreference = 'Stop'
if ($DiagnoseSystemTables) {
  Write-Host 'READ ONLY: existing disposable lab 3310 only. No other instance connections, startup, shutdown or repair.' -ForegroundColor Cyan
} else {
  Write-Host 'Checks ONLY disposable lab 3310; reads the existing recovery copy 3309 for the exact Aria error.' -ForegroundColor Cyan
  Write-Host 'No connection to 3306/3307/3308. No repair or migration. Two controlled lab startups/shutdowns.'
}
Write-Host 'The repaired copy has 2 privilege rows versus 5 in the old header. It is NOT approved for main recovery.' -ForegroundColor Yellow
$userName = Read-Host 'Original MAIN database username (Enter = root)'
if ([string]::IsNullOrWhiteSpace($userName)) { $userName = 'root' }
$secret = Read-Host 'Original MAIN database password (hidden; Enter only if the account has NO password)' -AsSecureString
$ptr = [IntPtr]::Zero; $payload = $null; $proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $payload = @{ user = $userName; password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\mysql-db-lab-validate.mjs"'
  if ($DiagnoseSystemTables) { $start.Arguments = '"D:\DATN\backend\src\scripts\mysql-lab-system-diagnose.mjs"' }
  $start.WorkingDirectory = 'D:\DATN'; $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start lab check.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress))
  $proc.StandardInput.Close(); $payload.Clear(); $payload = $null
  $proc.WaitForExit()
  if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat; do not rerun or repair.' }
  Write-Host 'LAB CHECK COMPLETE. Main remains unchanged. Return to chat; no permission to apply repair to main.' -ForegroundColor Green
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secret.Dispose(); if ($proc) { $proc.Dispose() }
}
