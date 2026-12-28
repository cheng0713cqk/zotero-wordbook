param(
    [string] $OutputDirectory = 'dist'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
node (Join-Path $PSScriptRoot 'verify.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Resource verification failed' }
$source = Join-Path $root 'src'
$addon = Join-Path $root 'addon'
$output = [IO.Path]::GetFullPath($OutputDirectory, $root)
$order = Get-Content -LiteralPath (Join-Path $source 'order.json') -Raw | ConvertFrom-Json
$manifest = Get-Content -LiteralPath (Join-Path $addon 'manifest.json') -Raw | ConvertFrom-Json
$utf8 = [Text.UTF8Encoding]::new($false)

if ($manifest.version -notmatch '^\d+\.\d+\.\d+$' -or $order[-1] -ne 'entrypoints.js') {
    throw 'Invalid add-on version or bootstrap source order.'
}

$bootstrapParts = @(
    '/* Wordbook. Adapted from Ethereal Style 6.1.7 by Polygon. Historical AGPL-3.0 notice. Rights review pending. See NOTICE.txt. */'
    '"use strict";'
    'var Wordbook = (() => {'
)
foreach ($name in $order | Select-Object -SkipLast 1) {
    if ($name -cnotmatch '^([a-z-]+|\.\./vendor/(lucide|markdown))\.js$') { throw "Invalid source name" }
    $part = [IO.File]::ReadAllText((Join-Path $source $name)).TrimEnd()
    if ($name -eq 'strings.js') {
        $part = $part.Replace('/*messages*/', [IO.File]::ReadAllText((Join-Path $root 'locale/messages.json')))
    }
    $bootstrapParts += [regex]::Replace($part, '/\*css:([A-Za-z]+)\*/', {
        param($match)
        $css = [IO.File]::ReadAllText((Join-Path $root ('styles/' + $match.Groups[1].Value + '.css')))
        if ($css.Contains([char]96)) {throw 'Unsafe CSS template'}
        return [string][char]96 + $css + [char]96
    })
}
$bootstrapParts += '})();'
$bootstrapParts += [IO.File]::ReadAllText((Join-Path $source $order[-1])).TrimEnd()
$bootstrap = ($bootstrapParts -join "`n") + "`n"
$bootstrap | node --check
if ($LASTEXITCODE -ne 0) {
    throw 'Generated bootstrap.js failed the JavaScript syntax check.'
}

[IO.Directory]::CreateDirectory($output) | Out-Null
$target = Join-Path $output ("zotero-wordbook-{0}.xpi" -f $manifest.version)
$temporary = Join-Path $output ([Guid]::NewGuid().ToString() + '.tmp')
$timestamp = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
$files = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
$allowed = @(
    'desk.xhtml', 'manifest.json', 'preferences.xhtml',
    'wordbook.svg', 'wordbook-16.svg', 'wordbook-20.svg', 'lucide-license.txt',
    'licenses/entities.txt', 'licenses/linkify-it.txt', 'licenses/markdown-it.txt',
    'licenses/mdurl.txt', 'licenses/punycode.txt', 'licenses/uc.micro.txt',
    'locale/en-US/zvb-mainWindow.ftl', 'locale/zh-CN/zvb-mainWindow.ftl'
)
foreach ($file in Get-ChildItem -LiteralPath $addon -Recurse -File -Force) {
    $name = [IO.Path]::GetRelativePath($addon, $file.FullName).Replace('\', '/')
    if ($name -cnotin $allowed -or $file.LinkType) { throw "Unexpected add-on file: $name" }
    $files.Add($name, $file.FullName)
}
if ($files.Count -ne $allowed.Count) { throw 'Missing required add-on files' }
foreach ($name in @('LICENSE', 'NOTICE.txt', 'PRIVACY.md', 'PROVENANCE.md')) {
    $files.Add($name, (Join-Path $root $name))
}
$files.Add('bootstrap.js', '')

try {
    $archive = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files.GetEnumerator()) {
            $entry = $archive.CreateEntry($file.Key, [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = $timestamp
            $stream = $entry.Open()
            try {
                if ($file.Key -eq 'bootstrap.js') {
                    $bytes = $utf8.GetBytes($bootstrap)
                    $stream.Write($bytes, 0, $bytes.Length)
                } else {
                    $inputFile = [IO.File]::OpenRead($file.Value)
                    try {
                        $inputFile.CopyTo($stream)
                    } finally {
                        $inputFile.Dispose()
                    }
                }
            } finally {
                $stream.Dispose()
            }
        }
    } finally {
        $archive.Dispose()
    }
    [IO.File]::Move($temporary,$target)
    Write-Output $target
} finally {
    if (Test-Path -LiteralPath $temporary) {
        Remove-Item -LiteralPath $temporary
    }
}

# Attach this manifest and its matching XPI to the same stable GitHub release.
$app = $manifest.applications.zotero
$repo = 'https://github.com/cheng0713cqk/zotero-wordbook'
$update = [ordered]@{
    version = $manifest.version
    update_link = "$repo/releases/download/v$($manifest.version)/$([IO.Path]::GetFileName($target))"
    update_hash = 'sha256:' + (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash.ToLowerInvariant()
    applications = @{ zotero = @{
        strict_min_version = $app.strict_min_version
        strict_max_version = $app.strict_max_version
    }}
}
$feed = @{ addons = @{ ($app.id) = @{ updates = @($update) } } }
$feedPath = Join-Path $output 'updates.json'
[IO.File]::WriteAllText($feedPath, ($feed | ConvertTo-Json -Depth 10), $utf8)
Write-Output $feedPath
