$ErrorActionPreference = 'Stop'
Write-Host 'FixLink Technician vetting MAIN schema: ONLY dich_vu_sua_chua at 127.0.0.1:3306, D:\FixLinkData\mariadb-main\data.' -ForegroundColor Cyan
Write-Host 'Adds six nullable columns to technician_profiles. Existing 41 tables must match the verified backup.'
Write-Host 'Stop backend 3000/3001 and close phpMyAdmin/SQL clients; keep MariaDB 3306 running.'
Write-Host 'Technician vetting stays OFF. No .env changes, external API, user updates, Prisma migration, reset or seed.'
$confirmation=Read-Host 'Type APPLY_VETTING_SCHEMA only after approving this MAIN schema step'
if($confirmation -cne 'APPLY_VETTING_SCHEMA'){throw 'Stopped before database connection.'}
$secret=Read-Host 'Existing NEW root password for MAIN 3306 (hidden; NOT test 3308)' -AsSecureString
$ptr=[IntPtr]::Zero; $payload=$null; $proc=$null
try {
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
 $payload=@{confirmation=$confirmation;password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
 $start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=(Get-Command node -ErrorAction Stop).Source
 $start.Arguments='"D:\DATN\backend\node_modules\tsx\dist\cli.mjs" "D:\DATN\backend\src\scripts\technician-vetting-main-schema.mjs"'
 $start.WorkingDirectory='D:\DATN';$start.UseShellExecute=$false;$start.RedirectStandardInput=$true
 $proc=[Diagnostics.Process]::new();$proc.StartInfo=$start
 if(!$proc.Start()){throw 'Cannot launch main schema helper.'}
 $proc.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress));$proc.StandardInput.Close();$payload.Clear();$payload=$null
 $proc.WaitForExit();if($proc.ExitCode -ne 0){throw 'STOPPED. Return to chat; do not rerun, reset or migrate.'}
 Write-Host 'TECHNICIAN VETTING MAIN SCHEMA COMPLETE. Return to chat. Vetting remains OFF.' -ForegroundColor Green
} finally {
 if($payload){$payload.Clear()}
 if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
 $secret.Dispose();if($proc){$proc.Dispose()}
}
