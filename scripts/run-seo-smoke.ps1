param(
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$distDir = ".next-step5-smoke"
$baseUrl = "http://127.0.0.1:3315"
$tsconfigPath = Join-Path $projectRoot "tsconfig.json"
$tsconfigBefore = Get-Content -LiteralPath $tsconfigPath -Raw
$server = $null
$environmentNames = @("NEXT_DIST_DIR", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY")
$environmentBefore = @{}

foreach ($name in $environmentNames) {
  $item = Get-Item "Env:$name" -ErrorAction SilentlyContinue
  $environmentBefore[$name] = if ($null -eq $item) { $null } else { $item.Value }
}

function Test-OnlyExpectedTsconfigIncludes([string]$Before, [string]$After) {
  try {
    $beforeObject = $Before | ConvertFrom-Json
    $afterObject = $After | ConvertFrom-Json
    $expectedIncludes = @($beforeObject.include) + @(".next-step5-smoke/types/**/*.ts", ".next-step5-smoke/dev/types/**/*.ts")
    $actualIncludes = @($afterObject.include)
    $expectedIncludeList = ($expectedIncludes | Sort-Object) -join "`n"
    $actualIncludeList = ($actualIncludes | Sort-Object) -join "`n"
    if ($expectedIncludeList -cne $actualIncludeList) { return $false }
    $beforeObject.include = @()
    $afterObject.include = @()
    return ($beforeObject | ConvertTo-Json -Depth 100 -Compress) -ceq ($afterObject | ConvertTo-Json -Depth 100 -Compress)
  } catch {
    return $false
  }
}

function Restore-SmokeTsconfig {
  $after = Get-Content -LiteralPath $tsconfigPath -Raw
  if ($after -ceq $tsconfigBefore) { return }
  if (-not (Test-OnlyExpectedTsconfigIncludes $tsconfigBefore $after)) {
    throw "tsconfig.json changed beyond Next's two expected smoke include entries; it was not overwritten."
  }
  $confirmed = Get-Content -LiteralPath $tsconfigPath -Raw
  if ($confirmed -cne $after) {
    throw "tsconfig.json changed while smoke cleanup was running; it was not overwritten."
  }
  [System.IO.File]::WriteAllText($tsconfigPath, $tsconfigBefore, [System.Text.UTF8Encoding]::new($false))
}

try {
  Push-Location $projectRoot
  $env:NEXT_DIST_DIR = $distDir
  $env:NEXT_PUBLIC_SITE_URL = $baseUrl
  $env:NEXT_PUBLIC_SUPABASE_URL = ""
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = ""

  if (-not $SkipBuild) {
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "Isolated Next build failed with exit code $LASTEXITCODE." }
    Restore-SmokeTsconfig
  }

  $server = Start-Process -FilePath "node" -ArgumentList "node_modules/next/dist/bin/next", "start", "-p", "3315" -PassThru -NoNewWindow
  $ready = $false
  for ($attempt = 0; $attempt -lt 40; $attempt += 1) {
    if ($server.HasExited) { throw "Next server exited before becoming ready (exit code $($server.ExitCode))." }
    try {
      $response = Invoke-WebRequest "$baseUrl/robots.txt" -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
  if (-not $ready) { throw "Next server did not become ready at $baseUrl." }

  $artifactDir = Join-Path $projectRoot "artifacts/seo-review"
  New-Item -ItemType Directory -Path $artifactDir -Force | Out-Null
  & node scripts/smoke-seo.mjs $baseUrl "fayoum-wadi-el-rayan-day-use" $artifactDir
  if ($LASTEXITCODE -ne 0) { throw "SEO smoke failed with exit code $LASTEXITCODE." }
  Write-Output "SEO smoke and artifact capture passed: $artifactDir"
} finally {
  $cleanupError = $null
  if ($null -ne $server -and -not $server.HasExited) {
    Stop-Process -Id $server.Id -ErrorAction SilentlyContinue
    $server.WaitForExit(5000) | Out-Null
  }
  try { Restore-SmokeTsconfig } catch { $cleanupError = $_ }
  foreach ($name in $environmentNames) {
    if ($null -eq $environmentBefore[$name]) {
      Remove-Item "Env:$name" -ErrorAction SilentlyContinue
    } else {
      Set-Item "Env:$name" $environmentBefore[$name]
    }
  }
  Pop-Location
  if ($null -ne $cleanupError) { throw $cleanupError }
}
