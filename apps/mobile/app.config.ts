import fs from 'node:fs';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// Contract §5: one .env at the repo root for every app. Expo only reads .env from its own folder,
// so load the root file here, before Metro inlines EXPO_PUBLIC_* vars. CI sets them itself.
loadEnv({ path: path.resolve(__dirname, '../../.env'), quiet: true });

/**
 * The app's identity, in one place (contract §15.1 #8; owner, 2026-11-26). Change it here only; the
 * builds and the stores read it from here. `slug` stays: it names the Expo project the push tokens
 * belong to (@alzatary/tawsela).
 *
 * `id` becomes the Android package and the iOS bundle ID. It cannot change once the app is
 * published on a store.
 */
const IDENTITY = {
  /** The project's internal name (the Xcode project and scheme); people never see it. */
  name: 'Wassal',
  /** The name people see under the icon, in every phone language (owner, 2026-12-03: Arabic only). */
  nameAr: 'وصّل',
  slug: 'tawsela',
  scheme: 'wassal',
  id: 'com.bittech.wassal',
  /** The logo's orange (contract §6.1): the push icon tint. */
  brandColor: '#D04702',
  /** The owner's logo sits on white (2026-12-07): the icon, the adaptive icon and the splash behind it. */
  logoBackground: '#FFFFFF',
} as const;

/** Shown in the store and in Settings > About. Raise it for each store release. */
const VERSION = '1.1.0';

/**
 * The store build number: Android's versionCode and iOS's buildNumber. CI sets APP_BUILD_NUMBER to
 * main's commit count (store builds run from main only), so each upload is higher than the last;
 * local builds use 1. Play takes whole numbers from 1 to 2,100,000,000; anything else stops the
 * build here rather than at the store (review F56, as in realestate). Read when the config is.
 */
function buildNumber(): number {
  const raw = process.env.APP_BUILD_NUMBER;
  if (raw === undefined || raw === '') return 1;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || n < 1 || n > 2_100_000_000) throw new Error(`APP_BUILD_NUMBER must be a whole number from 1 to 2100000000, not "${raw}"`);
  return n;
}

/** The iOS Google sign-in client id (public), reversed: Google returns to the app on this scheme. */
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
const GOOGLE_IOS_URL_SCHEME = GOOGLE_IOS_CLIENT_ID ? `com.googleusercontent.apps.${GOOGLE_IOS_CLIENT_ID.replace('.apps.googleusercontent.com', '')}` : '';

/** Google Maps for Android (contract §8.9), from the root .env or a CI secret. Not a public value. */
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY ?? '';
/** Google Maps for iPhone (owner, 2026-12-05), the CI secret GOOGLE_MAPS_IOS_API_KEY; without it iOS draws Apple's map. */
const GOOGLE_MAPS_IOS_API_KEY = process.env.GOOGLE_MAPS_IOS_API_KEY ?? '';

/**
 * Firebase's Android file, for push through FCM (Firebase project wassal-app, 2026-11-26). It holds no
 * password, but stays out of the public repo: `keys/google-services.json` here, written from the
 * GOOGLE_SERVICES_JSON_BASE64 secret on CI. Without it the app builds, but gets no push on Android.
 */
const LOCAL_GOOGLE_SERVICES = '../../keys/google-services.json';
const GOOGLE_SERVICES_FILE =
  process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(path.resolve(__dirname, LOCAL_GOOGLE_SERVICES)) ? LOCAL_GOOGLE_SERVICES : undefined);

/**
 * The permission texts iOS shows (store review R4, 2026-12-02; Apple 5.1.1): each names what the app
 * really does with it. Arabic is the base (the app's region); English phones get `en`, so App Review
 * reads them in English. Asked only while the app is open (never "Always"); live tracking (§10) keeps
 * the driver's spot going with the screen locked, started while the app is open.
 */
const PERMISSION_TEXTS = {
  ar: {
    NSLocationWhenInUseUsageDescription:
      'وصّل بيستخدم موقعك علشان تحدد عنوان التوصيل على الخريطة. ولو إنت مندوب: علشان نوريك كل طلب المحل بتاعه بعيد عنك قد إيه ونرتب الأقرب الأول، ولما تكون خارج للتوصيل علشان العميل يشوفك على الخريطة لحد ما تسلّمه الطلب، حتى لو الشاشة مقفولة.',
    NSPhotoLibraryUsageDescription: 'وصّل بيفتح صورك بس لما تختار صورة: صورة حسابك، روشتة أو منتج للصيدلية، صورة لمشكلة في طلب، أو صورة في محادثة الدعم.',
    NSCameraUsageDescription: 'وصّل بيفتح الكاميرا بس لما تختار تصوّر: صورة حسابك، روشتة أو منتج للصيدلية، أو صورة لمشكلة في طلب.',
  },
  en: {
    NSLocationWhenInUseUsageDescription:
      "Wassal uses your location to pin your delivery address on the map. For drivers: to show how far each order's store is and list the nearest first, and while an order is out for delivery, to show the customer where you are until you hand it over, also with the screen locked.",
    NSPhotoLibraryUsageDescription:
      'Wassal opens your photos only when you pick one: your profile photo, a prescription or product for the pharmacy, a photo of a problem with an order, or a photo in the support chat.',
    NSCameraUsageDescription: 'Wassal opens the camera only when you choose to take a photo: your profile photo, a prescription or product for the pharmacy, or a photo of a problem with an order.',
  },
} as const;

/**
 * Apple's "required reason" APIs (store review R8, 2026-12-02). iOS links the libraries statically, so
 * their own privacy manifests don't reach the app; Expo writes this into the app's
 * PrivacyInfo.xcprivacy instead. It is the union of what the installed native libraries declare in
 * node_modules (React Native, AsyncStorage, react-native-maps and its Google Maps bundle,
 * expo-constants, -device, -localization, -notifications, -system-ui). Re-check after adding a native
 * library. No tracking; the data the app collects is declared in App Store Connect, not here.
 */
const PRIVACY_MANIFEST = {
  NSPrivacyTracking: false,
  NSPrivacyAccessedAPITypes: [
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1', '1C8F.1'] },
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['85F4.1'] },
  ],
};

/** The Expo (EAS) project, for push tokens (contract §15.1 #7). */
const EXPO_PROJECT_ID = 'ad88a569-be7d-4cf2-84fc-d66d0722ec2a';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IDENTITY.name,
  slug: IDENTITY.slug,
  scheme: IDENTITY.scheme,
  version: VERSION,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  // Both, so المظهر can choose (owner, 2026-12-18); the app itself starts on light (core/theme-mode.ts).
  userInterfaceStyle: 'automatic',
  // وصّل under the icon in every phone language (owner, 2026-12-03); Android's default label is set by with-display-name.
  locales: {
    ar: { ios: { CFBundleDisplayName: IDENTITY.nameAr, ...PERMISSION_TEXTS.ar }, android: { app_name: IDENTITY.nameAr } },
    en: { ios: { CFBundleDisplayName: IDENTITY.nameAr, ...PERMISSION_TEXTS.en } },
  },
  ios: {
    bundleIdentifier: IDENTITY.id,
    buildNumber: String(buildNumber()),
    supportsTablet: false,
    usesAppleSignIn: true,
    privacyManifests: PRIVACY_MANIFEST,
    infoPlist: {
      CFBundleDisplayName: IDENTITY.nameAr,
      CFBundleDevelopmentRegion: 'ar',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: IDENTITY.id,
    // Google sign-in returns to `<package>:/oauthredirect` (expo-auth-session); iOS already has the
    // bundle id as a scheme.
    scheme: IDENTITY.id,
    ...(GOOGLE_SERVICES_FILE ? { googleServicesFile: GOOGLE_SERVICES_FILE } : {}),
    versionCode: buildNumber(),
    adaptiveIcon: {
      backgroundColor: IDENTITY.logoBackground,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Store review R5: permissions libraries add that the app never uses (no audio, no overlay, no
    // "Always" location: live tracking runs as a foreground service on the while-in-use permission, no file writes). READ_EXTERNAL_STORAGE stays: Android 12 and older
    // need it before picking a photo from the gallery.
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
    ],
  },
  web: {
    // 'single', not 'server': the app has no API routes and ships no web version, and with 'server'
    // the Android release build renders every route in Node for a server manifest, where
    // react-native-maps (native only) crashes the build.
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: IDENTITY.logoBackground,
        image: './assets/images/splash-icon.png',
        imageWidth: 240,
      },
    ],
    // No Face ID: the secure store never asks for it (store review R5).
    ['expo-secure-store', { faceIDPermission: false }],
    // The phone's own layout stays left-to-right: the root view's `direction` style lays the app out
    // for the chosen language, so switching Arabic/English needs no restart (as in MQR, 2026-11-29).
    ['expo-localization', { supportsRTL: false, forcesRTL: false }],
    'expo-sharing',
    // While in use only (store review R5): no "Always", no motion, no temporary full accuracy. Live
    // tracking (§10, owner 2026-12-14): iOS's location background mode and Android's location foreground
    // service (FOREGROUND_SERVICE_LOCATION), both started while the app is open; store-readiness §7.
    [
      'expo-location',
      {
        locationWhenInUsePermission: PERMISSION_TEXTS.ar.NSLocationWhenInUseUsageDescription,
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        motionUsagePermission: false,
        locationFullAccuracyPermission: false,
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    // Photos only, never video, so no microphone (store review R4, R5).
    [
      'expo-image-picker',
      {
        photosPermission: PERMISSION_TEXTS.ar.NSPhotoLibraryUsageDescription,
        cameraPermission: PERMISSION_TEXTS.ar.NSCameraUsageDescription,
        microphonePermission: false,
      },
    ],
    'expo-asset',
    // Both phones' Google Maps keys (each restricted to com.bittech.wassal in Google Cloud). The plugin
    // writes Android's into the manifest and sets up Google Maps on iOS; without a key, Android shows a
    // stand-in and iOS draws Apple's map.
    [
      'react-native-maps',
      {
        ...(GOOGLE_MAPS_API_KEY ? { androidGoogleMapsApiKey: GOOGLE_MAPS_API_KEY } : {}),
        ...(GOOGLE_MAPS_IOS_API_KEY ? { iosGoogleMapsApiKey: GOOGLE_MAPS_IOS_API_KEY } : {}),
      },
    ],
    // Push (contract §15.1 #7): the small icon tint on Android, and a store's new-order tones (Android
    // res/raw and the iOS bundle; a push names one as NEW_ORDER_RING, older builds' as NEW_ORDER_SOUND).
    ['expo-notifications', { color: IDENTITY.brandColor, sounds: ['./assets/sounds/new_order.wav', './assets/sounds/new_order_ring.wav'] }],
    // The ring of the open partner app: playing only, no microphone and no iOS background audio.
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false }],
    // Google and Apple sign-in (L8 #17): hidden until the API has their keys. Google's own sign-in
    // (the phone's accounts in the app) needs, on iOS, the iOS client id reversed as a URL scheme.
    'expo-web-browser',
    GOOGLE_IOS_URL_SCHEME ? ['@react-native-google-signin/google-signin', { iosUrlScheme: GOOGLE_IOS_URL_SCHEME }] : '@react-native-google-signin/google-signin',
    'expo-apple-authentication',
    './plugins/with-release-signing.js',
    './plugins/with-proguard-keeps.js',
    ['./plugins/with-display-name.js', IDENTITY.nameAr],
    // Live tracking's background task (§10). Its plugin adds the iOS `fetch` background mode, which the
    // app never uses; the plugin listed before it drops it (Info.plist mods run last-listed first).
    './plugins/without-background-fetch.js',
    'expo-task-manager',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    nameAr: IDENTITY.nameAr,
    /** The map picker draws Google's map only with a key (src/features/addresses/map-available.ts). */
    googleMaps: Boolean(GOOGLE_MAPS_API_KEY),
    googleMapsIos: Boolean(GOOGLE_MAPS_IOS_API_KEY),
    // The Expo project the push tokens belong to (@alzatary/tawsela, made 2026-11-26). Not a secret:
    // it ships in every build. Builds run on GitHub (.github/workflows), not on EAS.
    eas: { projectId: EXPO_PROJECT_ID },
  },
});
