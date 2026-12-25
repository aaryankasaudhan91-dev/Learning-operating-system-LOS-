param([Parameter(Mandatory=$true)][string]$FilePath,[switch]$VerifyOnly,[switch]$Preflight,[switch]$Native)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
$thumb = $env:LOS_SIGNING_THUMBPRINT
if ($thumb -notmatch '^[A-Fa-f0-9]{40}$') { throw 'Set LOS_SIGNING_THUMBPRINT to the approved code-signing certificate thumbprint.' }
if (-not $VerifyOnly) {
$certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumb" -ErrorAction Stop
if (-not $certificate.HasPrivateKey -or $certificate.NotAfter -le (Get-Date) -or $certificate.NotBefore -gt (Get-Date)) { throw 'The signing certificate is unavailable or outside its validity period.' }
if (-not ($certificate.EnhancedKeyUsageList.ObjectId -contains '1.3.6.1.5.5.7.3.3')) { throw 'A code-signing certificate is required.' }
}
if ($Preflight) {
    if (-not [IO.Path]::IsPathRooted($env:LOS_SIGNTOOL_PATH) -or -not (Test-Path -LiteralPath $env:LOS_SIGNTOOL_PATH -PathType Leaf)) { throw 'Set LOS_SIGNTOOL_PATH to the trusted Windows SDK signtool.exe.' }
    exit 0
}
$target = (Resolve-Path -LiteralPath $FilePath).Path
$existing = Get-AuthenticodeSignature -LiteralPath $target
# Preserve a trusted vendor's signature on exact inventory-reviewed native bytes.
if ($Native -and $existing.Status -eq 'Valid') { exit 0 }
if (-not $VerifyOnly) {
    if (-not [IO.Path]::IsPathRooted($env:LOS_SIGNTOOL_PATH) -or -not (Test-Path -LiteralPath $env:LOS_SIGNTOOL_PATH -PathType Leaf)) { throw 'A trusted Windows SDK signing tool is required.' }
    & $env:LOS_SIGNTOOL_PATH sign /sha1 $thumb /s My /fd SHA256 /tr 'https://timestamp.digicert.com' /td SHA256 $target
    if ($LASTEXITCODE -ne 0) { throw 'Authenticode signing failed.' }
}
$signature = Get-AuthenticodeSignature -LiteralPath $target
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $thumb -or -not $signature.TimeStamperCertificate) { throw 'A valid, timestamped signature from the approved publisher is required.' }
