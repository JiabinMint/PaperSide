$ErrorActionPreference = 'Stop'
$version = '1.0.3537.50'
$expected = '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'
$zip = Join-Path ([IO.Path]::GetTempPath()) ("paperside-" + [guid]::NewGuid() + ".zip")
try {
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $zip
    # Windows PowerShell launched by pwsh on CI may lack the utility and archive modules.
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $actual = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($zip))).Replace('-', '')
    } finally {
        $sha.Dispose()
    }
    if ($actual -ne $expected) { throw "WebView2 SDK checksum mismatch" }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $PWD.Path 'sdk'))
} finally {
    if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip }
}
