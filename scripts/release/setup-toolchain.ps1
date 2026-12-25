$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PWD 'build\ci-toolchain'))
$archive = Join-Path $root 'winlibs.zip'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$expected = 'cb2fbad6162540cdf5e1facdce08d4dac359e8cf64f7f696a99274291763b815'
if (-not (Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) {
    Invoke-WebRequest -Uri 'https://github.com/brechtsanders/winlibs_mingw/releases/download/15.2.0posix-14.0.0-ucrt-r7/winlibs-x86_64-posix-seh-gcc-15.2.0-mingw-w64ucrt-14.0.0-r7.zip' -OutFile $archive
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'Compiler archive checksum mismatch.' }
if (-not (Test-Path -LiteralPath (Join-Path $root 'mingw64\bin\gcc.exe'))) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try { foreach ($entry in $zip.Entries) {
        $resolved = [IO.Path]::GetFullPath((Join-Path $root $entry.FullName))
        if (-not $resolved.StartsWith($root + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe compiler archive entry.' }
    }} finally { $zip.Dispose() }
    Expand-Archive -LiteralPath $archive -DestinationPath $root
}
$bin = Join-Path $root 'mingw64\bin'
if ((& (Join-Path $bin 'gcc.exe') -dumpfullversion).Trim() -ne '15.2.0') { throw 'Unexpected compiler version.' }
if ($env:GITHUB_PATH) { Add-Content -LiteralPath $env:GITHUB_PATH -Value $bin }
Write-Output "Verified compiler: $bin"
