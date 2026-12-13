const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');
// Các bộ nhớ đệm công cụ được đặt trong dự án nhưng không phải mã nguồn ứng dụng.
config.resolver.blockList = [/[/\\]\.android-sdk-work[/\\].*/, /[/\\]\.gradle-build[/\\].*/];
module.exports = config;
