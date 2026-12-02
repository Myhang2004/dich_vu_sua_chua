param([ValidateSet('migrate','integration','backend')][string]$Mode='integration')
$ErrorActionPreference='Stop'
if($Mode -ne 'migrate'){
  $probe=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,3001)
  try{$probe.Start()}catch{throw 'Port 3001 is occupied. Close only your existing test backend first.'}finally{$probe.Stop()}
}
Write-Host "FixLink OTP test: $Mode | ONLY fixlink_payment_test on 127.0.0.1:3308" -ForegroundColor Cyan
if($Mode -eq 'migrate'){Write-Host 'Close test backend/SQL clients first. Makes a fresh test backup, then adds one table. No main DB connection.'}
$secure=Read-Host 'Existing root password for TEST 3308 (hidden)' -AsSecureString
$ptr=[IntPtr]::Zero;$payload=$null;$process=$null
try{
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $payload=@{mode=$Mode;password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
  $start=[System.Diagnostics.ProcessStartInfo]::new();$start.FileName=(Get-Command node).Source
  $start.Arguments='"D:\DATN\backend\node_modules\tsx\dist\cli.mjs" "D:\DATN\backend\src\scripts\otp-test-runner.ts"'
  $start.WorkingDirectory='D:\DATN';$start.UseShellExecute=$false;$start.RedirectStandardInput=$true
  $process=[System.Diagnostics.Process]::new();$process.StartInfo=$start
  if(!$process.Start()){throw 'Cannot start OTP test runner'}
  $process.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress));$process.StandardInput.Close();$payload.Clear();$payload=$null
  $process.WaitForExit()
  if($process.ExitCode -ne 0){throw 'STOPPED. Return to chat. Do not rerun, reset or migrate.'}
  Write-Host 'OTP TEST STEP COMPLETE. Return to chat.' -ForegroundColor Green
}finally{
  if($payload){$payload.Clear()};$secure.Dispose()
  if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
  if($process -and $Mode -eq 'backend'){try{if(!$process.HasExited){& "$env:SystemRoot\System32\taskkill.exe" /PID $process.Id /T /F 2>$null | Out-Null}}catch{}}
}
