param(
 [switch]$CheckOnly,
 [switch]$GoogleLogin,
 [switch]$TechnicianVetting,
 [string]$GoogleClientId='226108373511-4jv8r6l837jnnfoo8bv4v5703r21dt4n.apps.googleusercontent.com',
 [ValidateSet('http://localhost:5173','http://127.0.0.1:5173')][string]$GoogleFrontendOrigin='http://localhost:5173'
)
$ErrorActionPreference='Stop'
Write-Host 'FixLink recovered MAIN: backend 3000, database dich_vu_sua_chua on 3306, data on D:\FixLinkData.' -ForegroundColor Cyan
Write-Host 'Uses fixlink_runtime. Main .env unchanged. PayPal Sandbox + AI + OTP remain on the existing startup path.'
if($GoogleLogin){
 if($GoogleClientId -notmatch '^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$'){throw 'Invalid public Google Client ID.'}
 Write-Host ('Google customer login: explicit MAIN opt-in | frontend '+$GoogleFrontendOrigin+' | schema will be verified before startup.')
}else{Write-Host 'Google Login remains OFF. Use -GoogleLogin only after the approved main schema step.'}
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,3000)
try{$listener.Start()}catch{throw 'Backend 3000 is already running. Stop only your known backend first.'}finally{$listener.Stop()}
$service=Get-Service -Name FixLinkMariaDBMain -ErrorAction Stop
if($service.Status -ne 'Running'){throw 'Start MySQL in the configured XAMPP first.'}
if(!(Test-Path -LiteralPath 'D:\DATN\.cache\xampp-main-integration\runtime-password.dpapi')){throw 'Run the read-only SQL verification and secure credential setup first.'}
if((Read-Host 'Gemini project remains Free Tier with NO billing? Type FREE') -cne 'FREE'){throw 'Stopped before backend startup.'}
$dbBytes=$null;$keyBytes=$null;$encrypted=$null;$payload=$null;$proc=$null
try{
 Add-Type -AssemblyName System.Security
 $encrypted=[IO.File]::ReadAllBytes('D:\DATN\.cache\xampp-main-integration\runtime-password.dpapi')
 $dbBytes=[Security.Cryptography.ProtectedData]::Unprotect($encrypted,[Text.Encoding]::UTF8.GetBytes('FixLink recovered main runtime'),[Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Array]::Clear($encrypted,0,$encrypted.Length)
 $encrypted=[IO.File]::ReadAllBytes('D:\DATN\.cache\gemini-step1\api-key.dpapi')
 $keyBytes=[Security.Cryptography.ProtectedData]::Unprotect($encrypted,[Text.Encoding]::UTF8.GetBytes('FixLink Gemini step1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $payload=@{apiKey=[Text.Encoding]::UTF8.GetString($keyBytes);freeTierConfirmed=$true}|ConvertTo-Json -Compress
 $start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=(Get-Command node).Source
 $start.Arguments='"D:\DATN\backend\node_modules\tsx\dist\cli.mjs" "D:\DATN\backend\src\scripts\fixlink-main-backend.ts"'
 if($CheckOnly){$start.Arguments+=' --check-only'}
 $start.WorkingDirectory='D:\DATN\backend';$start.UseShellExecute=$false;$start.RedirectStandardInput=$true
 $start.EnvironmentVariables['DATABASE_URL']='mysql://fixlink_runtime:'+ [Uri]::EscapeDataString([Text.Encoding]::UTF8.GetString($dbBytes))+'@127.0.0.1:3306/dich_vu_sua_chua'
 $start.EnvironmentVariables['PASSWORD_RESET_OTP_MAIN_ENABLED']='true'
 $start.EnvironmentVariables['PASSWORD_RESET_OTP_TEST_ENABLED']='false'
 $start.EnvironmentVariables['GOOGLE_AUTH_TEST_ENABLED']='false'
 $start.EnvironmentVariables['GOOGLE_AUTH_MAIN_ENABLED']='false'
 $start.EnvironmentVariables['TECHNICIAN_VETTING_MAIN_ENABLED']=if($TechnicianVetting){'true'}else{'false'}
 if($GoogleLogin){
  $start.EnvironmentVariables['GOOGLE_AUTH_MAIN_ENABLED']='true'
  $start.EnvironmentVariables['GOOGLE_AUTH_CLIENT_ID']=$GoogleClientId
  $start.EnvironmentVariables['WEB_APP_URL']=$GoogleFrontendOrigin
 }
 $proc=[Diagnostics.Process]::new();$proc.StartInfo=$start;if(!$proc.Start()){throw 'Cannot launch recovered-main backend'}
 $proc.StandardInput.WriteLine($payload);$proc.StandardInput.Close();$payload=$null
 $start.EnvironmentVariables.Remove('DATABASE_URL')
 $proc.WaitForExit();if($proc.ExitCode -ne 0){throw 'STOPPED. Return to chat; no reset or migration.'}
}finally{
 $payload=$null
 foreach($bytes in @($dbBytes,$keyBytes,$encrypted)){if($bytes){[Array]::Clear($bytes,0,$bytes.Length)}}
 if($proc){$proc.Dispose()}
}
