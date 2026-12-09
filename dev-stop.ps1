#requires -Version 5.1
# Stops only the dev agent (the one started with dev-config.json); the installed agent keeps running.
$dev = Get-CimInstance Win32_Process -Filter "Name='PhoneBoxAgent.exe'" |
    Where-Object { $_.CommandLine -like '*dev-config.json*' }

if (-not $dev) {
    Write-Host 'No dev agent is running.'
    return
}

foreach ($p in $dev) {
    Write-Host "Stopping dev agent PID $($p.ProcessId)"
    Stop-Process -Id $p.ProcessId -Force
}
