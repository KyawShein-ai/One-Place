# Local helper: physical phone + emulator + Chrome → one backend on LAN.
# Usage (from repo root, PowerShell):
#   .\mobile\tool\run-dual-local.ps1
#
# No adb reverse. Physical phone talks to the PC Wi-Fi IPv4 on port 5000.
# Pass -NoRun to only print hosts / open the firewall.

param(
  [switch]$NoRun
)

$ErrorActionPreference = 'Stop'
$port = 5000
$mobileDir = Split-Path -Parent $PSScriptRoot

function Get-LanIPv4 {
  $wifi = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.InterfaceAlias -match 'Wi-Fi' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1
  if ($wifi) { return $wifi.IPAddress }

  $fallback = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object {
      $_.IPAddress -notlike '127.*' -and
      $_.IPAddress -notlike '169.254.*' -and
      $_.PrefixOrigin -eq 'Dhcp'
    } |
    Select-Object -First 1
  if ($fallback) { return $fallback.IPAddress }
  throw 'No LAN IPv4 found. Connect this PC to Wi-Fi (same network as the phone).'
}

$lanHost = Get-LanIPv4
$lanUrl = "http://${lanHost}:${port}/api/v1"

Write-Host "PC LAN IPv4: $lanHost"

Write-Host "Checking Flutter devices..."
flutter devices

Write-Host "Health (localhost):"
try {
  (Invoke-WebRequest -Uri "http://127.0.0.1:${port}/api/v1/health" -UseBasicParsing -TimeoutSec 5).Content
} catch {
  Write-Host "Backend not reachable at http://127.0.0.1:${port} — start backend with npm run dev first."
  exit 1
}

Write-Host "Health (LAN $lanHost):"
try {
  (Invoke-WebRequest -Uri "http://${lanHost}:${port}/api/v1/health" -UseBasicParsing -TimeoutSec 5).Content
} catch {
  Write-Host "Backend not reachable on LAN. Confirm it listens on 0.0.0.0:$port."
  exit 1
}

Write-Host "Ensuring Windows Firewall allows inbound TCP $port..."
$ruleName = 'One Place API 5000'
$existing = netsh advfirewall firewall show rule name="$ruleName" 2>$null
if ($LASTEXITCODE -ne 0) {
  netsh advfirewall firewall add rule name="$ruleName" dir=in action=allow protocol=TCP localport=$port | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Could not add firewall rule (run PowerShell as Administrator once):"
    Write-Host "  netsh advfirewall firewall add rule name=`"$ruleName`" dir=in action=allow protocol=TCP localport=$port"
  } else {
    Write-Host "Added firewall rule '$ruleName'."
  }
} else {
  Write-Host "Firewall rule '$ruleName' already exists."
}

Write-Host ''
Write-Host "Hosts (no adb reverse):"
Write-Host "  Chrome / web     → http://127.0.0.1:${port}/api/v1"
Write-Host "  Android emulator → http://10.0.2.2:${port}/api/v1"
Write-Host "  Physical phone   → $lanUrl"
Write-Host "Phone and PC must be on the same Wi-Fi. Disable AP/client isolation if login still fails."
Write-Host ''

if ($NoRun) { exit 0 }

$define = "--dart-define=ONE_PLACE_DEV_LAN_HOST=$lanHost"
$physical = (adb devices | Select-String 'device$' | Where-Object { $_ -notmatch 'emulator-' } | ForEach-Object { ($_ -split '\s+')[0] } | Select-Object -First 1)
$emulator = (adb devices | Select-String 'emulator-\d+\s+device' | ForEach-Object { ($_ -split '\s+')[0] } | Select-Object -First 1)

if ($physical) {
  Write-Host "Clearing any leftover adb reverse on $physical"
  adb -s $physical reverse --remove-all 2>$null
}

if ($emulator) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$mobileDir`"; flutter run -d $emulator $define"
}
if ($physical) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$mobileDir`"; flutter run -d $physical $define"
}

$chrome = (flutter devices | Select-String 'chrome' | ForEach-Object { if ($_ -match 'chrome') { 'chrome' } } | Select-Object -First 1)
if ($chrome) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$mobileDir`"; flutter run -d chrome $define"
}

Write-Host 'Launched a Flutter run window per connected device. Keep the backend running.'
