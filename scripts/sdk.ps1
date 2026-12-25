$ErrorActionPreference = 'Stop'
$version = '1.0.3537.50'
$expected = '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'
$zip = Join-Path ([IO.Path]::GetTempPath()) ("paperside-" + [guid]::NewGuid() + ".zip")
try {
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip).Hash -ne $expected) { throw "WebView2 SDK checksum mismatch" }
    Expand-Archive -LiteralPath $zip -DestinationPath sdk -Force
} finally {
    if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip }
}
