$ErrorActionPreference='Stop'
Write-Host 'Read-only verification: MAIN 127.0.0.1:3306, D:\FixLinkData\mariadb-main\data ONLY.' -ForegroundColor Cyan
Write-Host 'Use the NEW root/runtime passwords created for the clean instance. No email or external API calls.'
$rootSecret=Read-Host 'Existing NEW root password (hidden)' -AsSecureString
$runtimeSecret=Read-Host 'Existing fixlink_runtime password (hidden)' -AsSecureString
$p1=[IntPtr]::Zero;$p2=[IntPtr]::Zero;$payload=$null;$proc=$null
try{
 $p1=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($rootSecret);$p2=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($runtimeSecret)
 $payload=@{rootPassword=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p1);runtimePassword=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p2)}
 $start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=(Get-Command node).Source
 $start.Arguments='"D:\DATN\backend\src\scripts\xampp-main-verify.mjs"';$start.WorkingDirectory='D:\DATN';$start.UseShellExecute=$false;$start.RedirectStandardInput=$true
 $proc=[Diagnostics.Process]::new();$proc.StartInfo=$start;if(!$proc.Start()){throw 'Cannot start verification'}
 $proc.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress));$proc.StandardInput.Close();$payload.Clear();$payload=$null;$proc.WaitForExit()
 if($proc.ExitCode -ne 0){throw 'STOPPED. No password was stored. Return to chat.'}
 Add-Type -AssemblyName System.Security
 $plain=[Text.Encoding]::UTF8.GetBytes([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p2))
 try{$encrypted=[Security.Cryptography.ProtectedData]::Protect($plain,[Text.Encoding]::UTF8.GetBytes('FixLink recovered main runtime'),[Security.Cryptography.DataProtectionScope]::CurrentUser)
  $file='D:\DATN\.cache\xampp-main-integration\runtime-password.dpapi'
  if(Test-Path -LiteralPath $file){throw 'Encrypted runtime credential already exists; not overwritten.'}
  [IO.File]::WriteAllBytes($file,$encrypted)
 }finally{[Array]::Clear($plain,0,$plain.Length);if($encrypted){[Array]::Clear($encrypted,0,$encrypted.Length)}}
 Write-Host 'RECOVERED MAIN SQL VERIFIED. Runtime password encrypted for this Windows user; root password NOT saved. Return to chat.' -ForegroundColor Green
}finally{if($payload){$payload.Clear()};if($p1 -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p1)};if($p2 -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p2)};$rootSecret.Dispose();$runtimeSecret.Dispose();if($proc){$proc.Dispose()}}
