# Handles ORDERS_SERVER_SECRET, the password the site's server uses with the database (supabase/orders.sql).
# It lives in .env.local (never in git) and is only ever put on the clipboard, never printed.
#   .\scripts\orders-secret.ps1 value   -> the value, to paste into Amplify
#   .\scripts\orders-secret.ps1 sql     -> the one SQL line, to paste into the Supabase SQL editor and Run
param([ValidateSet("value", "sql")][string]$Copy = "value")
$ErrorActionPreference = "Stop"
$file = Join-Path (Split-Path $PSScriptRoot -Parent) ".env.local"
$text = if (Test-Path $file) { [IO.File]::ReadAllText($file) } else { "" }
if ($text -match "(?m)^ORDERS_SERVER_SECRET=([0-9a-f]{64})\s*$") {
  $secret = $Matches[1]
} else {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
  $newline = if ($text -and -not $text.EndsWith("`n")) { "`n" } else { "" }
  [IO.File]::AppendAllText($file, "${newline}ORDERS_SERVER_SECRET=$secret`n")
  Write-Host "Made a new secret and saved it in .env.local."
}
if ($Copy -eq "sql") {
  Set-Clipboard -Value "select vault.create_secret('$secret', 'orders_server_secret');"
  Write-Host "SQL line copied. Paste it into the Supabase SQL editor and press Run. Do not save the query."
} else {
  Set-Clipboard -Value $secret
  Write-Host "Value copied. Paste it into Amplify as ORDERS_SERVER_SECRET."
}
