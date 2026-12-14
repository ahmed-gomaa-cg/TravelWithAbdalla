[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0

# Official PostgreSQL Windows page -> official EDB portable-binaries page -> pinned EDB artifact.
$PostgreSqlSourcePage = 'https://www.postgresql.org/download/windows/'
$EdbSourcePage = 'https://www.enterprisedb.com/download-postgresql-binaries'
$EdbRedirectSource = 'https://sbp.enterprisedb.com/getfile.jsp?fileid=1260616'
$ArtifactUrl = 'https://get.enterprisedb.com/postgresql/postgresql-17.11-5-windows-x64-binaries.zip'
$ArtifactVersion = '17.11-5'
$ArchiveName = 'postgresql-17.11-5-windows-x64-binaries.zip'
$ExpectedSha256 = '80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f'
$ExpectedBytes = 381531864
$ChecksumStatement = 'Pinned SHA-256 computed from the first HTTPS download and used as a reproducibility/integrity baseline; EDB did not publish an independent checksum on the cited page. This is NOT an authenticated independent checksum.'

if (-not $env:LOCALAPPDATA) {
  throw 'LOCALAPPDATA is unavailable; cannot select the owned PostgreSQL cache.'
}

$Workspace = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$CacheRoot = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'TravelWithAbdalla\postgres-local'))
$DownloadRoot = Join-Path $CacheRoot 'downloads'
$ArchivePath = Join-Path $DownloadRoot $ArchiveName
$PartialPath = $ArchivePath + '.partial'
$InstallRoot = Join-Path $CacheRoot 'postgresql-17.11-5'
$BinPath = Join-Path $InstallRoot 'pgsql\bin'
$ManifestPath = Join-Path $InstallRoot 'installation.json'
$EvidenceRoot = Join-Path $Workspace 'artifacts\postgres-local-verification'
$SetupEvidencePath = Join-Path $EvidenceRoot 'setup.json'
$RequiredExecutables = @('postgres.exe', 'pg_ctl.exe', 'initdb.exe', 'psql.exe', 'createdb.exe')

function Assert-OwnedPath {
  param([Parameter(Mandatory = $true)][string]$Path)
  $Resolved = [System.IO.Path]::GetFullPath($Path)
  $Prefix = $CacheRoot.TrimEnd('\') + '\'
  if (-not $Resolved.StartsWith($Prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing operation outside owned cache: $Resolved"
  }
  return $Resolved
}

function Get-Sha256 {
  param([Parameter(Mandatory = $true)][string]$Path)
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Get-ExecutableEvidence {
  param([Parameter(Mandatory = $true)][string]$NativeBin)
  $Items = @()
  foreach ($Name in $RequiredExecutables) {
    $ExecutablePath = Join-Path $NativeBin $Name
    if (-not (Test-Path -LiteralPath $ExecutablePath -PathType Leaf)) {
      throw "Portable PostgreSQL cache is incomplete; missing $ExecutablePath"
    }
    $VersionOutput = (& $ExecutablePath --version 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $VersionOutput) {
      throw "$Name --version failed with exit $LASTEXITCODE"
    }
    $Items += [ordered]@{
      name = $Name
      version = $VersionOutput
      sha256 = Get-Sha256 -Path $ExecutablePath
    }
  }
  if (-not (($Items | Where-Object { $_.name -eq 'postgres.exe' }).version -match '17\.11')) {
    throw 'The extracted postgres.exe is not the pinned PostgreSQL 17.11 build.'
  }
  return $Items
}

function Test-VerifiedCache {
  if (-not (Test-Path -LiteralPath $ManifestPath -PathType Leaf)) { return $false }
  try {
    $Manifest = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
    if ($Manifest.artifactVersion -ne $ArtifactVersion -or
        $Manifest.downloadSha256 -ne $ExpectedSha256 -or
        $Manifest.artifactUrl -ne $ArtifactUrl) {
      return $false
    }
    $Current = Get-ExecutableEvidence -NativeBin $BinPath
    foreach ($Item in $Current) {
      $Recorded = $Manifest.executables | Where-Object { $_.name -eq $Item.name } | Select-Object -First 1
      if (-not $Recorded -or $Recorded.sha256 -ne $Item.sha256 -or $Recorded.version -ne $Item.version) {
        return $false
      }
    }
    return $true
  } catch {
    Write-Warning "Cached installation verification failed: $($_.Exception.Message)"
    return $false
  }
}

function Write-SetupEvidence {
  param(
    [Parameter(Mandatory = $true)][string]$Mode,
    [Parameter(Mandatory = $true)][array]$ExecutableEvidence
  )
  $Evidence = [ordered]@{
    status = 'PASS'
    mode = $Mode
    verifiedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    artifactVersion = $ArtifactVersion
    postgresOfficialSourcePage = $PostgreSqlSourcePage
    edbPortableBinariesPage = $EdbSourcePage
    edbRedirectSource = $EdbRedirectSource
    artifactUrl = $ArtifactUrl
    artifactBytes = $ExpectedBytes
    downloadSha256 = $ExpectedSha256
    checksumProvenance = $ChecksumStatement
    cacheRoot = $CacheRoot
    binPath = $BinPath
    globalPathChanged = $false
    registryChanged = $false
    windowsServiceChanged = $false
    executables = $ExecutableEvidence
  }
  $Json = $Evidence | ConvertTo-Json -Depth 6
  New-Item -ItemType Directory -Force -Path $EvidenceRoot | Out-Null
  Set-Content -LiteralPath $SetupEvidencePath -Value $Json -Encoding UTF8
  return $Evidence
}

New-Item -ItemType Directory -Force -Path $CacheRoot, $DownloadRoot | Out-Null
Assert-OwnedPath -Path $DownloadRoot | Out-Null
Assert-OwnedPath -Path $InstallRoot | Out-Null
Assert-OwnedPath -Path $PartialPath | Out-Null

if (Test-VerifiedCache) {
  $Executables = Get-ExecutableEvidence -NativeBin $BinPath
  Write-SetupEvidence -Mode 'reused-verified-cache' -ExecutableEvidence $Executables | Out-Null
  Write-Host "PASS: reused verified PostgreSQL $ArtifactVersion cache."
  Write-Host "Bin: $BinPath"
  exit 0
}

if (Test-Path -LiteralPath $PartialPath) {
  Write-Host "Removing incomplete owned partial download: $PartialPath"
  Remove-Item -LiteralPath $PartialPath -Force
}

$ArchiveValid = $false
if (Test-Path -LiteralPath $ArchivePath -PathType Leaf) {
  $ExistingLength = (Get-Item -LiteralPath $ArchivePath).Length
  $ExistingHash = Get-Sha256 -Path $ArchivePath
  $ArchiveValid = ($ExistingLength -eq $ExpectedBytes -and $ExistingHash -eq $ExpectedSha256)
  if (-not $ArchiveValid) {
    Write-Warning 'Cached archive is incomplete or does not match the pinned local SHA-256 baseline; removing only this owned archive.'
    Remove-Item -LiteralPath (Assert-OwnedPath -Path $ArchivePath) -Force
  }
}

if (-not $ArchiveValid) {
  Write-Host "Downloading official EDB PostgreSQL $ArtifactVersion portable archive..."
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  try {
    Invoke-WebRequest -Uri $ArtifactUrl -OutFile $PartialPath -UseBasicParsing
    $DownloadedLength = (Get-Item -LiteralPath $PartialPath).Length
    $DownloadedHash = Get-Sha256 -Path $PartialPath
    if ($DownloadedLength -ne $ExpectedBytes) {
      throw "Downloaded byte count mismatch: expected $ExpectedBytes, got $DownloadedLength"
    }
    if ($DownloadedHash -ne $ExpectedSha256) {
      throw "Downloaded SHA-256 mismatch: expected $ExpectedSha256, got $DownloadedHash"
    }
    Move-Item -LiteralPath $PartialPath -Destination $ArchivePath
    $ArchiveValid = $true
  } catch {
    if (Test-Path -LiteralPath $PartialPath) {
      Remove-Item -LiteralPath (Assert-OwnedPath -Path $PartialPath) -Force
    }
    throw
  }
}

if (-not $ArchiveValid) { throw 'Portable PostgreSQL archive validation did not complete.' }

$StagingRoot = Assert-OwnedPath -Path ($InstallRoot + '.extracting-' + $PID)
if (Test-Path -LiteralPath $StagingRoot) {
  Remove-Item -LiteralPath $StagingRoot -Recurse -Force
}
if (Test-Path -LiteralPath $InstallRoot) {
  Write-Host "Replacing incomplete or unverified owned extraction: $InstallRoot"
  Remove-Item -LiteralPath (Assert-OwnedPath -Path $InstallRoot) -Recurse -Force
}

try {
  New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null
  Expand-Archive -LiteralPath $ArchivePath -DestinationPath $StagingRoot -Force
  $StagingBin = Join-Path $StagingRoot 'pgsql\bin'
  $ExecutableEvidence = Get-ExecutableEvidence -NativeBin $StagingBin
  Move-Item -LiteralPath $StagingRoot -Destination $InstallRoot
  $ExecutableEvidence = Get-ExecutableEvidence -NativeBin $BinPath

  $Manifest = [ordered]@{
    schemaVersion = 1
    artifactVersion = $ArtifactVersion
    artifactUrl = $ArtifactUrl
    downloadSha256 = $ExpectedSha256
    checksumProvenance = $ChecksumStatement
    artifactBytes = $ExpectedBytes
    installedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    binRelativePath = 'pgsql\bin'
    executables = $ExecutableEvidence
  }
  $Manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $ManifestPath -Encoding UTF8
  Write-SetupEvidence -Mode 'downloaded-and-extracted' -ExecutableEvidence $ExecutableEvidence | Out-Null
} catch {
  if (Test-Path -LiteralPath $StagingRoot) {
    Remove-Item -LiteralPath (Assert-OwnedPath -Path $StagingRoot) -Recurse -Force
  }
  throw
}

Write-Host "PASS: PostgreSQL $ArtifactVersion portable tools verified."
Write-Host "Bin: $BinPath"
Write-Host "SHA256: $ExpectedSha256 (pinned local integrity baseline; not an independent published checksum)"
exit 0
