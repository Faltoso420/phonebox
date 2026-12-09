#requires -Version 5.1
<#
  Runs this fork's agent beside the installed PhoneBox.

  The installed agent keeps http://127.0.0.1:8765 (and the phone paired to it); this one listens on
  http://127.0.0.1:8799 with dev-config.json, so both can run at the same time and a broken build never touches
  the phone or the real settings.

  Use -Publish to run the self-contained single-file build the releases ship (slower, ~1 min).
#>
param(
    [int]$Port = 8799,
    [switch]$Publish
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$project = Join-Path $root 'agent\PhoneBox.Agent'
$config = Join-Path $root 'dev-config.json'

if (-not (Test-Path $config)) {
    throw "Missing $config. Copy %APPDATA%\PhoneBox\config.json here and set updates.auto=false."
}

if ($Publish) {
    $out = Join-Path $root 'out'
    dotnet publish $project -c Release -f net10.0-windows10.0.19041.0 -r win-x64 `
        --self-contained true -p:PublishSingleFile=true -o $out --nologo
    $exe = Join-Path $out 'PhoneBoxAgent.exe'
} else {
    dotnet build $project -c Debug -f net10.0-windows10.0.19041.0 --nologo -v q
    $exe = Join-Path $project 'bin\Debug\net10.0-windows10.0.19041.0\PhoneBoxAgent.exe'
}

Write-Host "PhoneBox dev agent: http://127.0.0.1:$Port/  (config $config)"
& $exe --port $Port --config $config
