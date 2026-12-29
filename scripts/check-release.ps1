param(
    [string] $OutputDirectory = 'dist',
    [string] $Tag,
    [switch] $Notes
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$out = [IO.Path]::GetFullPath($OutputDirectory, $root)
$manifest = Get-Content (Join-Path $root 'addon/manifest.json') -Raw | ConvertFrom-Json
$v = $manifest.version
if ($v -notmatch '^\d+\.\d+\.\d+$' -or ($PSBoundParameters.ContainsKey('Tag') -and $Tag -cne "v$v")) {
    throw "Expected stable tag v$v, received $Tag"
}
$base = 'https://github.com/cheng0713cqk/zotero-wordbook/releases'
$app = $manifest.applications.zotero
if ($app.id -cne 'wordbook@local.zotero' -or $app.update_url -cne "$base/latest/download/updates.json") {
    throw 'Unexpected plugin identity or update endpoint'
}
$file = "zotero-wordbook-$v.xpi"
$path = Join-Path $out $file
$feed = Get-Content (Join-Path $out 'updates.json') -Raw | ConvertFrom-Json
$updates = $feed.addons.($app.id).updates
if ($updates.Count -ne 1) { throw 'Expected a single update' }
$row = $updates[0]
$hash = 'sha256:' + (Get-FileHash $path -Algorithm SHA256).Hash.ToLowerInvariant()
if ($row.version -cne $v -or $row.update_link -cne "$base/download/v$v/$file" -or $row.update_hash -cne $hash) {
    throw 'Release URL, version or hash mismatch'
}
foreach ($key in 'strict_min_version','strict_max_version') {
    if ($row.applications.zotero.$key -cne $app.$key) { throw "Mismatch in $key" }
}
$zip = [IO.Compression.ZipFile]::OpenRead($path)
try {
    foreach ($name in 'manifest.json','bootstrap.js','LICENSE','PRIVACY.md','NOTICE.txt','PROVENANCE.md','desk.xhtml') {
        if (!$zip.GetEntry($name) -or !$zip.GetEntry($name).Length) { throw "Missing $name" }
    }
    $reader = [IO.StreamReader]::new($zip.GetEntry('manifest.json').Open())
    try { $actual = $reader.ReadToEnd() } finally { $reader.Dispose() }
    if ($actual.Trim() -cne (Get-Content (Join-Path $root 'addon/manifest.json') -Raw).Trim()) { throw 'Packaged manifest differs from source' }
} finally { $zip.Dispose() }
if ($Notes) {
    $log = Get-Content (Join-Path $root 'CHANGELOG.md') -Raw
    $pattern = '(?ms)^## \[' + [regex]::Escape($v) + '\][^\r\n]*\r?\n(.*?)(?=^## |\z)'
    $section = [regex]::Matches($log,$pattern)
    if ($section.Count -ne 1 -or !$section[0].Groups[1].Value.Trim()) { throw "Missing or duplicate notes for $v" }
    $section[0].Groups[1].Value.Trim() | Set-Content (Join-Path $out 'notes.md') -Encoding utf8
}
Write-Output "Verified $file $hash"
