# Store readiness: Google Play and the App Store

Checked 2026-12-02, the day before the first review of both stores. The goal is to pass on the first try.

How it was checked:
1. The stores' current rules, read online first (sources at the end).
2. What the builds really contain, read with `npx expo config --type introspect` in `apps/mobile`: the final `Info.plist` and the Android permissions, not guessed from `app.config.ts`.
3. The code, the live domain and the dashboard.
4. MQR's first-time pass (the `realestate` repo, its `docs/store-readiness.md`), used as a helper only: Tawsela has three roles in one app, a pharmacy, public store reviews, cash orders and a wallet, which MQR never had.

The phases that fix all this are S1–S7 in `docs/phases.md`.

Marks: ✅ done · ❌ missing (code) · 📝 store console (no code) · ⚠️ check on the first real upload · ❓ owner decision.

## 1. Accounts (owner, 2026-12-02)

| Store | Account | What it means |
|---|---|---|
| App Store | **Individual** | The seller shown is a person, not a company. Apple may want apps in healthcare (the pharmacy) to come from an **organization** account whose seller is the business behind the service (5.1.1(ix)). See R3. |
| Google Play | **Personal, made before 2023-11-13** | No closed-test rule (12 testers for 14 days): the build can go straight to production review. |

The business is وصّل / Wassal. Support email: `applamha3@gmail.com` (the store listings and the public pages), beside the admin's contact numbers (الإعدادات › أرقام التواصل, phone numbers only).

## 2. Rejection risks, in order

| # | Store | Risk | Rule | Status |
|---|---|---|---|---|
| R1 | Both | **No privacy policy anywhere.** `wassal.team` is a Hostinger parked page; `admin.wassal.team/privacy`, `/terms`, `/delete-account` and `/support` answer 404; the sign-up line "بالمتابعة إنت موافق على الشروط وسياسة الخصوصية" is plain text; حسابي has no privacy, terms or support row. S2 built the pages: `https://wassal.team/privacy`, `/terms`, `/support`, `/delete-account`, Arabic then English. | Apple 5.1.1(i): a URL in App Store Connect **and** a link in the app. Play: in the listing **and** in the app | ✅ S2, S3: the pages (live after the next deploy), and links in حسابي for every role and on the sign-up line |
| R2 | Play | **No web page to ask for account deletion** without the app. S2: `https://wassal.team/delete-account` (the in-app steps, or a request by email answered within 7 days; what is deleted and what is kept). | Play account deletion policy (since 2024) | ✅ S2 (live after the next deploy) |
| R3 | App Store | **Pharmacy on an individual account.** Prescription photos are health data; Apple has rejected pharmacy apps under 5.1.1(ix) when the account was not an organization matching the provider. [Owner, 2026-12-02] Submit as it is; the review notes explain that licensed pharmacies sell and price the medicine and Wassal only delivers. If rejected: an Organization account (D-U-N-S, free, up to about 30 days). | 5.1.1(ix) | ⚠️ S5 (accepted risk) |
| R4 | App Store | **Vague permission texts:** photos, camera and microphone were Expo's defaults ("Allow $(PRODUCT_NAME) to access your photos"); location "when in use" was Arabic only. Now each names its real use, in Arabic (the base) and English (`locales.en`). | 5.1.1 purpose strings | ✅ S1 |
| R5 | Both | **Permissions the app never uses.** iOS: "Always" location (two keys), microphone, motion, Face ID, temporary full accuracy. Android: `RECORD_AUDIO`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`, `ACCESS_BACKGROUND_LOCATION`. All removed or blocked; `READ_EXTERNAL_STORAGE` stays for gallery picks on Android 12 and older. | Apple 5.1.1, 2.5.4; Play permissions policy | ✅ S1 |
| R6 | App Store | **The driver's home was locked behind location, but the app never read or sent the driver's location** (`LocationGate`). Forcing a permission the app does not use. [Owner, 2026-12-02] Keep the gate and use the location: each offer shows "على بعد … كم منك" and the nearest come first (contract §10). The location text names this use too (R4). Lower risk now that the location is used, but not gone: a driver who refuses location still can't reach الشغل, and Apple may still read that as requiring a permission (CodeRabbit review, 2026-12-02). Mention it in the review notes; if Apple objects, let الشغل open without location (offers then come oldest first, which the API already supports). | 5.1.1(iv) | ⚠️ S1 (kept by the owner) |
| R7 | Both | **Public store reviews with no way to report them.** Customers' reviews and the store's replies show to everyone; nobody can report one and the admin cannot hide one. S4: signed-in customers report a review with a reason; the admin sees the reports in التقييمات and hides it from the store page (logged); an abusive customer is blocked from العملاء; the contact details are on `wassal.team/support`. | Apple 1.2 (filter, report, block, contact); Play UGC policy | ✅ S4 |
| R8 | App Store | **No privacy manifest.** AsyncStorage, react-native-maps and React Native use "required reason" APIs; iOS links them statically, so their own manifests don't reach the app (MQR needed the same, its commit `1e4223f`). Now `ios.privacyManifests` holds the union of the installed libraries' declarations. | ITMS-91053 at upload | ✅ S1 (⚠️ watch for the e-mail on the first upload) |
| R9 | App Store | **Push entitlement is `development`** in the config. An App Store build must sign with `production`. | Upload / push | ⚠️ S7 |
| R10 | Both | **Closed stores at review time.** Apple reviews in US hours (Cairo's night). If every store is outside its hours, the app looks empty. | 2.1 completeness | 📝 S6 |
| R11 | Both | **Reviewers need working accounts for every role.** Sign-in is phone + password, so no code is needed. Driver and partner accounts are made by the admin. | Apple 2.1; Play App access | 📝 S6 |
| R12 | Both | **Copying Tawsilty.** The contract calls the app a full copy of Tawsilty. Nothing in the listing, screenshots, seed data or store photos may show Tawsilty's name, logo or pictures. | Apple 4.1, 5.2; Play impersonation | 📝 S6 |
| R14 | Both | **Private photos served as public files** (second review, 2026-12-02). Prescriptions, complaint and support-chat photos sit in `/uploads/requests/`, which nginx serves to anyone with the link and caches for 30 days; orphaned uploads are never deleted. The policy says a prescription goes only to the chosen pharmacy. | Apple 5.1.1; Play User Data | ✅ S8 a: signed links only to the customer, that pharmacy and admins; no public path; unattached uploads deleted after a day |
| R15 | Both | **Deletion leaves published words and no retention periods.** A deleted customer's review text stays published; the pages give no retention period; drivers and partners are promised deletion by email, but admins can only disable them. | Apple account deletion; Play account deletion | ✅ S8 b: review text blanked on deletion; the retention table kept by the server; admins delete staff accounts. ⚠️ The emailed requests are handled by hand within 7 days |
| R16 | App Store | **Marketing pushes without an opt-in.** Campaigns and coupon reminders follow the general switch, on by default. | 4.5.4 | ✅ S8 c: "العروض والخصومات", off until the customer turns it on |
| R17 | Both | **The driver's position is read off shift.** The offers request runs across the driver area every 30 seconds and reads the location even off shift. Google's precise-location declaration opens December 2026 (the Android 17 location-button rule does not apply while the app targets Android 16). | Apple location; Play minimum scope | ✅ S8 d (📝 fill the precise-location declaration if the console shows it) |
| R18 | Both | **Policy details.** iPhones draw Apple Maps, not Google's; the data list misses search words, wallet and rewards activity, reviews and reports, and that crash reports can be linked to an account. | 5.1.1(i); Data safety | ✅ S8 e |
| R19 | Both | **Prescriptions without a check.** A "روشتة" request can go as text alone and be priced; Play bans helping sell prescription drugs without a prescription. The organization-account rule (R3) applies on Play too: health apps, and its Health declaration lists pharmacy services. [Owner] Kept as an accepted risk. | Play prescription drugs, account types; Apple 1.4.3, 5.1.1(ix) | ✅ S8 f: a prescription needs its photo, the pharmacy confirms it checked it. ⚠️ The account type is an accepted risk |
| R20 | Both | **Moderation extras.** No user-facing block and no word filter before a review or a store reply is published. | Apple 1.2; Play UGC | ✅ S8 g: "حظر" a reviewer; the word filter on reviews and replies |
| R13 | Both | **The update screen.** If `latestBuild` or `minBuild` is above the reviewed build, the reviewer sees an update prompt that leads nowhere. | 2.1 | 📝 S7 |

Low risk, and why:
- **Payments:** cash on delivery only; the wallet holds only invite credit, admin additions and refunds, with no top-up (contract §8.15). These are physical goods and services, so in-app purchase does not apply (3.1.3(e)). Play's financial features is a separate question: see §4.2.
- **Location in the background:** none. Customers use it on the map picker and drivers on الشغل, both only while the app is open. No Play background-location declaration, no foreground-service video. **Changes with live tracking (2026-12-14): see §7.**
- **Google and Apple sign-in:** built but hidden. If Google is ever shown, Apple's must be too (4.8). The `applesignin` entitlement while hidden is harmless.
- **Guest browsing:** guests browse and sign in at checkout, which is what 5.1.1 wants.
- **Account deletion in the app:** customers have حذف الحساب (password, then the account goes at once). Driver and partner accounts are made by the company, not signed up for in the app; say so in the review notes.
- **Export compliance:** `ITSAppUsesNonExemptEncryption = NO` ✅.
- **Target API, SDK:** Expo SDK 58 targets Android 16 (API 36) ✅. iOS uploads must be built with Xcode 26 / the iOS 26 SDK (since 2026-04-28) ⚠️: print `xcodebuild -version` in the iOS workflow.
- **iPad:** `supportsTablet: false`, so iPhone screenshots only. Reviewers sometimes test on an iPad in compatibility mode: open the app once on an iPad simulator.
- **App Transport Security:** the config allows plain `http` (`NSAllowsArbitraryLoads`, Expo's default, needed for a local API in development). The release talks only to `https://api.wassal.team`; Apple no longer asks to justify this, so it stays ⚠️ only.

## 3. What the build asks for (introspect, after S1)

iOS `Info.plist`:

| Key | Before S1 | Now |
|---|---|---|
| `NSLocationWhenInUseUsageDescription` | Arabic only, the map picker only | Names both uses (the delivery point on the map; for drivers, how far each order's store is, nearest first), Arabic and English |
| `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSLocationAlwaysUsageDescription` | Default text, unused | Removed |
| `NSLocationTemporaryUsageDescriptionDictionary` | Default text, unused | Removed |
| `UIBackgroundModes` | None | `location` only, for live tracking (T3, 2026-12-14). expo-task-manager's `fetch` is dropped by `plugins/without-background-fetch.js`. `NSLocationWhenInUseUsageDescription` now also names showing the driver to the customer during a delivery, with the screen locked |
| `NSPhotoLibraryUsageDescription` | Default | Profile photo, pharmacy, complaints, support chat; Arabic and English |
| `NSCameraUsageDescription` | Default | Profile photo, pharmacy, complaints; Arabic and English |
| `NSMicrophoneUsageDescription` | Default, unused (images only) | Removed |
| `NSMotionUsageDescription` | Default, unused | Removed |
| `NSFaceIDUsageDescription` | Default, unused | Removed |

Android permissions now: `INTERNET`, `VIBRATE`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `READ_EXTERNAL_STORAGE`; `RECORD_AUDIO`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW` and `ACCESS_BACKGROUND_LOCATION` are removed (`tools:node="remove"`). Re-check the release AAB's merged manifest on the first upload (notifications, wake lock, boot and the like come from libraries). Since live tracking (T3, 2026-12-14): `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION` are added (expo-location's foreground service, `foregroundServiceType="location"`); `ACCESS_BACKGROUND_LOCATION` stays removed. Play's foreground-service declaration: §7.

## 4. Store console answers (from the code)

### 4.1 Data collected (Play Data safety, Apple App Privacy)

Nothing is used for tracking or ads, and nothing is sold. No ads SDK, no analytics SDK. Everything goes over HTTPS. Users can delete their account in the app and on the web page (S2).

| Data | Why | Required? |
|---|---|---|
| Name, phone, email | Account, sign-in, codes by email | Required |
| Delivery addresses and their map point | Delivery | Required to order |
| Precise location (map picker, while in use) | Pick the delivery point | Optional |
| Drivers' location (while الشغل is open, and during a delivery also with the screen locked) | The distance to each offer (that spot is never stored); the customer's live map, with the last known spot stored (§7) | Asked before the driver's home |
| Messages to the assistant (مساعد وصّل) | Answered through the AI provider (Xiaomi MiMo); the server keeps only the daily count | Optional |
| Photos (profile, pharmacy requests, complaints, support chat) | App functionality | Optional |
| **Health info:** prescription photos and pharmacy requests | Send the request to the pharmacy | Optional (pharmacy only) |
| Messages (support chat, complaints, suggestions) and reviews | Support, store ratings | Optional |
| Purchase history (orders) | App functionality | Required to order |
| Search history: the words searched in the app | The popular searches list; the server keeps only the words, without the account, 30 days (Apple: "Search History", App Functionality, not linked). Recent searches stay on the phone | Automatic when searching |
| App activity: the days the app is opened, the app build and platform | Reports, the update check | Automatic |
| Device IDs: the push token | Notifications | Optional |
| Diagnostics: crash reports (تقارير الأعطال) | Fixing crashes | Automatic |

Service providers (not "sharing"): Expo's push service with Google FCM and Apple APNs, Gmail SMTP for codes, Google Maps, Xiaomi MiMo for the assistant. The stores (partners) and drivers see what an order needs: name, phone and address.

### 4.2 Play App content

| Declaration | Answer |
|---|---|
| Privacy policy | `https://wassal.team/privacy` (S2) |
| App access | Restricted: the three review accounts with phone and password, in English (S6) |
| Ads | No |
| Content rating (IARC) | Shopping / food delivery; users can interact (reviews, support chat): yes; shares location: no |
| Target audience | 18+ |
| Data safety | §4.1 |
| Account deletion | Yes: in the app, and `https://wassal.team/delete-account` |
| Financial features | Purchase agreements › "Rewards, points, frequent flier miles, and other incentives" (نقاطي, invite rewards, coupons). Nothing else: no payments in the app, no loans, and the wallet holds only credit for orders (no top-up, no withdrawal) |
| **Health apps** | Pharmacy services (prescription requests sent to pharmacies) |
| Government, news | No |
| Advertising ID | Not used; check the release manifest has no `AD_ID` |

### 4.3 App Store Connect

- App Privacy: §4.1, tracking = no, so no tracking prompt.
- Age rating questionnaire (13+/16+/18+ levels): user-generated content yes, medical info: the pharmacy is a service, not advice.
- Support URL `https://wassal.team/support`, privacy URL `https://wassal.team/privacy`.
- EU trader status: declare it, or leave the EU out of Availability (Egypt and the region).
- Screenshots: the 6.9-inch iPhone set; nothing that looks like Android (2.3.10).

### 4.4 Review notes (English, both stores)

Draft for S6, finished there with the accounts:
- What the app is: food, grocery and pharmacy delivery in Egypt; cash on delivery only, no online payment.
- Pharmacy: Wassal does not sell or dispense medicine. Licensed pharmacies on the platform receive the customer's prescription photo, price it and prepare the order under their own responsibility; Wassal only delivers. No medical advice is given in the app.
- Three kinds of account in one app. Customers sign up in the app. Drivers and store partners are made by the company in its dashboard, so they have no sign-up and no in-app deletion; their accounts are closed by the company.
- Customer account deletion: حسابي (Account) › حذف الحساب (Delete account).
- English: حسابي › Language › English.
- Location, only while the app is open, never in the background: customers pick a delivery point on the map; drivers see how far each offered order's store is from them, nearest first. The driver's home asks for it first, because offers are matched to where the driver is.
- The accounts (phone and password) and which stores are open around the clock for the review.

## 5. During the review

- Don't deploy, reset the database or change the version policy while a review is open. Apple takes about 1 to 2 days; Google's first review up to a week.
- The API stays up with valid HTTPS; nothing blocks visitors from the US or EU.
- The builds use `https://api.wassal.team/v1`.

## 6. After the first AAB upload: Google Play's signing SHA-1 for the map (owner, 2026-12-05)

Google Play re-signs the app with its own key (Play App Signing) before people download it. The Android Maps key (`wassal-android`, Google Cloud project `wassal-app-7c8f7`) only accepts apps whose SHA-1 it lists, and today it lists only our upload key (`54:2D:5A:15:A3:3B:3B:05:DA:EE:7E:34:52:E5:4F:84:95:DB:5A:85`). So the APKs we build show the map, but **the version from Google Play shows a blank map until Google's SHA-1 is added**.

1. Play Console › the app › Test and release › App integrity › App signing: copy the SHA-1 under **App signing key certificate** (not "Upload key certificate", which is ours).
2. Google Cloud (account applamha3@gmail.com) › APIs & Services › Credentials › `wassal-android` › Android apps › Add: package `com.bittech.wassal` and that SHA-1. Keep the upload key's row. Save.
3. Test: install the app from Google Play (internal testing is enough) and open the map picker (حسابي › عناويني › add an address). The map must draw, not stay grey.

The owner will run the test once Google accepts the app. iPhone and the dashboard are not affected: their keys check the bundle ID and the site, not a signature.

## 7. Live tracking: what the stores must be told (owner, 2026-12-14)

Live tracking (contract §8.8, §10, phases T1–T5) changes the location answers above. **The build that carries T3 must not be sent for review before these are done**, or it is rejected for a mismatch between the app and its declarations.

What the app does now: from "خارج للتوصيل" until the order is handed over, the driver's phone sends where he is every 10 s (or 50 m), also with the screen locked, and his customer sees him on a map. It runs on the **while-in-use** permission (started while the app is open): still no "Always" and no `ACCESS_BACKGROUND_LOCATION`. Android shows a fixed notification while it runs; iPhone shows the blue location pill. The server keeps the live spot in memory and saves only the driver's **last known spot** (one value, overwritten) for the company's admins.

**Google Play**

1. **App content › Foreground service permissions** (new for this build): declare the `location` type. Task: "Shares the delivery driver's location with the customer while an order is out for delivery. It starts when the driver taps 'Out for delivery' and stops when the order is delivered." User impact if deferred: "The customer's live map would stop while the driver's screen is off." **A video link is required** (YouTube, unlisted is fine): the driver taps خارج للتوصيل, the notification appears, the screen is locked, and the customer's map moves.
2. **Data safety:** Location › **Precise location** › collected, **not** ephemeral any more (the last known spot is stored), required for drivers, optional for customers; purpose **App functionality**. Leave "shared" off: the spot goes only to that order's customer, as part of the service the driver is using (Play's "transfers the user expects" exemption). Fix the current listing too: it now reads "No data collected" while also listing shared data, which contradicts itself.
3. **Content rating (IARC):** "Shares the user's physical location with other users" changes from No to **Yes** (the driver's spot is shown to his customer). Re-submit the questionnaire.

**App Store Connect**

1. **App Privacy:** Location › **Precise Location**: collected, **linked to the user** (the driver's account), purpose App Functionality, not tracking.
2. **The build:** `UIBackgroundModes` gains `location`; `NSLocationWhenInUseUsageDescription` names the new use in Arabic and English (T3). Guideline 2.5.4: background location is allowed only for its purpose, which is why it runs only during a delivery and stops on its own.
3. **Review notes** (replaces the location line in §4.4): "Location: customers pick a delivery point on the map while the app is open. Drivers: the app shows how far each offered order's store is, and while an order is out for delivery it shares the driver's location with that order's customer, also when the screen is locked (the blue location indicator shows), until the order is delivered. It uses the While Using permission only. To see it: sign in as the driver, accept the review order, tap At the store, then Out for delivery; sign in as the customer on a second phone to watch the map."

Then: the new build by the owner's build rule (APK to test first, the AAB after the owner confirms, the IPA once it can be signed), with these answers filled in before **Send for review**.

## Sources

- Apple: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [5.1.1 account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion), [Offering account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app), [5.1.1 purpose strings](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-purpose-strings), [SDK minimums](https://developer.apple.com/news/upcoming-requirements/), [Expo: minimum SDK 26](https://expo.dev/blog/app-store-connect-minimum-sdk-26), [Expo: privacy manifests](https://docs.expo.dev/guides/apple-privacy/)
- Apple forums (anecdotal): [pharmacy app rejected](https://developer.apple.com/forums/thread/772599), [5.1.1(ix)](https://developer.apple.com/forums/thread/750018), [1.2 user content](https://developer.apple.com/forums/thread/807358), [OTP and demo login](https://developer.apple.com/forums/thread/750326), [forced sign-up](https://developer.apple.com/forums/thread/759910), [4.3 spam](https://developer.apple.com/forums/thread/774834)
- Google Play: [testing rule for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465), [target API level](https://support.google.com/googleplay/android-developer/answer/11926878), [background location](https://support.google.com/googleplay/android-developer/answer/9799150), [foreground service types](https://support.google.com/googleplay/android-developer/answer/13392821), [app access credentials](https://support.google.com/googleplay/android-developer/answer/15748846), [health apps](https://support.google.com/googleplay/android-developer/answer/13996823), [user-generated content](https://support.google.com/googleplay/android-developer/answer/9876937), [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111)
- Round-ups (secondhand): [CatDoes 2026](https://catdoes.com/blog/app-store-rejection-reasons), [QAwerk 2026](https://qawerk.com/blog/google-play-rejection-reasons/)
