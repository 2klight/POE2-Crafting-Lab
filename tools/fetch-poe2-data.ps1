# PoE2 Crafting Lab — data bundle downloader for Windows PowerShell (no Node.js needed).
# Run on a machine WITH internet:  powershell -ExecutionPolicy Bypass -File .\fetch-poe2-data.ps1
# Downloads the public RePoE PoE2 static export, writes manifest.json (sha256 + sizes) and poe2-data-bundle.zip.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'  # faster downloads in Windows PowerShell 5.1
Write-Host 'PoE2 Crafting Lab: загрузка данных RePoE PoE2…'
$base = 'https://repoe-fork.github.io/poe2/'
$required = @('index.json','base_items.json','mods.json','mods_by_base.json','augments.json','item_classes.json','tags.json','tag_details.json','stats_by_file.json','cost_types.json')
$out = Join-Path (Get-Location) 'poe2-data-bundle'
$dir = Join-Path $out 'data\import\repoe'
New-Item -ItemType Directory -Force -Path $dir, (Join-Path $out 'data\import\poe2db\raw-cache'), (Join-Path $out 'data\import\craftofexile') | Out-Null

# Core files are required; the rest only add cross-checks — a failed optional file is recorded and skipped.
$core = @('index.json','base_items.json','mods.json','item_classes.json')
function Test-JsonStart($p) {
  # read only the first bytes: some export files are very large
  $fs = [IO.File]::OpenRead($p)
  try { $buf = New-Object byte[] 64; $n = $fs.Read($buf, 0, 64); $t = [Text.Encoding]::UTF8.GetString($buf, 0, $n).TrimStart([char]0xFEFF, ' ', "`r", "`n", "`t"); return ($n -gt 0 -and ($t.StartsWith('{') -or $t.StartsWith('['))) }
  finally { $fs.Close() }
}
function Get-File($name) {
  $target = Join-Path $dir $name
  New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
  for ($i = 1; $i -le 3; $i++) {
    try {
      Invoke-WebRequest -Uri ($base + $name) -OutFile $target -UseBasicParsing
      if (-not (Test-JsonStart $target)) { throw 'файл не похож на JSON' }
      return $target
    } catch {
      $msg = $_.Exception.GetType().Name + ': ' + $_.Exception.Message
      if ($i -eq 3) { if ($core -contains $name) { throw "$name : $msg" } else { Write-Host "  пропущен (необязательный): $msg" -ForegroundColor Yellow; if (Test-Path $target) { Remove-Item $target }; return $null } }
      Start-Sleep -Seconds (2 * $i)
    }
  }
}

$indexPath = Get-File 'index.json'
$indexText = [IO.File]::ReadAllText($indexPath)
$listed = [regex]::Matches($indexText, '[\w/.-]*translation[\w/.-]*\.json') | ForEach-Object { $_.Value }
$version = ([regex]::Match($indexText, '\d+\.\d+\.\d+(\.\d+)*')).Value
$files = @()
foreach ($name in ($required + $listed | Select-Object -Unique)) {
  Write-Host "download $name"
  $p = if ($name -eq 'index.json') { $indexPath } else { Get-File $name }
  if (-not $p) { continue }
  $h = (Get-FileHash -Algorithm SHA256 $p).Hash.ToLower()
  $files += [ordered]@{ source_name = 'RePoE PoE2 export'; source_url = $base + $name; file_name = 'repoe/' + $name; file_size = (Get-Item $p).Length; sha256 = $h; source_patch = $version; schema_version = 'repoe-poe2' }
  Start-Sleep -Milliseconds 400
}
$manifest = [ordered]@{ game = 'poe2'; dataset_version = $version; downloaded_at = (Get-Date).ToUniversalTime().ToString('o'); tool = 'fetch-poe2-data.ps1 1'; completeness_status = 'repoe-complete'; files = $files }
$manifest | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $out 'data\import\manifest.json')
$zip = Join-Path (Get-Location) 'poe2-data-bundle.zip'
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path (Join-Path $out 'data') -DestinationPath $zip
Write-Host "Готово: poe2-data-bundle.zip (dataset $version) — пришлите этот файл в чат."
