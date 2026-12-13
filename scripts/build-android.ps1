param([string]$Architectures = 'arm64-v8a', [switch]$RegenerateNative)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr' }
$localSdk = Join-Path (Get-Location) '.android-sdk-work\sdk'
if (-not $env:ANDROID_HOME) {
    $env:ANDROID_HOME = if (Test-Path (Join-Path $localSdk 'ndk\27.1.12297006\source.properties')) { $localSdk } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
}
if (-not $env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME = Join-Path (Get-Location) '.gradle-build' }
$buildTemp = Join-Path (Get-Location) '.android-sdk-work\temp'
New-Item -ItemType Directory -Force $buildTemp | Out-Null
$env:TEMP = $buildTemp
$env:TMP = $buildTemp
if (-not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) { throw 'Không tìm thấy JDK. Hãy đặt JAVA_HOME tới JDK 17 trở lên.' }
if (-not (Test-Path $env:ANDROID_HOME)) { throw 'Không tìm thấy Android SDK. Hãy đặt ANDROID_HOME.' }
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:CI = '1'
node scripts/build-viewport.mjs
if ($LASTEXITCODE -ne 0) { throw 'Đóng gói không gian 3D thất bại.' }
npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw 'Kiểm tra TypeScript thất bại.' }
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Kiểm thử hình học thất bại.' }
if ($RegenerateNative -or -not (Test-Path 'android\gradlew.bat')) {
    npx.cmd expo prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw 'Chuẩn bị Android thất bại.' }
}
$wrapperPath = Join-Path $PSScriptRoot '..\android\gradle\wrapper\gradle-wrapper.properties'
(Get-Content -LiteralPath $wrapperPath -Raw).Replace('networkTimeout=10000', 'networkTimeout=120000') | Set-Content -LiteralPath $wrapperPath -Encoding ascii
& .\android\gradlew.bat -p android assembleRelease "-PreactNativeArchitectures=$Architectures" '-Pexpo.android.cmakeObjectPathMax=240' --console=plain --max-workers=2
if ($LASTEXITCODE -ne 0) { throw 'Biên dịch APK thất bại.' }
New-Item -ItemType Directory -Force builds | Out-Null
Copy-Item -LiteralPath android\app\build\outputs\apk\release\app-release.apk -Destination builds\My3D-thu-nghiem.apk
Get-FileHash -LiteralPath builds\My3D-thu-nghiem.apk -Algorithm SHA256
Write-Output 'Đã tạo builds\My3D-thu-nghiem.apk. Bản thử nghiệm dùng khóa ký phát triển, chưa dành cho cửa hàng ứng dụng.'
