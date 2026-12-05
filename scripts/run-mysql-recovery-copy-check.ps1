param([switch]$DiagnosePrivileges)
$ErrorActionPreference = 'Stop'
Write-Host 'READ ONLY: recovery COPY at 127.0.0.1:3309. No connection to main 3306 or test 3308.' -ForegroundColor Cyan
Write-Host 'Use the same database account/password as the original XAMPP 3306. NOT the test 3308 password.'
$userName = Read-Host 'Original MAIN database username (Enter = root)'
if ([string]::IsNullOrWhiteSpace($userName)) { $userName = 'root' }
$secret = Read-Host 'Original MAIN database password (hidden; Enter only if that account has NO password)' -AsSecureString
$ptr = [IntPtr]::Zero; $payload = $null; $proc = $null
try {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $payload = @{ user = $userName; password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  $start = [Diagnostics.ProcessStartInfo]::new(); $start.FileName = (Get-Command node -ErrorAction Stop).Source
  $start.Arguments = '"D:\DATN\backend\src\scripts\mysql-recovery-clone-verify.mjs"'; $start.WorkingDirectory = 'D:\DATN'
  if ($DiagnosePrivileges) { $start.Arguments = '"D:\DATN\backend\src\scripts\mysql-recovery-privilege-diagnose.mjs"' }
  $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $proc = [Diagnostics.Process]::new(); $proc.StartInfo = $start
  if (!$proc.Start()) { throw 'Cannot start read-only copy check.' }
  $proc.StandardInput.WriteLine(($payload | ConvertTo-Json -Compress)); $proc.StandardInput.Close(); $payload.Clear(); $payload = $null
  $proc.WaitForExit(); if ($proc.ExitCode -ne 0) { throw 'STOPPED. Return to chat. Do not repair or reset.' }
  if ($DiagnosePrivileges) { Write-Host 'PRIVILEGE DIAGNOSIS COMPLETE. No main file changed; return to chat.' -ForegroundColor Green }
  else { Write-Host 'RECOVERY COPY READ CHECK COMPLETE. Main XAMPP remains stopped and unchanged.' -ForegroundColor Green }
} finally {
  if ($payload) { $payload.Clear() }
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $secret.Dispose(); if ($proc) { $proc.Dispose() }
}
