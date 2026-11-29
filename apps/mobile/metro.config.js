// The web build exists only to screenshot screens (`pnpm shots`, docs/phases.md "Lamha UI move"):
// react-native-maps and expo-secure-store have no web version, so on web they resolve to stand-ins in
// web/. Phones are untouched.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const WEB_STANDINS = {
  'react-native-maps': path.resolve(__dirname, 'web/react-native-maps.tsx'),
  'expo-secure-store': path.resolve(__dirname, 'web/expo-secure-store.ts'),
};

const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && WEB_STANDINS[moduleName]) return { type: 'sourceFile', filePath: WEB_STANDINS[moduleName] };
  return (resolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
