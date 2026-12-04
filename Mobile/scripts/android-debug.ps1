$ErrorActionPreference = "Stop"

if (-not $env:JAVA_HOME) {
  $jdk = Get-ChildItem "D:\Android\jdk" -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
}
if (-not $env:ANDROID_HOME -and (Test-Path "D:\Android\sdk")) { $env:ANDROID_HOME = "D:\Android\sdk" }
if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
  throw "No se encontró JDK. Define JAVA_HOME (JDK 21) o instálalo en D:\Android\jdk."
}
if (-not $env:ANDROID_HOME) { throw "No se encontró el Android SDK. Define ANDROID_HOME." }
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

$sdkPath = $env:ANDROID_HOME.Replace("\", "\\").Replace(":", "\:")
Set-Content -Path (Join-Path $PSScriptRoot "..\android\local.properties") -Value "sdk.dir=$sdkPath"

Push-Location (Join-Path $PSScriptRoot "..\android")
try {
  & .\gradlew.bat assembleDebug
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  $apk = Resolve-Path "app\build\outputs\apk\debug\app-debug.apk"
  Copy-Item $apk (Join-Path $PSScriptRoot "..\Wabis-debug.apk") -Force
  Write-Host "APK generado: $(Resolve-Path (Join-Path $PSScriptRoot '..\Wabis-debug.apk'))"
} finally {
  Pop-Location
}
