# Tawsela (توصيلة): project contract

This is the single source of truth for what Tawsela is, what it does and how it is built.

**Rules for this file**

1. Anything new (a feature, screen, endpoint, table, rule or tool) is added here **before** it is built, or in the same commit.
2. If the code and this file disagree, this file wins. Either fix the code, or change this file on purpose in the same commit.
3. Removing or changing an agreed item means editing it here and adding a line to the [change log](#17-change-log).
4. **Tawsilty is the reference for flows and rules.** The flows and the rules follow the Tawsilty (توصيلتي) apps by ZTechX. The mobile app's look follows the lamha demo (§6). We do not invent features. The only additions are the ones the client asked for (tagged [Client]).
5. Source tags used below:
   - **[Tawsilty]**: seen in the real Tawsilty app (screenshots in `.impeccable/phone/`, git-ignored because they show personal data)
   - **[Client]**: asked for by the client on WhatsApp (22–23 Nov 2026)
   - **[Demo]**: built in `apps/demo`, simulated on the device
   - **[Open]**: not decided yet; decide before building it
   - **[Needed]**: not seen in Tawsilty and not asked for, but required so the admin can run a feature that is (dashboard only)

---

## Contents

1. [Product](#1-product)
2. [Users and roles](#2-users-and-roles)
3. [Platforms and repository](#3-platforms-and-repository)
4. [Tech stack](#4-tech-stack)
5. [Working rules](#5-working-rules)
6. [Brand and design](#6-brand-and-design)
7. [Language, numbers and formats](#7-language-numbers-and-formats)
8. [Features: customer](#8-features-customer)
9. [Features: partner (store)](#9-features-partner-store)
10. [Features: driver](#10-features-driver)
11. [Features: admin dashboard](#11-features-admin-dashboard)
12. [Data model](#12-data-model)
13. [API](#13-api)
14. [Non-functional requirements](#14-non-functional-requirements)
15. [Open decisions and out of scope](#15-open-decisions-and-out-of-scope)
16. [Reference material](#16-reference-material)
17. [Change log](#17-change-log)

---

## 1. Product

**Tawsela (توصيلة)** is a delivery app for Egypt: order from restaurants, dessert shops, supermarkets and pharmacies, or ask a driver to deliver anything. It is a full copy of **Tawsilty (توصيلتي)** by ZTechX (Play Store: `com.ztechx.TawsiltyEgypt`, and the partners app "شركاء توصيلتي"), plus the client's changes.

- Market: Egypt. Currency is EGP (`ج.م`). Arabic first.
- Verticals on the home screen [Tawsilty]: المطاعم (restaurants), حلويات و desserts, اطلب دليفري (send anything, tagged "سريع"), صيدليات (pharmacies). Supermarkets ("مارت") are reached from a banner [Client].
- Stores are called **موردين** (suppliers) and drivers **مندوبين** / **كابتن** in Tawsilty's own words; the UI keeps those words.

### 1.1 Module map

Every feature module of the product. Each one is detailed in the section shown and built in the phase shown (`docs/phases.md`).

**Mobile app: customer**

| # | Module | What it covers | § | Source | Phase |
|---|---|---|---|---|---|
| C1 | Sign-up and sign-in | Phone and email, 4-digit code by email (no SMS), personal details with invite code, phone + password sign-in, forgot password by email code | 8.1 | Tawsilty, Owner | 1 |
| C2 | Home | Address header, rotating search, vertical tiles, invite card | 8.2 | Tawsilty, Client | 5 |
| C3 | Store lists | Per-vertical lists, cuisine circles, filter chips, sort and rating sheets, closed and empty states, order again | 8.3 | Tawsilty, Client | 6 |
| C4 | Search | Tabs all / restaurants / other stores, results | 8.13 | Tawsilty | 6 |
| C5 | Store page and products | Cover, info row, categories, product grid or list, product sheet, minimum-order bar, favourite | 8.4, 8.5 | Tawsilty, Client | 7 |
| C6 | Addresses and map | Saved addresses, map picker, address form, delivery-zone check | 8.9 | Tawsilty | 8 |
| C7 | Cart | Lines, upsell, note, payment summary, pickup where allowed | 8.6 | Tawsilty, Client | 10 |
| C8 | Checkout and payment | Address, now or scheduled slot, wallet toggle, cash on delivery only (e-wallet and card excluded for now), coupon code, place order (no service fee, owner 2026-11-25); location confirm on the map | 8.7 | Tawsilty, Client | 11 |
| C9 | Orders | Orders list, order status (live tracking while جارية التوصيل, §8.8), delivered details view, reorder | 8.8 | Tawsilty, Client | 14 |
| C10 | Ratings | Stars, good/bad suggestion chips, written reason | 8.8 | Client | 15 |
| C11 | Support | Order problem → ticket, suggestion, complaint (general or past order), contact us | 8.8, 8.14 | Tawsilty, Client | 15 |
| C12 | Notifications | Notification list, push, notification settings (no SMS toggle, since no SMS is sent) | 8.14 | Tawsilty | 16 |
| C13 | Wallet | Balance, additions and deductions, pay with wallet (e-wallet top-up excluded for now) | 8.15 | Tawsilty | 17 |
| C14 | Points | Balance, progress to redeem, earned and spent, redeem | 8.16 | Tawsilty | 18 |
| C15 | Invite friends | Code, share, rewards and their limits, friends list | 8.17 | Tawsilty | 19 |
| C16 | Offers and coupons | Offer banners, mart banner, offer tiles, coupons, offers by coupon | 8.2, 8.10 | Client | 20 |
| C17 | Lucky wheel | **Excluded for now** (owner, 2026-11-23). One spin a day, prizes | 8.2 | Client | 21 |
| C18 | Pharmacy | Prescription and product-photo requests, choose a pharmacy, pharmacy list | 8.11 | Tawsilty, Client | 22 |
| C19 | Send anything | A normal store with a 1 ج.م "اطلب دليفري" product; the need goes in the note | 8.12 | Tawsilty | 23 |
| C20 | Favourites | Favourite stores | 8.14 | Tawsilty | 7 |
| C21 | Account and profile | Account screen, profile, language, about, terms, privacy, share app, delete account, sign out | 8.14 | Tawsilty, Client | 1 |
| C22 | Help and live chat | المساعدة: live chat with the team (photos, an attached order), complaint and suggestion, أسئلة بتتكرر, contact numbers | 8.14 | Demo (#15), Owner | L12 |

**Mobile app: partner (store)**

| # | Module | What it covers | § | Source | Phase |
|---|---|---|---|---|---|
| P1 | Sign-in | Phone + password generated by the admin; no sign-up; reset by the admin | 2, 9 | Tawsilty, Client | 1 |
| P2 | Orders | New orders list, accept/reject popup with payment method, order details with call, money breakdown and "استلم من المندوب", "تم التجهيز", طلباتى by status | 9 | Tawsilty, Client | 12 |
| P3 | Products | Search, category tabs, availability toggle per product | 9 | Tawsilty | 12 |
| P4 | Notifications | Notification list and push | 9 | Tawsilty | 16 |
| P5 | Account | Profile, orders-made count (no bell toggle), sign out | 9 | Tawsilty, Client | 12 |
| P6 | Reports | Daily totals | 9 | Demo, Open | 25 |

**Mobile app: driver**

| # | Module | What it covers | § | Source | Phase |
|---|---|---|---|---|---|
| D1 | Sign-in | Phone + password generated by the admin; no sign-up; reset by the admin | 2, 10 | Client | 1 |
| D2 | Shifts | Scheduled shifts, start unlocks 30 min before, end, extend | 10 | Client | 13 |
| D3 | Offers and dispatch | Incoming offer, accept or skip, skip warning and temporary suspension | 10 | Client | 13 |
| D4 | Active delivery | Store and customer details, items, money to pay and collect, steps to delivered | 10 | Client | 13 |
| D5 | Order history | Date range, totals, complaint per order (replaces earnings) | 10 | Client | 24 |
| D6 | Fines and deductions | Each deduction with amount, reason, date and order | 10 | Client | 24 |
| D7 | Notifications | Notification list and push | 10 | Client | 16 |
| D8 | Account | Profile, documents, sign out | 10 | Demo | 13 |

**Mobile app: admin** (§11.2)

| # | Module | What it covers | § | Source | Phase |
|---|---|---|---|---|---|
| M1 | Sign-in | Admin phone + password; lands on accounts | 2 | Client | 1 |
| M2 | Accounts | List and search partner and driver accounts; create (password shown once, copy, share), reset password, disable | 11.2 | Client | 4, 13 |
| M3 | Support inbox | الدعم: the customers' chats, open or closed, answer, close or reopen | 11.2 | Demo (#15), Owner | L12 |

**Shared across the mobile app**

| # | Module | What it covers | Phase |
|---|---|---|---|
| S1 | App shell | Role-based tabs after sign-in (customer, partner, driver, admin), splash, theme tokens, Noto Sans Arabic font (lamha, §6) | 0, L0 |
| S2 | Language | Arabic RTL default, English LTR, formatters | 0, 9 |
| S3 | Live updates | socket.io for order status and driver location | 12 |
| S4 | Push | Push tokens and delivery | 16 |

**Web dashboard: partner area** (`/partner`, §11.1). Same powers as the partner's mobile modules P2–P6.

| # | Module | What it covers | Source | Phase |
|---|---|---|---|---|
| W1 | Sign-in | The admin-generated phone + password; lands on `/partner` | Client | 3 |
| W2 | Orders | Live incoming orders, accept, prepare, ready, details, previous orders | Client | 12 |
| W3 | Products | Categories, products, prices, images, availability | Client | 12 |
| W4 | Store | Hours, open/closed now, cover (§11.1) | Client | 12 |
| W5 | Reports | The store's sales and orders | Client | 25 |

**Web dashboard: admin area** (sidebar groups as in the Tawsilty admin, §11)

| # | Group | Module | What it covers | Source | Phase |
|---|---|---|---|---|---|
| A1 | الرئيسية | Overview | Today's orders, sales, active drivers, open complaints | Tawsilty | 25 |
| A2 | الطلبات | Orders | Table with status tabs (قيد المراجعة, قيد التجهيز, جارية التوصيل, …), flags (بدون كابتن, عميل, ملاحظات), assign driver, notify, edit, details and timeline | Tawsilty | 11–14 |
| A3 | العملاء | Customers | List, profile, orders, block | Tawsilty | 15 |
| A4 | العملاء | Complaints and suggestions | الشكاوى والاقتراحات, order-problem tickets, replies | Tawsilty, Client | 15 |
| A5 | العملاء | Wallet and points adjustments | Add or deduct with a reason | Needed | 17–18 |
| A6 | الموردين | Stores | Store details, type, product layout, pickup allowed, fees, minimum order, hours, cover, open/closed; **generate the partner account** (password shown once), reset password, disable | Tawsilty, Client | 4 |
| A7 | المندوبين | Drivers | **Generate the driver account** (password shown once), reset password, disable; documents, live status | Tawsilty, Client | 13 |
| A8 | المندوبين | Shifts and rules | Shift schedules, unlock time, skip warning and suspension rules, extend time | Client | 13 |
| A9 | المندوبين | Fines | Add a fine with a reason; driver sees it | Client | 24 |
| A10 | المنتجات والكتالوج | Store products | Products per store, categories, images, prices | Tawsilty | 4 |
| A11 | المنتجات والكتالوج | Inactive products | منتجات غير فعالة: switched-off products | Tawsilty | 4 |
| A12 | المنتجات والكتالوج | Home tiles, sections and cuisines | Vertical tiles (order, image, badge), coloured store sections (title, picture, colours, stores; L1 #2), cuisine circles | Client, Demo | 4, L1 |
| A13 | التسويق والعروض | Interactive notifications | الإشعارات التفاعلية: push campaigns | Tawsilty | 16 |
| A14 | التسويق والعروض | Banners | Offer banners, the mart banner and its target store | Client | 20 |
| A15 | التسويق والعروض | Coupons and offers | Coupons, exclusive offers, delivery offers | Client | 20 |
| A16 | التسويق والعروض | Lucky wheel | Prizes and their odds | Client | 21 |
| A17 | التسويق والعروض | Invite rewards | Reward amounts, limits, monthly cap | Needed | 19 |
| A18 | التقارير | Reports | Sales, orders, stores, drivers | Tawsilty | 25 |
| A19 | الإعدادات | Zones and delivery fees | Delivery areas, fee rules | Needed | 8, 11 |
| A20 | الإعدادات | Service hours | When the service is open (the "الخدمة مغلقة" toast) | Needed | 10 |
| A21 | الإعدادات | Points rules | Earn rate, value, minimum to redeem | Needed | 18 |
| A22 | الإعدادات | App content | About text, terms, privacy, contact numbers, WhatsApp, social links | Needed | 15 |
| A23 | الإعدادات | Admins | Admin accounts and sign-in | Needed | 3 |
| A24 | العملاء | المحادثات | The live support chats, العملاء and المناديب tabs (B1): answer in words or photos, close or reopen, see an attached order | Demo (#15), Owner | L12, B1 |
| A25 | الإعدادات | الأسئلة المتكررة | The app's أسئلة بتتكرر: add, edit, show or hide, order, delete | Demo (#15), Owner | L12 |

---

## 2. Users and roles

| Role | Who | Where | Can |
|---|---|---|---|
| **Customer** | Signs up with their phone | Mobile app | Browse, order, track, rate, complain, wallet, points, invite friends |
| **Partner** | A restaurant or store (مورد). Account generated by an admin, no sign-up | Same mobile app **and** the partner area of the web dashboard (`/partner`) | Handle incoming orders, manage products and availability, see past orders, reports and notifications |
| **Driver** | A delivery driver (مندوب). Account generated by an admin, no sign-up | Same mobile app | Work shifts, accept or skip offers, pick up and deliver, see order history and fines |
| **Admin** | Tawsela team | Web dashboard (admin area), and the mobile app for accounts | Everything in §11 on the web. In the mobile app: create partner and driver accounts, reset their passwords, disable them (§11.2) |

Rules:

- **One mobile build holds all four roles**: customer, partner, driver and admin (decided 2026-11-23). After sign-in, the account's role picks the screens and the tab bar.
- One account has one role.
- Tawsilty publishes the partner side as a separate store listing. Tawsela ships one app instead, on the client's request.
- **Partner and driver accounts are generated by an admin** (decided 2026-11-23) [Client]:
  - The admin creates the account from the dashboard (A6 stores, A7 drivers) or from the mobile app (M2) with the person's name and phone. The system generates the password and shows it once, so the admin can hand the credentials over.
  - Partners and drivers sign in with those credentials (phone + password) in the mobile app; partners can also sign in to the web dashboard's partner area.
  - The admin can reset the password (a new one is generated and shown once) and disable the account. There is no self sign-up and no self-service "forgot password" for these roles; a forgotten password is reset by the admin.
- **One web dashboard, two areas** (decided 2026-11-23) [Client]: `apps/web` serves the admin area and the partner area (`/partner`). The signed-in account's role decides which area opens; a partner only ever sees their own store's data.
- **Staff permissions** (A1, item 19, owner 2026-12-15, like capellastore): there are no admin sub-roles. Each admin account has its own set of permission keys (`area.action`, e.g. `orders.read`, `orders.cancel`), ticked per account in الإعدادات › حسابات الإدارة › الصلاحيات. A key brings what it needs (changing a thing needs seeing it). **One owner account** (`users.is_owner`; the first admin) always has every key, and nobody changes it from the dashboard (no reset, disable or permissions). A new admin account starts with no keys. A change works on the account's next call; nobody is signed out. Partners, drivers and customers are not affected.

---

## 3. Platforms and repository

- **Mobile** for customers, partners and drivers: phone layout, portrait.
- **Web dashboard** for admins and partners: desktop, Arabic RTL.
- One pnpm + Turborepo monorepo: `github.com/ahmedgamalalzatary/lamha-app` (public).

| Path | Package | Purpose | Dev port |
|---|---|---|---|
| `apps/web` | `@tawsela/web` | Web dashboard: the admin area and the partner area (`/partner`). Next.js 16 + Tailwind 4 | 3000 |
| `apps/demo` | `@tawsela/demo` | The clickable web demo (reference for flows the client already approved) | 3002 |
| `apps/mobile` | `@tawsela/mobile` | The real app: Expo SDK 58 + Expo Router, iOS and Android (its web build is only for screenshots) | 3001 |
| `apps/api` | `@tawsela/api` | The backend: NestJS 12, MySQL through Drizzle | 4000 (tests 4001) |
| `packages/shared` | `@tawsela/shared` | Enums, labels, API types and formatters used by all apps. Built to `dist/` first | |
| `packages/tsconfig` | `@tawsela/tsconfig` | Shared TypeScript configs | |
| `docs/` | | This contract and the phases | |

---

## 4. Tech stack

The same setup as the owner's Maqar project, so both are run the same way.

| Area | Choice |
|---|---|
| Package manager | pnpm 12 (pinned in the root `package.json`) |
| Monorepo tasks | Turborepo 2: `dev`, `build`, `lint`, `typecheck`, `test`, `test:e2e` |
| Language | TypeScript, strict. Node 22 or newer |
| Mobile | Expo SDK 58, Expo Router (`src/app` holds routes only), React Native 0.88, React 19.3, React Compiler, typed routes. Packages installed with `npx expo install` |
| Mobile libraries | `@tanstack/react-query`, `zustand` + AsyncStorage, `expo-secure-store` (tokens), `expo-image`, `react-native-maps` (Google Maps, as Tawsilty), `expo-location`, `expo-notifications`, `expo-image-picker` (pharmacy photos), `expo-haptics`, `react-native-svg`, `lucide-react-native`, Reanimated + Gesture Handler |
| Dashboard | Next.js 16 (App Router), Tailwind 4, React Query |
| API | NestJS 12 (ESM) with `@nestjs/config`, `@nestjs/swagger`, `class-validator`, JWT + passport, argon2, throttler, helmet, `@nestjs/schedule` (shifts, timers), `@nestjs/websockets` + socket.io (live orders and driver location), `sharp`, `nodemailer` (sign-in codes by Gmail SMTP), `nestjs-pino`, `date-fns` + `@date-fns/tz` (Africa/Cairo) |
| Database | MySQL 8, Drizzle ORM, `drizzle-kit` migrations |
| Database durability | [Owner, 2026-12-03] `innodb_flush_log_at_trx_commit=1` (MySQL's default): every commit is on disk before the API answers, so a placed order or a wallet move survives a power cut or a hard reset of the server. While the app is in beta it stays at 1, until load needs `=2` (one disk write a second: faster writes, but up to about a second of answered writes lost on a power cut; a MySQL crash alone loses nothing). The load test of 2026-12-03 showed the disk is not the limit yet. Changing it is the owner's decision |
| Tests | API: vitest (`test/unit`, `test/e2e` with supertest against `tawsela_test`). Mobile: Jest + `jest-expo` + React Native Testing Library. Dashboard and shared: vitest. In every app `test` runs `test/unit` (no database, every core) and `test:e2e` runs `test/e2e` (the real API on the app's test database, one file at a time) |
| Lint | API and shared: oxlint. Mobile: ESLint 9 + `eslint-config-expo`. Dashboard: ESLint 9 + `eslint-config-next` |
| Production | Docker Compose on a server (see §15.1 #6), nginx with Let's Encrypt in front |

---

## 5. Working rules

- Commit straight to `main`. Commit and push only when asked.
- Commit messages: a short imperative subject and a body that says what and why.
- `pnpm build lint typecheck test` must pass before pushing.
- **One `.env` at the repo root** is used by every app. Tests use the root `.env.test`. Both are git-ignored; `.env.example` lists every variable.
- **Test first, only where it matters:** business rules (order states, shift and skip rules, fees, wallet, points, coupons), guards, formatters, and each screen's main flow. Not plumbing.
- **Code layout.** API: `src/modules/<feature>/`, plus `src/core` and `src/common`. Mobile: `src/features/<feature>/` (`api/`, `hooks/`, `components/`, `screens/`), `src/core`, `src/components`, and `src/app` for routes only. Dashboard: `src/app` routes and the same feature folders as mobile. API modules put request DTOs in `dto/` and module guards in `guards/`. Shared source lives in `packages/shared/src/` and its unit tests in `packages/shared/test/unit/`.
- Database changes only through Drizzle migrations.
- The phone screenshots and the client's WhatsApp export never go into git.
- `.env` holds only secrets and values that change between machines. Fixed rules (OTP, token lifetimes, rate limits) live in `packages/shared/src/constants.ts`.

### 5.1 App identity, builds and signing

- **Identity in one place:** `apps/mobile/app.config.ts`, the `IDENTITY` block (name, Arabic name, slug, scheme, package/bundle ID, brand colour). Every value is a placeholder until the client decides (§15.1 #8). The ID can never change once the app is on a store.
- **Version:** `VERSION` in the same file, raised for each store release. The **build number** is the commit count on `main`, set by CI (`APP_BUILD_NUMBER`), so every upload is higher than the last.
- **Builds run only when started by hand** (GitHub Actions, `workflow_dispatch`). A push never builds.

| Workflow | Output | Notes |
|---|---|---|
| Android APK (`android-apk.yml`) | `tawsela-<n>.apk`, signed | For phones. The API URL comes from the `api_url` input, else the `EXPO_PUBLIC_API_URL` repo variable, else the emulator's local address |
| Android AAB (`android-aab.yml`) | `tawsela-<n>.aab`, signed | For Google Play. Refuses to build without an `https` production API URL |
| iOS archive (`ios-archive.yml`) | `.xcarchive` + unsigned `.ipa` | Signed later by whoever owns the Apple Developer account |

- **Android signing:** our own upload key (RSA 4096, alias `upload`), generated on 2026-11-23 into the git-ignored `keys/` folder (`upload.jks` + `upload.properties` with the passwords). Back that folder up outside the repo. Upload certificate SHA-256: `5F:A8:16:3C:0A:24:24:E9:23:F5:38:05:54:B6:72:2E:D9:92:33:71:E9:64:09:0F:19:4A:B3:0B:87:BC:CF:05`.
- On GitHub the key lives only in repo secrets: `ANDROID_UPLOAD_KEYSTORE_BASE64` (the `.jks` as base64), `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`. The config plugin `apps/mobile/plugins/with-release-signing.js` signs release builds from those values; without them a local release build falls back to the debug key.
- `android/` and `ios/` are generated by `expo prebuild` and never committed or edited by hand.

---

## 6. Brand and design

**The mobile app looks like the lamha demo** (`apps/demo`'s customer and rider screens; owner, 2026-11-28, after the client said the demo looks far better than the APK). Brand [Owner, 2026-11-26]: the app is **وصّل** (English **Wassal**), its logo is in `docs/brand/` ([Owner, 2026-12-03] the real logo, `logo.png`: وصّل, Wassal, the mark and "من الأبلكيشن لحد بابك", in orange and amber on white since [Owner, 2026-12-07]; the one image for the app icon, the Android adaptive icon, the splash (on white), the sign-in screens and the dashboard's sign-in and favicon; the dashboard's small square mark is the logo's own و), and the logo's orange takes lamha's pen role in place of lamha's orange `#F55905`. The web dashboard keeps its current look. Reference shots: `.impeccable/lamha/` (git-ignored). The tokens live in `apps/mobile/src/core/theme.ts`.

### 6.1 Colours [Demo]

| Token | Value | Used for |
|---|---|---|
| `primary` (pen) | `#D04702`; `primary-700` `#A63902`, `primary-900` `#802C01` | Buttons, active tab and its ink line, links, stepper signs |
| `primary-100` / `primary-50` | `#FADCCB` / `#FDF0E8` | Secondary buttons, icon tiles, empty-state tile, segmented track, photo placeholder |
| `header` | `#D04702` → `#DB6226` | Home header, top to bottom |
| `paper` / `page` | `#F5F5F5` | The page behind cards |
| `sheet` | `#FFFFFF` | Cards, receipts, sheets, tab bar |
| `ink` / `ink-2` / `ink-3` | `#262626` / `#6B6B6B` / `#767675` | Text, secondary text, captions and grey icons |
| `line` (rule) | `#E5E5E5` | Hairlines, borders, perforations, the off switch |
| `leader` | `#BFBFBF` | The dotted leader on receipt rows |
| `success` (stamp) | `#05A437`, pale `#EBF4E5` | Free, done, delivered, the on switch |
| `danger` (void) | `#C01B21`, pale `#FAEBE9` | Errors, cancelled, delete, struck prices |
| `marker` | `#CFFF00`; soft `#FEF2D7` | The highlighter behind totals, the star's fill; soft promo tags |
| `star` | `#EAA407` | Rating stars |
| `cocoa` | `#411517` | The coupon tile and the mart banner title |

Dark mode: none.

### 6.2 Type [Demo]

- Font: **Noto Sans Arabic** (it covers Latin and digits too). Weights 400, 500, 600, 700.
- Sizes: top bar title 17, section titles 18, sheet titles 19, card titles 16, body 14, captions 12.5, tab labels 11.5.

### 6.3 Components and patterns [Demo]

- **Receipt**: a white slip with a torn zigzag bottom edge (both edges for a ripped slip) and a soft shadow. Rows read label · dotted leader · amount, an old amount struck in red before a new one, a grey note under the row. Sections are split by a dashed perforation. Totals sit on a lime highlighter stroke.
- **Stamp**: a tilted (−7°) double-ruled label in green, red, pen or ink ("وصل", "اتلغى", "مسترد"); it drops in like a rubber stamp.
- **Top bar**: 56 high, back chevron in a 40 round hit area, 17pt title with a grey subtitle, actions on the far side; on paper, on pen, or clear over a photo.
- **Tab bar**: white with a hairline on top; the active tab has a short pen line on its top edge, a bolder pen icon and a semibold pen label; counts are pen circles with a white ring. Customer icons: home, shopping bag, receipt, user.
- **Buttons**: pen fill (48 high, 16 corners, medium 15pt label); secondary (pale pen, pen text), ghost, danger (pale red, red text), ink, outline (white with a hairline); sizes 36 / 48 / 56.
- **Stepper**: a white pill with + count −; at one, when it can go to zero, the minus is a red bin.
- **Segmented tabs**: a pale pen track; the chosen tab is a raised white chip with pen text.
- **Switch**: green when on, grey when off, white knob.
- **Bottom sheet**: white, 22 corners on top, a grabber, a 19pt title with an optional grey line and a round grey close button.
- **Toast**: a dark ink card at the top of the screen; success adds a lime tick, an error a pale alert icon.
- **Empty state**: a 64pt pale pen tile with the pen icon, an 18pt semibold title, a grey line, and an optional button.
- **Section**: an 18pt title with an optional action on the far side.
- **Rating**: a lime-filled gold star, the value with one decimal, the count in brackets ("(2.1k)").
- **Store logo**: a rounded square (30% corners) with a white ring; the first letter on a pale pen tile when there is no logo.
- **Photo**: a pale pen tile until the picture loads. Closed stores' pictures are greyscale.
- **Press**: cards and buttons shrink to 0.97 under the finger; with reduce motion on they dim instead.
- **Footer credit** on the account screen: Tawsela's own (see §15.1 #8).

---

## 7. Language, numbers and formats

- Arabic RTL is the default. English is offered from a language switch on the account screen [Client: "عايز اللغة تبان من بره"]. All UI text exists in both.
- Money: `285.00 ج.م` (two decimals, Latin digits) [Tawsilty].
- Phone numbers: Egyptian mobile, shown with `+2` and the flag; OTP is 4 digits [Tawsilty].
- Times: minutes for delivery time ("25 دقيقة"), ranges for pharmacy ("30 - 60 دقيقة").
- Time zone: Africa/Cairo.

---

## 8. Features: customer

### 8.1 Sign-up and sign-in [Tawsilty]

[Owner, 2026-11-23] **No SMS.** The 4-digit code is sent by **email** (Gmail SMTP). The phone number stays the account's sign-in name, as in Tawsilty. Because the code goes to the email, the email is asked for with the phone and is **required**, not optional. Without SMTP settings (local development) the API writes the code to its log instead.

1. Enter phone number and email.
2. **OTP**: 4 boxes, "أرسلنا رمز التحقق إلى <email>", "تغيير" link (back to step 1), resend after a 00:59 countdown, "تأكيد" disabled until 4 digits.
3. **التفاصيل الشخصية**: phone and email (locked), first name and family name (100 chars each), password (8+ characters: letters, numbers or symbols), and an optional **invite code** box ("ستحصل على 25 ج.م في محفظتك… يُستخدم خلال 30 يومًا"). Links to terms and privacy. "متابعة".
4. Returning users sign in with phone + password. "نسيت كلمة المرور؟" sends a code to the account's email.

Built in Phase 1:

- [Tawsilty, captured 2026-11-24, `customer/auth/`] **One entry by phone, for every role.** Signed out, the app opens on the **welcome** screen: pictures on soft cards behind a white card with "توصيلة", "يمكننا توصيل كلّ ما تتمناه" and "المتابعة باستخدام رقم الهاتف". Then the **phone step**: "رقم الهاتف", "لن نستخدم رقم هاتفك إلا إذا احتجنا إلى التواصل معك بخصوص طلبيتك.", the number with a ✕ and the 🇪🇬 +2 box, "متابعة". The API says whether the phone has an account (`POST /v1/auth/phone`, limited like sign-in; as in Tawsilty, this tells anyone whether a number is registered).
  - A phone with an account goes to **"أهلاً بعودتك"**: a lock icon, "أدخل كلمة المرور لإتمام تسجيل الدخول", the phone locked with 11/11, the password ("ادخل كلمة المرور", eye), "هل نسيت كلمة المرور؟" and "سجل الدخول".
  - **Forgot password**: "إسترجاع بيانات الدخول" with the phone filled in, "إرسال", "تذكرت كلمة المرور؟ تسجيل الدخول"; then the code boxes; then **"كلمة مرور الحساب"** ("أدخل كلمة مرور خاصة بك للدخول بها لاحقاً"): the password, the "8 خانات على الأقل" box, **"تأكيد كلمة المرور"** (must match: "كلمتا المرور غير متطابقتين") and "حفظ".
  - Where Tawsilty texts the code, Tawsela emails it (no SMS, [Owner] above): the forgot-password line says the code goes to the email.
- [Open] A **new phone** goes on to sign-up. Tawsilty texts its code at this point (not captured: the test phone already has an account); Tawsela needs the email first, so a screen in the phone step's look asks for it ("البريد الإلكتروني", "سنرسل رمز التحقق إلى بريدك الإلكتروني", the phone locked), then the code and "التفاصيل الشخصية" as before.
- The pictures on the welcome screen are the home tiles' images [Open]: Tawsilty's are fixed food photos.
- The OTP screen says "أرسلنا رمز التحقق إلى <email>" with "تغيير"; the details screen shows the phone and the email locked.

Rebuilt in L8 in the lamha look (2026-11-29, c01–c01e). The flows stay Tawsilty's (phone + password, codes by email); lamha's phone-and-code-only sign-in is not taken.
- **Frame:** every sign-in, sign-up and password screen has lamha's pen band with the back chevron and the logo, then a paper sheet with rounded corners, a 24pt title, a grey line and the button under the form. The code screen reads "اكتب الكود".
- [Demo, L8 #17] **Intro slides** on the first launch only (kept on the phone): the logo and "تخطي", then "اللي تشوفه هو اللي تدفعه" (a small receipt) and "كل الفيوم في مكان واحد" (مطاعم، ماركت، صيدليات، ابعت أي حاجة), with the dots and "التالي" / "يلا نبدأ". [Owner, 2026-11-29] lamha's middle slide (cancel or edit before the store confirms) is left out: Tawsela has no cancel. The old welcome wall of pictures is gone.
- **Phone step** ("أهلاً بيك — اكتب رقم موبايلك عشان تدخل أو تعمل حساب جديد.", "كمّل"), then "أو", **المتابعة بحساب Google** and **المتابعة بحساب Apple**, **"اتفرج على المحلات من غير حساب"**, and "بالمتابعة إنت موافق على الشروط وسياسة الخصوصية".
- [Demo, L8 #17] **Guests** browse without an account: the home (no points, wallet or invite card), the store lists, store pages, search and offers. The catalog API answers without a token (a token that is sent must still be good). Their carts are kept on the phone and priced by `POST /v1/catalog/cart-preview` as the account's would be. "كمّل للدفع", the heart, طلباتي and حسابي ask them to sign in ("سجّل دخولك الأول"); after signing in the phone's carts join the account's, line by line (an item gone from the menu is left out, with a toast), and they go back where they were (checkout from the cart). "ابعت أي حاجة", the pharmacy request and checkout need an account.
- [Demo, L8 #17] **"نوصلك فين؟"**: the switched-on zones as chips and "يلا نطلب" (`GET /v1/zones`, no sign-in). Shown to a guest before browsing and to a new account with no area yet; the zone is kept on the phone, is the home header's "التوصيل إلى", and limits the store lists, search and offers (`zoneId`) until a saved address takes over. [Derived] lamha's "استخدم موقعي الحالي" is left out.
- [Owner, 2026-11-28] **Google and Apple** are built and hidden until the owner sends the Google OAuth client and Apple developer access (`GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS` on the server; the app's `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID`; Apple on iOS only). `GET /v1/auth/providers` says which show. `POST /v1/auth/google` and `/v1/auth/apple` check the provider's ID token against its published keys: a linked account signs in; a customer whose email the provider verified is linked and signed in (Google only for a Gmail or Workspace address: an outside address it once verified may have changed hands); a staff account's email is refused (`EMAIL_TAKEN`); anyone else goes on to "خطوة أخيرة" (the phone step), and the usual sign-up (email code, details with the name filled in) links the new account (`socialToken`, 30 minutes; `SOCIAL_TAKEN` if linked meanwhile). Deleting the account frees the link. Migration 0030.
- Errors come from the API as codes (PHONE_TAKEN, OTP_WRONG with the tries left, BAD_CREDENTIALS, STAFF_RESET_BY_ADMIN…) and the app shows them in Arabic or English as Tawsilty's red toast.
- A partner or driver who asks for a password reset is told to ask the admin. Deleting an account (customers only) needs the password; the phone can sign up again afterwards.
- The links to terms and privacy arrive with the app-content pages (§8.14).
- Sessions: every account has a session version. A password reset, a disable, a deletion or a copied refresh token moves it on, and every token issued under the old version stops working at once (access tokens too). A reset ticket is bound to its account and works once, and a reset code dies when the account's email changes. A rotated refresh token sent again within 30 seconds, while its replacement is unused, gets a fresh pair (the phone lost the answer); later, it counts as a copy. Writes that clash at the same moment answer 409 (`EMAIL_TAKEN`, `PHONE_TAKEN` or `CONFLICT`), never 500. Behind nginx, `TRUST_PROXY=1` makes rate limits count each client. Each try at a code is counted before the code is checked, so guesses sent at the same moment still get only 5 tries. Arabic-keyboard digits (٠-٩) are read as 0-9 in the code boxes and phone fields.
- [Tawsilty, `customer/app/no-connection-retry.png`] If the server cannot be reached at launch but a session is stored, the app shows the no-connection screen instead of sending the account to sign-in: the crossed Wi-Fi in a soft orange circle, "لا يوجد اتصال بالإنترنت", "تحقق من اتصالك وحاول مجدداً" and an orange "إعادة المحاولة" with ↻.

### 8.2 Home

- [Tawsilty] Orange header: "التوصيل إلى **<address label>**" with a chevron (opens the address sheet), and a search box.
- [Client] The search placeholder rotates: "ابحث عن **بيتزا** / **المطاعم** / **الأكلات المفضلة** / **أفضل العروض** …" (Tawsilty does this too).
- [Tawsilty] Tiles: two rows of square images with labels and an optional badge ("سريع", "الماكيز", "جودة طعم…"). The first row is fixed (المطاعم, a supermarket, خضار وفاكهة, توصيلتي مارت); the second row scrolls sideways and mixes verticals (حلويات, اللحوم والدواجن, صيدليات, اطلب دليفري) with **single stores pinned as tiles** (Maky, Biggy Burger…). [Client] Their **order and images are set by the admin**.
- [Tawsilty] "العروض والكوبونات" tiles (§8.10), then "استخدم ووفر" with نقاطي and المحفظة shortcuts.
- [Tawsilty] "العروض اللي تستاهل تجربها دلوووقتي ⚡" auto-sliding banner carousel with dots; a banner opens its store.
- [Tawsilty] **Coloured store sections**: a full-width coloured band with a title and a round image ("الأكثر طلبًا 🔥", "استمتع باختيارك 😍", …), holding a sideways-scrolling grid of three store rows (logo, name, rating, count, time). Admin-managed.
- [Tawsilty] **Product rails**: a banner ("كل احتياجات بيتك — منظفات • بقالة • أدوات منزلية") that opens a store, with a row of its products and "+" buttons.
- [Tawsilty] Invite card: "اربح 300 ج.م عن كل صديق — وصديقك يحصل على 25 ج.م فور تسجيله", dismissible ✕. The amount changes: the client's screenshots of 2026-11-22 show "اربح 50 ج.م", the adb capture of 2026-11-23 shows 300, so both rewards are admin settings.
- [Client] Auto-sliding **offer banners** managed by the admin.
- [Client] A **banner that opens the mart (or any chosen store) directly**, with a row of its products.
- [Client] **Lucky wheel** (عجلة الحظ): one spin a day; prizes set by the admin. **Excluded for now** [Owner, 2026-11-23]: not built until the owner says otherwise.
- [Client] Categories are not shown on the home screen; banners take their place.
- [Client] Discounts are not shown as a flat badge; offers are grouped by the customer's coupon (§8.10).

Built in Phase 5: the header, the rotating search (every 3 seconds), the two tile rows and the invite card, all from `GET /v1/catalog/home`. A tile opens its type's store list or its pinned store.

- The address reads "التوصيل إلى <landmark>" of the chosen address and opens the saved addresses (§8.9); with none saved it reads "حدد موقعك" and opens the map.
- [Open] Tawsilty's capture does not show when a closed invite card comes back. Here it stays hidden on that phone.
- The invite rewards are Tawsilty's 300 and 25 ج.م until Phase 19 makes them admin settings.
- The search box opens the search screen in Phase 6, and the invite card opens ادعُ أصدقاءك in Phase 19.

Rebuilt in L1 in the lamha look and order (2026-11-28): header (address, a heart for المفضلة, the search box with "ابحث عن" and a word changing every 2.2 seconds: المطاعم · البقالة · الأكلات المفضلة · أفضل العروض · الصيدليات · قهوة), the order on its way, نقاطي and المحفظة, the tiles, "العروض اللي تستاهل تجربها دلوقتي…", the invite card (✕ "اقفل"), "العروض والكوبونات", the coloured store sections, then the rails.

- [Demo, L1 #1] The نقاطي and المحفظة shortcuts show the balance under the name ("340 نقطة", "85.00 ج.م"); "استخدم ووفر" is gone.
- [Demo, L1 #2] **Coloured store sections** are built: the admin's page الشاشة الرئيسية › أقسام الرئيسية الملونة sets each section's title, optional round picture, band and title colours (#RRGGBB) and up to 30 stores in order, and the sections' order. `GET /v1/catalog/home` gives `sections`, each with its stores customers can see; a section with none is left out. Each band shows its stores three to a column, scrolling sideways: picture ("مغلق" over a closed store), name, rating, minutes ("35 د").
- [Owner, H2, 2026-11-29] **The admin's order**: under the header and the order on its way, the blocks come in the order set in الشاشة الرئيسية › ترتيب الشاشة الرئيسية, each one shown or hidden there; a rail may sit between two coloured sections. `GET /v1/catalog/home` gives `layout`, the shown blocks with something in them. With nothing saved the order is the L1 one above. A guest still never sees نقاطي and المحفظة or the invite card.
- [Owner, H3, 2026-11-29] **The admin's words**: الشاشة الرئيسية › نصوص وصور الرئيسية may set the carousel's heading, a heading over نقاطي and المحفظة (none by default; Tawsilty's "استخدم ووفر"), the offer tiles' heading, and each offer tile's title and picture (Tawsilty's illustrated tiles). Anything left empty keeps the app's own, translated words and the tile's gradient and icon.
- [Owner, H4–H6, 2026-11-29] A rail may carry a heading, a line under it and the admin's picks from any stores with stickers. "كل المطاعم" and the floating "شوف الفاتورة" bar (lamha) are blocks the admin can switch on. Any block may be limited to chosen zones: a customer sees the blocks of their address's zone (or the zone picked in "نوصلك فين؟"); with none known, only the blocks for every zone.
- [Demo, L1 #3] **The order on its way**: the newest order not yet delivered, rejected or cancelled shows as a receipt stub under the header: store logo, "طلب #506898 • <store>", where it is ("طلبك اتبعت للمحل", "طلبك بيتجهز", "طلبك جاهز وهيتحرك" or "طلبك جاهز للاستلام", "الطيار في الطريق") with its stamp, "تابع طلبك ›", and a bar filling a quarter per step. It opens the order. No cancel countdown (not picked).

### 8.3 Store lists (per vertical) [Tawsilty]

- Top bar: back, "التوصيل إلى <address>", cart button.
- Search box scoped to the vertical ("ابحث عن المطاعم").
- Cuisine circles (restaurants only): بروست · اكل صحى · باستا · كبده … (admin-managed). Selected circle gets an orange ring.
- "<n> المتاجر" count, filter chips (§6.3), sort sheet: الافتراضي · الأقرب إليك · الأعلى تقييماً · الأحدث; rating sheet: الكل · 3.0+ · 3.5+ · 4.0+ · 4.5+.
- Store row: cover image (greyscale + "مغلق" when closed), name, rating or "جديد", time, delivery fee.
- Empty: "لا توجد متاجر متاحة — لم نجد متاجر قريبة منك حالياً، جرّب تغيير الموقع أو البحث مرة أخرى".
- [Client] "اطلب من جديد" (order again) row on the restaurants list only; not on the home screen.

Built in Phase 6: the list, opened from a home tile, with the tile's label as its title ("ابحث عن حلويات و desserts"). The search box narrows this list by name.

- Phase 20 adds the offer badges to the rows (lime discount, green free delivery, the "قسيمة" voucher) and the خصومات and عروض التوصيل chips; free delivery on every order strikes the fee through beside "مجاني".
- [Open] **توصيل سريع** means delivery in 30 minutes or less (`FAST_DELIVERY_MINUTES`). Tawsilty does not say.
- **الأقرب إليك** sorts by straight-line distance from the chosen address; stores with no location go last (§8.9).
- Lists and search show only the stores of the chosen address's zone (§8.9). With no address saved, every store shows.

Rebuilt in L1 in the lamha look (2026-11-28): the top bar shows the list's title with "التوصيل إلى <address> ▾" under it, and the cart; the search box, cuisine circles, chips, then the count ("12 محل") and the stores as white cards: picture with the logo on its corner, name, rating, time and fee, then the offers or, while closed, "مقفول دلوقتي • بيفتح 11:00 ص، تقدر تجدول طلبك". A heart on each card adds or removes المفضلة.

- [Tawsilty, built in L1] "اطلب من جديد" on the restaurants list: up to four restaurants of this list the customer got delivered orders from, newest first, as compact cards on a cream band; hidden while searching or filtering.
- With a search, a cuisine or a chip on and nothing found: "مفيش نتايج بالفلاتر دي — شيل فلتر أو اتنين وهتلاقي اختيارات أكتر." with "امسح الفلاتر". With nothing at all: "مفيش محلات هنا لسه".
- New stores show "جديد", so every rating floor leaves them out until ratings exist (Phase 15).
- The "خصومات" and "عروض التوصيل" chips and the offer badges on the rows came with Phase 20.
- "اطلب من جديد" arrives once customers have past orders.
- The pharmacy list's "سهلنا الطلب عليك" card arrives in Phase 22.
- [Tawsilty, capture 2026-11-26] A closed store's picture is greyscale with "مغلق" on it (§6). [Derived] iOS has no greyscale filter in React Native, so it keeps a dark shade there.

### 8.4 Store page [Tawsilty]

- Cover image with back, search and favourite buttons; status pill ("مغلق"); logo, name, rating.
- Info row: مدة التوصيل (25 دقيقة) · رسوم التوصيل (80 ج.م) · التوصيل بواسطة (توصيلتي → Tawsela, or the store itself).
- Offer cards under the info row, scrolling sideways: "قسيمة" voucher card ("خصم 6 ج.م على 150 ج.م — قسائم خصم متاحة", "عرض القسائم"), free-delivery card ("توصيل مجاني للطلبات من 1000 ج.م", "المزيد من المعلومات"), product-discount card ("خصم حتى <biggest saving>" only, even when every saving is the same [Owner, 2026-12-03]; the store rows read the same, "عرض المنتجات").
- **قسائمي** sheet: each voucher with its name, minimum order, expiry ("صالح حتى 30 نوفمبر 2026") and its code with a copy button.
- **Restaurant layout**: sticky category tabs with a ☰ button that opens a sheet listing every category with its item count; products in a **list** (name, price on one side, image on the other).
- **Market layout**: "العروض" rail with "عرض الكل", then "الأقسام" grid of category images, then themed rails (banner + products). A category page has sub-category circles (الكل, الخضار, الفاكهة, …) and a **grid** of products.
- Category page: title, product search, product grid (image, + button, quantity badge, name, price).
- Bottom bar: minimum order progress "تسوّق الآن وأضف 50.00 ج.م أو أكثر إلى طلبك!" with a lock icon; turns into "عرض السلة · <count> · <total>" once items are added.
- [Client] The product layout (list or grid) is set per store type by the admin (restaurants list, markets and pharmacies grid).
- [Client] A store can have its own background/cover inside the store page.

Built in Phase 7: the store page at `/store/<id>` with both layouts, the category page at `/store/<id>/category/<id>`, the ☰ sheet, the product sheet (§8.5), the bottom bar and the heart (§8.14 المفضلة). Sub-categories are one level deep and set by the admin (`store_categories.parent_id`).

- [Tawsilty, capture 2026-11-26, `customer/store/grid-count-badge.png`] Once a simple product is in the cart, its "+" turns into an orange count badge. Tapping the badge does nothing; the count changes in the cart.
- [Tawsilty, `customer/store/store-search-*`] The search button opens **"البحث"** (`/store/<id>/search`): the title in orange, a white box "ابحث عن كل ما تريد عند <store>", and the matching products two to a row as you type. Nothing typed or nothing matching leaves the page blank. [Open] The bottom bar shows there once something is in the cart.
- [Tawsilty, `store-unavailable-products-grey.png`] A switched-off product (منتجات غير فعالة, §11) still shows on the store page, its picture grey with a white "غير متوفر" pill; it has no add button, does not open, and is never offered in "تُطلب معًا". Search leaves it out.
- [Tawsilty, `store-no-products-free-delivery.png`] A store with nothing on its menu shows a white card with a box icon and "لا توجد منتجات حاليا". A delivery fee of 0 shows a green "مجاني"; a free delivery on every order (Phase 20) strikes the usual fee through beside it.
- [Open] A store with no minimum order shows no bottom bar until something is in the cart.
- [Tawsilty] "التوصيل بواسطة" names the platform ("توصيلتي" there, "توصيلة" here) or "المتجر" when the store delivers.
- [Tawsilty] The heart turns red and filled once the store is a favourite.
- Phase 20 adds the voucher, free-delivery and discount cards, the قسائمي sheet and the market's "العروض" rail. [Open] The market's themed rails are not built.
- [Tawsilty, capture 2026-11-26, `customer/store/store-page-closed-greyscale-opens-at.png`] A closed store's cover is greyscale, with a dark pill "يفتح الساعة <time>" (clock icon) over it and "مغلق" on the logo. Its products can still be added to the cart (§8.6).

Rebuilt in L2 in the lamha look and words (2026-11-28): the cover fades to dark under the logo, name and stars; ⓘ sits beside them. Under it, on the paper sheet, a white card holds مدة التوصيل · رسوم التوصيل · التوصيل بواسطة ("وصّل" or "المحل"), then chips: "التوصيل مجاني لو الطلب فوق <amount>" and "كاش". A closed store keeps its grey cover and shows a red notice instead of the pill: "المحل مقفول دلوقتي وبيفتح الساعة <time>." or "المحل مقفول دلوقتي.". The top bar has back, "دوّر في المنيو", "شارك" and the heart ("ضيف للمفضلة" / "شيل من المفضلة"). Category tabs underline the active one in rust. A product row shows "فيه اختيارات" beside the price; a switched-off one reads "خلص النهارده" in red over a grey picture. The market's "الأقسام" shows four pictures to a row. The bottom bar reads "شوف الفاتورة" with the count on a bag, "من <store> • التوصيل <fee>" (or "ناقص <amount> للحد الأدنى") and the total.

- [Demo, L2 #5] **Reviews**: the stars open "تقييمات <store>": the average, "<n> تقييم", a bar per number of stars, "التقييمات من ناس طلبت فعلاً من المحل ده بس.", then each rating that has words, newest first: the customer's first name, stars, words, "النهارده" or "من <n> يوم", and "رد وصّل" with the admin's reply. Twenty at a time ("شوف تقييمات أكتر"); none written reads "لسه مفيش تقييمات مكتوبة.". `GET /v1/catalog/stores/:id/reviews?before=` gives `bars` (5 to 1 stars), `reviews` and `next`. The reply is kept on the rating (`reply`, `replied_at`); only the admin writes it, from the dashboard's التقييمات (§11) [Owner, 2026-12-03]. A store with no ratings shows "جديد" and nothing to open.
- [Demo, L2 #5] **Info sheet** (ⓘ): the store's name with "<zone>، الفيوم", then المواعيد ("مفتوح طول اليوم", "مفتوح دلوقتي • لحد <time>", "بيفتح <time>" or "مقفول دلوقتي"), التوصيل ("طيارين وصّل" or "المحل بيوصل بنفسه"), الدفع ("كاش عند الاستلام"), الحد الأدنى when there is one, and الاستلام ("تقدر تستلم من المحل") when pickup is on. The store page sends `hours` and `area` (the zone's name) for it.
- [Demo, L2 #5] **شارك** shares "<store> على وصّل" with the link `wassal://store/<id>`, which opens the store in the app. [Open] A web link that opens the app or the store's page once the app has a domain.

### 8.5 Product sheet [Tawsilty]

Full-width image, ✕ close, name, optional description, quantity stepper (− 1 +), "أضف للسلة <price>".

- **Option groups**: a title ("الوزن"), a black "مطلوب" (required) tag, "اختر 1", and radio rows with a price change ("ربع كيلو (+58.75 ج.م)"). While a required group is empty the button is grey and the bar says "أكمل الاختيارات للإضافة للسلة".
- **Base ingredients** ("المكونات الاساسية"): outlined chips with ✓; tapping one strikes it through (removed). The cart line then shows a red "بدون: ٥ اسبايسي ليمون".
- **"تُطلب معًا"** row ("عادةً ما يطلب المستخدمون هذه المنتجات أيضًا"): other products with "+" buttons, on every product sheet.

Built in Phase 7: the admin sets each product's option groups (title, required, how many to pick, rows with a price change) and base ingredients in منتجات الموردين; saving replaces the old ones. The rules are in shared `product.ts`.

- [Open] Tawsilty only shows required "اختر 1" groups. Tawsela also allows optional groups and "اختر حتى N" (ticks instead of radios). The 2026-11-24 captures still show no optional group: one pizza store sells its extras as a category of their own ("اضافات البيتزا"), which a store can also do here.
- [Open] "السعر حسب الاختيار" shows when the product's own price is 0 and a required group sets it.
- [Open] "تُطلب معًا" shows the next 10 products of the store's menu after this one, wrapping round to the start. Tawsilty does not say how it picks them.
- [Open] The admin's product form for choices is not captured; its fields follow what the sheet shows.

Rebuilt in L2 in the lamha look and words (2026-11-28): the picture sits inside the sheet with rounded corners, then the name, description and price. Each group shows "اختار 1" or "اختار لحد <n>" and a tag: "مطلوب" (black) while a required group is empty, "تمام" (green) once chosen, "اختياري" (grey). The button stays on: "ضيف للفاتورة • <total>"; tapping it with a required group empty marks that group red with "لازم تختار هنا الأول" and adds nothing. The stepper is lamha's pill. Adding a first item to a store's cart says "اتضاف للفاتورة".

- [Demo, L2 #6] **ملاحظة للمحل**: a box under the choices ("مثلاً: من غير بصل، الصوص على جنب", up to 120 characters, with a count). The note goes with that item: the same product with another note is its own cart line, the same note in other spacing joins it. The cart, the customer's order, the store's order screens (app and dashboard) and the delivery man's order show it as "ملاحظة: <note>" under the item; "اطلب تاني" keeps it. Kept on `cart_lines.note` and `order_lines.note`.

### 8.6 Cart (السلة) [Tawsilty]

- [Tawsilty, capture 2026-11-26, `customer/cart/my-carts-*`] **One cart per store, several at once.** Adding from another store starts that store's cart with a grey toast "تمت الاضافة الى السلة"; there is no replace dialog. The السلة tab opens **"سلاتي"**: a card per cart (logo, store name, "<n> أصناف", an arrow) that opens that store's cart, and a trash icon at the top that asks "حذف كل السلات؟" / "سيتم حذف جميع السلات المعلقة" (إلغاء · حذف). Empty: "سلتك فارغة" (below).
- [Tawsilty, capture 2026-11-26] A closed store's products can still be added; the closed message comes at "تابع للدفع".
- [Derived] "سلاتي" lists the newest cart first, and "<n> أصناف" counts the cart's lines; the capture shows only one cart with one line.
- [Open] The toast shows when an add starts a store's cart; the capture does not show whether later adds show it too.
- [Open] The capture shows a red count on the السلة tab (1 with one cart of one line); it is not built, because what it counts is not known.
- [Open] The pickup selector is not captured.
- Header "سلة المشتريات" + store name.
- Lines: image with a stepper (trash icon at 1, with a "حذف المنتج" confirm dialog), name, price.
- "قد تعجبك أيضًا…" upsell row from the same store. [Tawsilty, capture 2026-11-26] It may include a product already in the cart.
- "دوّن ملاحظة" note sheet (200 characters, "تم").
- "ملخص الدفع": عدد المنتجات, مجموع المنتجات, الإجمالي, and "سيتم احتساب التوصيل في الخطوة التالية".
- Buttons: "أضف المزيد" and "تابع للدفع". If the service is closed: red toast "عذراً الخدمة مغلقة الآن".
- Empty: "سلتك فارغة — أضف منتجات من المطاعم والمتاجر", "تصفح المنتجات".
- [Client] The customer **confirms the delivery location on a map before placing the order**.
- [Client] **Store pickup** (استلام من المحل) is offered only for stores the admin allows.

Rebuilt in L3 in the lamha look and words (2026-11-28). The flow stays Tawsilty's (the cart, then checkout).
- **The cart** is "الفاتورة" with the store under the title. A receipt holds the store's logo, "فاتورة مبدئية • <n> صنف" and "زوّد" (back to the store), then each line: photo, name, a dotted leader and the line's money; its choices, "بدون: …", "ملاحظة: …" and a small + count − pill.
- Under the lines, "تحب تزود؟" offers the store's products as small white cards. The التوصيل block holds توصيل / استلام من المحل as two tabs ("المحل ده بيوصل بس، الاستلام من المحل مش متاح" when pickup is off) and "ملاحظة للمحل أو الطيار".
- "الحساب" shows the items count, الطلبات and الإجمالي, with "التوصيل بيتحسب في الخطوة الجاية حسب عنوانك.". The button is "كمّل للدفع".
- Empty: "فاتورتك لسه فاضية" with "اتفرج على المحلات".
- **سلاتي** shows white cards with the store logo, name, "<n> أصناف" and a bin; "امسح الكل" sits in the top bar.
- [Demo, L3 #7] **Free-delivery bar**: in the receipt, a delivery cart under the store's free-delivery amount shows "ضيف <amount> والتوصيل يبقى مجاني" with a green bar; once over it, "التوصيل مجاني لأن طلبك فوق <amount>". Under the minimum order, a red bar "ناقص <amount> وتوصل لأقل طلب (<minimum>)" shows instead. A pickup shows no free-delivery bar. The cart now sends the store's `logo` and `freeDeliveryFrom`.

### 8.7 Checkout and payment [Tawsilty]

"إتمام الدفع" screen, top to bottom:

1. **عنوان التوصيل**: the selected address with "تغيير".
2. **When**: "سيصل خلال 30 دقيقة" (now) or "اختر وقتاً لاحقاً" (later), which opens "اختر وقت التوصيل": half-hour slots (8:30 PM, 9:00 PM, …) and "اختر وقتاً" (disabled until a slot is picked).
3. **رصيدك**: "رصيد المحفظة" toggle to pay with the wallet; "لا يوجد رصيد متاح" in red when empty, and "شحن المحفظة".
4. **طريقة الدفع**: Tawsilty shows الدفع عند الاستلام (cash, default) · محفظة الكترونية · بطاقة الإئتمان; "جميع عمليات الدفع آمنة ومشفّرة". [Owner, 2026-11-23] Tawsela shows **cash only** for now; e-wallet and card are excluded, so the payment-method fee is always 0. The money fields stay in the data model so they can return later.
5. **وفر على طلبك**: discount code field with "تطبيق" (empty → "من فضلك أدخل الكوبون أولا").
6. **ملخّص الدفع**: مجموع المنتجات, رسوم التوصيل, **رسوم الخدمة** (service fee, e.g. 10 ج.م), **رسوم طريقة الدفع** (payment-method fee, only for e-wallet/card, e.g. 5.60 ج.م), الإجمالي. [Owner, 2026-11-25] Tawsela has **no service fee**: the "رسوم الخدمة" line is removed, so the summary is مجموع المنتجات, رسوم التوصيل (§8.7 "Delivery fee") and الإجمالي.

[Owner, 2026-11-25] Also for Phase 11:
- **Later delivery:** today only. The slots run every half hour, starting at least 30 minutes from now, until the store closes.
- **Wallet and coupon:** "رصيدك" came with the wallet (Phase 17) and "وفر على طلبك" with the codes (Phase 20).
- **Stores delivering with their own people:** "delivered by: store" pays the same delivery fee rule.
7. Bottom button "تنفيذ الطلب <total>".

E-wallet and card providers: excluded for now (§15.1 #2).

#### Delivery fee [Owner, 2026-11-25, §15.1 #3]

- Admin settings (الإعدادات): a **base fee** for the first **base distance**, then a fee **per extra km**. Example: 20 ج.م for the first 2 km, then 10 ج.م for each km over.
- The distance is a straight line from the store's location to the delivery address. A started kilometre counts as a whole one: 2.3 km costs 20 + 10 = 30 ج.م.
- The customer always pays this global fee. It is shown on the store lists and at checkout for the chosen address.
- The admin can give one delivery man his own base fee, base distance and per-km fee. That changes only **his earnings** on the order, never what the customer pays. A delivery man without his own setting earns the global fee.

#### Who pays whom (cash orders) [Owner, 2026-11-25, §15.1 #11]

The admin picks one of three options. It is a global setting, and a store can have its own; the app's percentage in option 2 works the same way (global, with a per-store value).

1. **Fee only:** the delivery man keeps his delivery fee and pays the store the rest (the full items total).
2. **Fee + app share:** the delivery man keeps his delivery fee and the app's percentage of the **items total**, which he owes to the app. He pays the store the items total minus that percentage. Example: 10% on 205 ج.م → the store gets 184.5 (the partner photos, §9).
3. **Nothing to the store:** the delivery man keeps his fee and hands the rest to the app. The app settles with the store later; the dashboard shows what the app owes each store.

Whatever the customer paid with points (§8.16), the app owes to the party that would have received that cash.

Rebuilt in L3 in the lamha look and words (2026-11-28): "أكّد طلبك" with the store under it.
- **التوصيل** block: the address (landmark and line, "غيّر"), or "الاستلام من <store>". Below it, two radio cards: "دلوقتي، يوصل خلال <n> دقيقة" and "جدول لوقت تاني", which opens "عايزه امتى؟" with today's slots.
- **هتدفع إزاي؟**: "كاش عند الاستلام" ("ادفع كاش وقت ما طلبك يوصل"). On a paper box, the wallet and نقاطي switches. Then "عندك كود خصم؟" with "طبّق"; an applied code reads "<code> اتطبق" with "شيله".
- **الحساب** on a receipt: الطلبات, التوصيل (struck through beside "مجاني" when free; "مفيش" for a pickup), خصم الكود, the wallet and points in green, the tip, then الإجمالي (marked) and "ده المبلغ النهائي. مفيش أي رسوم هتظهر بعد التأكيد.".
- The button reads "أكّد الطلب • <cash due>". Placed: "طلبك اتبعت للمحل".
- [Demo, L3 #8] **إكرامية للطيار** ("بتوصله كاملة، ومش إجبارية"): "لأ شكراً" (default), 5, 10 and 20 ج.م, or "مبلغ تاني" (a whole amount up to 500). It is only offered on a delivery by the app's riders: never on a pickup, never when the store delivers itself (422 `CHECKOUT_TIP`).
  - The tip stays outside the order's total: the app's share, the store's money, points earned and codes never see it, and the wallet and points never pay it. It is cash on top: the customer's الإجمالي, the button and the delivery man's "تحصيل النقود" add it (`cashDue`), and all of it is his.
  - Kept on `orders.tip`. The customer's order details show "إكرامية الطيار", and the delivery man's order shows "إكرامية ليك (جوه المبلغ)". His statement with tips comes in L9 (#26).

### 8.8 Orders (طلباتي)

- [Tawsilty] List of orders; empty "لا توجد طلبات — ابدأ بطلب منتجاتك المفضلة الآن".
- Live order tracking [Owner, 2026-12-14; was out of scope since 2026-11-25]: **while the order is جارية التوصيل (`out_for_delivery`)** the customer sees the delivery man move on a map, live. Before that step and after it ends (delivered, cancelled) there is no map. Details in "Live tracking" below.
- [Client] Once an order is **delivered**, the customer no longer sees the tracking; they see a plain details view (items, totals, address, store).
- [Tawsilty] That **delivered details view** ("تفاصيل الطلب", back arrow): a green "تم التوصيل" pill with a tick; the store logo and name, the date (11/13/2026) and "رقم الطلب 494358"; "عنوان التوصيل" with a pin; "معلومات المندوب" with "الاسم" and the captain's name; "تفاصيل الطلب": "1 × name" lines with prices; المجموع, رسوم التوصيل, رسوم الخدمة; **قيمة الطلب** (bold); طريقة الدفع ("الدفع عند الاستلام"); وقت التوصيل ("الآن"). Reference: `customer/orders/order-details-delivered-driver-fees-payment.jpg`.
- [Tawsilty] **Rating screen** (full screen, ✕ top-left, soft beige top): the store logo, "كيف كان طلبك من <store>؟", five stars with a word under them (1 star = "مخيبة للآمال"). For a low rating: "ما هي المشكلة التي واجهتها مع طلبك؟" with outlined chips عنصر مفقود · طلب خاطئ · الطعام غير ساخن · المذاق غير جيد · الكمية غير كافية · التغليف غير مناسب, the red hint "اختر سبب واحد على الأقل", a "أخبرنا المزيد" text box, and a grey "أكمل" button until a reason is picked. Reference: `customer/orders/rating-one-star-problem-chips-tell-more.jpg`. [Client] wants this, with the chips changing between good and bad ratings and the written reason always shown.
- [Client] "اطلب تاني" (reorder) lives only inside طلباتي, not as a one-tap button outside. [Derived] It sits at the bottom of تفاصيل الطلب once the order is over, adds the lines with their choices to the cart, and leaves out what is gone from the menu with a note.
- [Open] The order while it runs: the same details with a "حالة الطلب" list of steps; it refreshes live over the socket (its status, and the delivery man's spot while جارية التوصيل).
- [Client] **Rating** after delivery: stars, then suggestion chips that change with the star count (good vs. bad), plus "أخبرنا المزيد" text for the reason.
- [Client] **Problem with an order** opens a support ticket ("تواصل مع الدعم الفني"); money is never refunded automatically from the app.
- [Owner, 2026-11-25] 1 to 3 stars is a bad rating (problem chips), 4 and 5 good (good chips). The rating screen opens by itself once, the next time the app opens after delivery, and from "قيّم طلبك" in the details. The rating moves the store's stars in the lists.

Rebuilt in L4 in the lamha look and words (2026-11-28). The flows stay Tawsilty's.
- **طلباتي**: the top bar "طلباتي". "شغالة دلوقتي" shows each order on its way as a small receipt: logo, store, status, money, its stamp (اتبعت, بيتجهز, جاهز, في الطريق) and a bar that fills step by step. "اللي فات" lists the rest on one white card: logo, store, "ملغي" or "مرفوض", "<date> <time> • <the items' names>", the money, and ↻ ("اطلب <store> تاني") on a finished order of products, which fills that store's cart and opens it. Empty: "لسه مطلبتش حاجة", "أول طلب ليك هيظهر هنا بفاتورته كاملة." and "اطلب دلوقتي". The list now sends each order's item names (`names`).
- **A delivered order** is lamha's plain white page: the "تم التوصيل" pill, the store logo (64) with the name, "<date> • <time>" and "رقم الطلب"; the blocks عنوان التوصيل, معلومات المندوب and تفاصيل الطلب (lines, المجموع, التوصيل, the code, wallet, points and tip, then قيمة الطلب, طريقة الدفع, وقت التوصيل). Under them "اطلبه تاني" and "في مشكلة؟" side by side, and "قيّم الطلب" (or "تقييمك" with gold stars).
- **Any other status** shows a receipt with "طلب #<code> • <store>", where the order is ("طلبك اتبعت للمحل", "طلبك بيتجهز", …) and its stamp ("اتلغى" / "اترفض" in red when it ended), then the stamped steps (done green, current pen, next dotted). The delivery man shows on a white card once one has it. The bill follows on a second receipt: logo, "الفاتورة" and the address, the lines with leaders, the totals, the marked "الإجمالي" and "الدفع: …". The "حالة الطلب" title is gone.
- **Rating** keeps its own screen (the popup and "قيّم الطلب" open it) in lamha's look: ✕, the logo, "كيف كان طلبك من <store>؟" with "تقييمك بيساعد الناس في الفيوم تختار صح.", gold stars, red problem chips or green good chips ("إيه اللي عجبك؟": طعمه حلو, سخن, في ميعاده, مغلف كويس, الكمية كفاية, الطيار محترم), "أخبرنا المزيد" with "اكتب سبب تقييمك…" or "اكتب رأيك (اختياري)", and "ابعت التقييم". Thanks: "شكراً على تقييمك".
- [Demo, L4 #13] **"في مشكلة؟"** on every order opens "إيه المشكلة؟" ("قولنا حصل إيه، وفريق الدعم هيراجع الطلب ويتواصل معاك ويحل المشكلة."): the order's items to tick ("الأصناف اللي فيها مشكلة (اختياري)"), "اكتب حصل إيه" (needed, as Tawsilty's complaint), and up to 3 photos from "صوّر" or "من المعرض". "ابعت للدعم الفني" uploads the photos (POST /me/uploads), then sends a complaint about the order with `lineIds` and `photos`; the sheet then reads "شكوتك وصلت للدعم" and "فريق الدعم هيراجع الطلب ويتواصل معاك. لو في مبلغ لازم يرجعلك، الدعم هو اللي بيرجعه." with "تمام". It replaces the details' "تواصل مع الدعم الفني" link. Items must be lines of that order (400 otherwise); photos must be upload paths. The ticket keeps the items as "1 × بطاطس" (migration 0027: `tickets.items`, `tickets.photos`), and الشكاوى والاقتراحات shows them as red pills with the photos as thumbnails that open full size. Order lines now carry their `id`.

#### Live tracking [Owner, 2026-12-14]

The look takes its cue from a food-delivery tracking design the owner picked (TikTok `@dailyflutterui`, video 7696552901430250759), in lamha's colours and words and in RTL:

- **The map on top** (Google Maps, §8.9): back arrow, a "طلب #<code>" pill and a re-centre button. Three markers: the store (its logo in a circle), the home (the address pin) and the delivery man (a scooter marker that moves to each new spot). A **straight dashed line** joins him to the home: there is no road route (see "Free estimate" below).
- **A sheet over the map** (dragged up to read the rest): a "● مباشر" chip; the status title ("الطيار في الطريق", as طلباتي) with "<name> على بعد 3.4 كم"; an **arrival box** ("12", "دقيقة", "توصل حوالي 11:15 PM"); the five-step bar (اتبعت · بيتجهز · استلمه · في الطريق · وصل); then what the order view already shows (the steps with their times, من/إلى with the km, the items and the bill).
- **On home:** the existing "order on its way" card (§8.2, L1) reads "<name> في الطريق • حوالي 11 دقيقة" (two lines) while tracking with a fresh spot, and opens the order.
- **Scrolling:** the sheet scrolls up over the map; once it reaches the top, the back, order and re-centre buttons get a bar behind them. The order's own title and stamp are not repeated under the sheet.
- **A stale spot:** when the last spot is older than 60 seconds, the sheet says "آخر تحديث من <n> دقيقة" and the marker greys; the arrival box hides until a new spot comes. With no spot at all (he has not sent one yet), the map shows the store and the home only.
- **Free estimate** [Owner, 2026-12-14]: no Google Directions or Distance Matrix (paid per call). Distance is the straight line from his spot to the home (km, one decimal); the time is that distance at an average **20 km/h** (rounded up to a whole minute, at least 1). The words say "حوالي" because it is an estimate.
- **Out, never built** [Owner, 2026-12-14]: the delivery man's photo, vehicle, plate number, and a chat with him.

### 8.9 Addresses [Tawsilty]

- Saved addresses sheet: label, "شارع، مبنى، شقه - المنطقة", selected tick, "تعديل" and "حذف", and "التوصيل إلى عنوان آخر — اختر موقع على الخريطة".
- Map picker: Google Map, layers button, "تخطي", banner when location services are off ("خدمة الموقع غير مفعّلة… تفعيل"), centre pin, "قرّب الخريطة لتحديد الموقع بدقة", the plus code of the spot, and "تأكيد الموقع" disabled until zoomed in enough.
- Address form (عنوان جديد / تعديل العنوان): mini map, "الموقع" with "تعديل" and "التوصيل متاح لهذا الموقع" (green) when inside a delivery zone, type chips شقة · مكتب · فيلا, building name (optional), apartment number, floor (optional), street (optional), mobile number with +2, **landmark (required)** with the error "يرجى إدخال علامة مميزة للعنوان", "تعيين كعنوان افتراضي" toggle (the first address is set automatically), "حفظ العنوان".

**Built in Phase 8:**

- **Zones** (الإعدادات › المناطق in the dashboard): a name and an outline drawn on the map (three corners at least), switched on or off, never deleted. Each store has one zone and a map location (الموردين).
- **Addresses** (`/v1/me/addresses`): an address is saved only inside a switched-on zone (`OUT_OF_ZONE`). Its zone is the one its spot was in when saved. The first address is the default, and one address is the default at a time. Deleting the default makes the newest left the default. Deleting the account deletes its addresses.
- **Sheet:** the title line is the landmark. The second line is "شارع، مبنى، شقه - <zone name>" [Derived from the captures]. Tapping an address delivers there. The choice is remembered on the phone per account and starts as the default [Derived]. Delete asks "حذف العنوان — هل تريد حذف هذا العنوان؟" and then shows "تم حذف العنوان". حسابي › عناويني opens the same sheet.
- **Map picker:** "تخطي" replaces ✕ while no address is saved [Derived]. "تفعيل" asks for location, or opens the phone's settings when it can no longer ask. The plus code is computed on the phone, and the area name comes from the phone's reverse geocoding.
- **Form:** the phone starts as the account's. Outside every zone, the form shows "التوصيل غير متاح لهذا الموقع" in red and cannot save. A new address becomes the chosen one [Derived].
- **Google Maps everywhere [Owner, 2026-12-05]:** the Android app, the iPhone app and the dashboard all draw Google's map (Google Cloud project `wassal-app-7c8f7`). Three keys, each restricted in Google Cloud: Android (`com.bittech.wassal` and its signing SHA-1s; the CI secret `GOOGLE_MAPS_API_KEY`), iPhone (`com.bittech.wassal`; `GOOGLE_MAPS_IOS_API_KEY`) and the dashboard (`admin.wassal.team`; `NEXT_PUBLIC_GOOGLE_MAPS_KEY`, read from the server's settings at build time). A build without its key falls back: Android shows a stand-in and takes the phone's location as the spot, iOS draws Apple's map, and the dashboard's map says the key is missing. [Open] The Android key also needs Google Play's app-signing SHA-1 once the first AAB is uploaded, or the store build's map stays blank: the steps and the test are in `docs/store-readiness.md` §6.
- [Open] **Not captured:**
  - the zoom level that turns "تأكيد الموقع" on (16 here);
  - the red "not available" line;
  - the apartment and phone error wording;
  - the empty sheet;
  - the dashboard zones page (Google's map since 2026-12-05; OpenStreetMap's public tiles refused it).

### 8.10 Offers and coupons [Client]

- [Tawsilty] Offer tiles: عروض حصرية لك · استخدم كوبون · عروض التوصيل. Each opens one offers screen with an orange header (title and subtitle change: "خصومات على المنتجات", "كوبونات وقسائم", "عروض التوصيل"), three pill tabs خصومات · كوبونات · عروض التوصيل, and sub-tabs الكل · مطاعم · متاجر أخرى, listing the stores that have that kind of offer with their badges (§6.3).
- [Client] Offers are grouped by the coupon the customer holds.
- [Tawsilty, capture 2026-11-26, `customer/checkout/coupon-invalid-code-toast.png`] A code that does not exist: dark toast "الكود الذى أدخلته غير صحيح". The other reasons' wording is still not captured.

Built in Phase 20 (see the phase's owner answers, [Open] and [Derived] notes in phases.md): one kind of code for قسائم and checkout coupons, made by the admin only, an amount or a percentage with a cap, uses per customer and in all, and who pays set per offer; product discounts as an old price per product; free delivery per store from an amount (0 for every order); banners (carousel or a rail over the store's products); the offers screen at `/offers?kind=`. [Open] "Grouped by the coupon" is read as the كوبونات tab. [Open] The coloured store sections are not built.

### 8.11 Pharmacy [Tawsilty]

- "سهلنا الطلب عليك" card with "توصيل فوري" and "30 - 60 دقيقة", and two actions: **روشتة طبية** (upload a prescription) and **صورة المنتج** (photo of a product).
- Both first open "اختر صيدلية (<n>)" sheet: each pharmacy card (logo, name, rating, time, fee, voucher) with an "التالي ←" button; empty "لا توجد صيدليات حالياً".
- Next, the **الروشتة** screen: "أضف صورة الروشتة أو المنتج الذي تريده" with a camera box, "أو", "اكتب طلبك" with a text area ("مثال: علبة بنادول"), and "التالي". With neither a photo nor text: red toast "يرجى رفع صورة او كتابة طلبك".
- [Tawsilty, capture 2026-11-26, `customer/pharmacy/prescription-choose-photo-sheet.png`] The camera box opens "اختر الصورة": **التقط صورة** · **اختر من المعرض**.
- [Tawsilty, capture 2026-11-26, `customer/pharmacy/prescription-checkout-*`] "التالي" goes **straight to إتمام الدفع** for that pharmacy: عنوان التوصيل, "سيصل خلال <n> دقيقة" or "اختر وقتاً لاحقاً", رصيدك (wallet), طريقة الدفع (cash on delivery), وفر على طلبك (code). ملخّص الدفع opens with a red note "سيتم إعلامك بسعر الطلب من قبل الصيدلية" and lists only the fees (رسوم التوصيل, رسوم الخدمة); الإجمالي and "تنفيذ الطلب" show the fees alone. There is no step where the customer confirms a price first. Tawsela drops رسوم الخدمة (§8.7).
- [Tawsilty, capture 2026-11-26, `customer/pharmacy/pharmacy-store-page-categories.png`] A pharmacy's own page is a normal market store page (الأقسام, products, minimum order).
- Below: the pharmacies list with the same filters as §8.3.
- [Client] The pharmacy page follows this layout exactly.
- [Owner, 2026-11-26] The pharmacy types the medicine price on "قبول"; it sets the order's total and the customer gets "تم قبول طلبك" with the price and the total. On a request the wallet may pay the delivery fee; the medicine is paid in cash on delivery; codes and points are not offered.
- Built in Phase 22. [Derived] A request is a delivery only, has no minimum order, and its photo is kept like other uploads under an unguessable name. [Open] The partner's side of a request is not captured.

Rebuilt in L7 in the lamha look (2026-11-28, c09): "سهلنا الطلب عليك" is a white card with the pen "توصيل فوري" strip and its "30 - 60 دقيقة" pill, and the two tiles on paper; "الروشتة" gets the top bar and white cards, with "الصيدلية هتبعتلك السعر، ولما توافق عليه تجهز الطلب" under them.
- [Demo, L7 #19] **The customer approves the price.** The pharmacy's "قبول" with the price no longer starts the preparing: the order goes to a new status, `awaiting_approval` (بانتظار موافقة العميل; the customer reads "مستني موافقتك"), and the customer gets "الصيدلية سعّرت طلبك — طلبك #<code> بـ <price>، والإجمالي مع التوصيل <total>. وافق عليه خلال 30 دقيقة". The order page shows "وافق على السعر عشان الصيدلية تجهزه" with سعر الصيدلية, التوصيل and الإجمالي, "باقي <n> دقيقة، وبعدها الطلب بيتلغي", and **موافق** / **مش موافق**. موافق: قيد التجهيز, the pharmacy is told "العميل وافق على سعر الطلب #<code>، جهّزه", and only then do the riders get the offer. مش موافق: cancelled, the wallet's money back, the pharmacy told "اتلغى الطلب #<code> من غير موافقة العميل على السعر".
- [Owner, 2026-11-28] **30 minutes from the price.** Without an answer the order is cancelled (checked every minute, and again on a late موافق, which gets `ORDER_APPROVAL_EXPIRED`). The customer is told "عدّت 30 دقيقة من غير موافقة على سعر طلبك #<code>. تقدر تبعته لصيدلية تانية" and the pharmacy as on مش موافق. The pharmacy may still رفض while it waits.
- A cancelled or rejected request offers **"ابعته لصيدلية تانية"**: "اختر صيدلية" again, then "الروشتة" with the same photo and text.
- `POST /v1/me/orders/:id/approve` and `/decline`. The dashboard's and the partner's order tabs gain "بانتظار موافقة العميل".

### 8.12 Send anything (اطلب دليفري) [Tawsilty]

Not a special form: it is an ordinary store ("اطلب دليفري", delivered by the platform) with one category "موتوسيكل" and one product "اطلب دليفري" priced **1 ج.م**, whose description holds the service terms. The customer adds it, writes what they need in the cart note, and pays the delivery fee at checkout. Tawsela builds it the same way: no extra screens, just a store the admin sets up.

- [Owner, 2026-11-26] Its order has nothing to prepare, so it skips قبول and تم التجهيز: once placed it is offered to every working delivery man, whose offer and order show the note. Built in Phase 23.

**Replaced in L7 by a form (Demo #18, 2026-11-28, c10).** The "اطلب دليفري" tile and search's "ابعت طيار يجيبها" open **ابعت أي حاجة** ("طيار يستلم من مكان ويسلم في مكان"):
- **هيستلم من** and **هيسلم في** [Owner: zone + details]: each a zone from the switched-on zones and the written details ("الشارع والعمارة واسم الشخص" / "الشارع والعمارة والدور", 3–200 letters). The drop-off starts at the chosen address (its zone and "شارع، عمارة، الدور، شقة، علامة"); the pickup at the first zone. No map pin: the rider reads the text.
- **بتبعت إيه؟** مستندات · أكل بيتي · مفاتيح · طرد · حاجة تانية, and **الحجم** صغير (يدخل شنطة الطيار) · متوسط (لحد 5 كيلو) · كبير (لحد 15 كيلو) [Owner: fixed; no note].
- **سعر المشوار**: "<from> ← <to>" at the admin's price for the pair, "حجم <size>" at its fixed extra (0 / 10 / 25 ج.م), then الإجمالي; "السعر ثابت ومش هيزيد لو الطريق زحمة." and "بتدفع كاش للطيار وقت ما يستلم". A pair without a price: "المشوار ده مش متاح بين المنطقتين دول". Until both places are written: "اكتب تفاصيل العنوانين عشان الطيار يلاقيهم". The button reads "اطلب طيار • <total>".
- **Prices** [Owner: one per pair, the same both ways]: الإعدادات › أسعار ابعت أي حاجة in the dashboard lists every pair of switched-on zones once (a zone with itself too) with its price; an empty price takes the pair off. Each change is logged (`settings.send_price`). `GET/PUT /v1/admin/send-prices`.
- **The order** goes through the first switched-on "اطلب دليفري" store the app's riders deliver for (switched off: "ابعت أي حاجة مش متاح دلوقتي"; its hours are the service's). It is placed as تم التجهيز and offered to every working rider at once, cash only, paid by the sender **at pickup** (no wallet, points, code or tip). The zones' names and the places are kept as they read when placed. The rider's offer and order show both places, the item and size, and "كاش للطيار عند الاستلام"; the customer's order page shows them too. `GET /v1/send/options`, `POST /v1/me/send` (409 `CHECKOUT_TOTAL_CHANGED`, `SEND_OFF`, `CART_STORE_CLOSED`; 422 `SEND_NO_PRICE`). Migration 0029.
- The old way (the 1 ج.م product and the cart note) still works for a customer who opens the store itself.

### 8.13 Search [Tawsilty]

Tabs الكل · مطاعم · متاجر أخرى. Empty "ابحث عن الأكلات والأماكن المفضلة 🍔 — اكتب اسم الأكلة أو البائع للعثور على ما تريده بسرعة". While typing: "ابحث عن «…»" row plus suggestions (product name with "في المطاعم" and an ↖ arrow to fill the box). Results: each matching store (logo, name, rating, fee, voucher) followed by its matching products (image, name, price).

Built in Phase 6, from the home search box. A store matches by its name or by one of its products. The ↖ arrow puts the name in the box, and the row searches for it.

- [Tawsilty, `customer/search/search-no-results-no-stores.png`] Searching with no match shows the empty state "لا توجد متاجر متاحة" with "لم نجد متاجر قريبة منك حالياً" and "جرّب تغيير الموقع أو البحث مرة أخرى".
- [Tawsilty, `search-suggestions-in-stores-basket.png`] A suggestion from a restaurant reads "في المطاعم" with the cutlery icon; from any other store type "في المتاجر" with a basket.
- Product prices use two decimals ("110.00 ج.م", §7), where Tawsilty's search shows "110.0".
- A product opens its store until the product sheet arrives (Phase 7). [Open] Search results show no voucher yet.

Rebuilt in L1 in the lamha look (2026-11-28): the box is white with a pen edge and "أكلة، محل، منتج، أو دوا".

- [Demo, L1 #4] Before typing: "بحثت قبل كده" with the last six searches (kept on the phone only; "امسح" clears them), then "الفيوم بتطلب إيه النهارده": up to eight words most searched this week, as chips. `GET /v1/catalog/search/trending`. The server keeps each word searched on the الكل tab that found something, with its time and nothing about who searched, for 30 days.
- [Demo, L1 #4] Nothing found: "مفيش نتايج لـ «…» — جرب كلمة أقصر أو اسم أكلة تانية، أو ابعت طيار يجيبهالك من أي مكان." with "ابعت طيار يجيبها", which opens the "ابعت أي حاجة" form (L7, §8.12). No voice search (owner).

### 8.14 Account (حسابي) [Tawsilty]

- Header: bell (notifications), avatar, name, "عرض الملف الشخصي".
- Tiles: محفظتي (balance) and نقاطي (points).
- Invite card: "اربح 300 ج.م عن كل صديق", code with copy, "مشاركة".
- **الدعم والمساعدة**: تقديم مقترح · تقديم شكوى (menu: طلب سابق → pick from طلباتي / عامة → form) · التواصل معنا (sheet with phone numbers).
- **الحساب**: إعدادات حسابي · إعدادات الإشعارات · الخدمات المفضلة · عناويني.
- **التطبيق**: عن التطبيق · مشاركة التطبيق · شروط الاستخدام · سياسة الخصوصية · حذف الحساب (red).
- "تسجيل الخروج" (red soft button). [Tawsilty, `logout-confirm-dialog.png`] It asks first: "هل أنت متأكد من تسجيل الخروج" over a line, an orange "تأكيد" pill and a red-outlined "إلغاء" pill.
- [Client] Language switch visible on this screen (§7).
- [Client] "اعملي حساب العميل زي ابلكيشن توصيلتي بظبط": the account screen matches Tawsilty exactly.

Sub-screens [Tawsilty]:
- **الملف الشخصي**: avatar with camera, full name (locked), phone with "تغيير", email, gender ذكر/أنثى, region (locked). Phase 1 builds the email and gender edits.
  - The email is where password-reset codes go, so a new one moves only with a code sent to the new address [Owner, project review F01; Tawsilty saves it at once]: "حفظ" sends the code, the sheet shows "أرسلنا رمز التحقق إلى <email>" and the 4 boxes, then "تم تغيير البريد الإلكتروني"; the old address gets a notice. The sheet and the notice wording are not captured [Open]. API: `POST /v1/me/email/code`, `POST /v1/me/email` (customers; `PATCH /v1/me` no longer takes the email).
  - [Tawsilty, `profile-change-phone-sheet.png`] "تغيير" opens the sheet "تغيير رقم الهاتف" with "أدخل رقم الهاتف الجديد" and "تأكيد رقم الهاتف". Tawsilty texts the new number; Tawsela emails the code to the account (no SMS), so the line reads "سيتم إرسال رمز تحقق إلى بريدك الإلكتروني". The code step is not captured [Open]: the sheet then shows "أرسلنا رمز التحقق إلى <masked email>" and the 4 boxes. API: `POST /v1/me/phone/code`, `POST /v1/me/phone` (customers; a number in use is `PHONE_TAKEN`).
  - [Tawsilty, `profile-avatar-choose-photo-sheet.png`] The camera on the avatar opens "اختر صورة" with "التقاط صورة" and "من المعرض" (square crop). The photo shows on the profile and on حسابي. API: `POST /v1/me/avatar` (JPEG, PNG or WebP; stored as JPEG under /uploads/avatars).
- **إعدادات الإشعارات**: "تفعيل الإشعار" and "ايقاف رسائل SMS من التطبيق" toggles with explanations. Tawsela keeps only "تفعيل الإشعار" because it sends no SMS. Off stops the pushes; الإشعارات still fills [Derived].
- [Owner, 2026-11-25] Pushes: the customer's order status; the store's new order; a delivery man's new offer, his order ready, and the skip warning and block. الإشعارات التفاعلية go now (no scheduling) to every customer or those with an address in one zone.
- **المفضلة**: favourite stores; empty "لا توجد خدمات مفضلة". Built in Phase 7 (`/v1/me/favorites`, the الخدمات المفضلة row): store rows, the newest first [Tawsilty, `favorites-two-stores-newest-first.png`; the heart removes a store at once, with no confirm]; a store the admin hides drops out until it is shown again.
- **الإشعارات**: list; empty "لا توجد إشعارات".
- **عن توصيلتي**: logo, description, "تواصل معنا عبر واتساب", social links (Facebook, Twitter, Instagram, YouTube).
- **تقديم اقتراح / تقديم شكوى**: illustration, one text field, "ارسال".
- [Owner, 2026-11-25] The admin reads complaints and suggestions in الشكاوى والاقتراحات, calls or WhatsApps the customer and marks them done; there is no reply screen in the app. The admin keeps the "تواصل معنا" numbers.

Rebuilt in L5 in the lamha look and words (2026-11-28). The rows and flows stay Tawsilty's; drivers and partners share the account screen.
- **حسابي** (c12): the title with a round bell carrying the unread count, the profile row (avatar, name, "عرض الملف الشخصي"), محفظتي (pen wallet) and نقاطي (gold star) as white tiles, the invite card, then **اللغة** as two tabs, العربية · English (picking the other still asks "سيُعاد تشغيل التطبيق لتغيير اللغة." first). The groups have grey titles over plain rows with hairlines: الدعم والمساعدة; الحساب (إعدادات حسابي, عناويني, المفضلة, "العروض والأكواد" opening العروض, إعدادات الإشعارات); التطبيق (مشاركة التطبيق, حذف الحساب); تسجيل الخروج is a red row.
- **The saved addresses** sheet is "نوصلك فين؟" (c02b): each address on a card with its type's icon, its landmark and line, "تعديل" and "حذف"; the chosen one is pen-tinted with "الحالي" and a tick. "ضيف عنوان جديد من الخريطة" opens the map; "تمام" closes. The address form gets the top bar, a paper page, white cards, pen type chips and lamha's switch.
- **الملف الشخصي** keeps its fields on a white card over paper, with paper fields and pen gender chips.
- **المفضلة** (c14): the top bar and lamha's store rows; empty "مفيش محلات في المفضلة" with "اتفرج على المحلات".
- **الإشعارات** (c11): one white card of rows, each with its kind's tile (orders on pen, offers on the soft marker, a delivery man's warnings in red), the title, the text and how long ago; unread ones are tinted with a pen dot. Empty: "مفيش إشعارات".
- **إعدادات الإشعارات** (c16's card): "تفعيل الإشعار" and, [Demo, L5 #20], **"صوت الإشعار"** ("لو قفلته، الإشعار هيوصل من غير صوت"), greyed while the pushes are off. Off, the API sends the account's pushes with no sound on the "silent" Android channel the app creates (Android takes a push's sound from its channel), and a push arriving while the app is open shows without ringing. Kept on `users.notification_sound` (migration 0028), sent in `Me.notificationSound` and changed through PATCH /me. The phone names the channels it made when it registers its token (`channels` on POST /me/push-tokens, kept on `push_tokens.channels`, migration 0031); a phone that never named "silent" (an older build) gets "default", since Android drops a push on a channel the phone lacks: it rings, but it shows.
- ⚑ **[Owner, 2026-12-15] Flag: "العروض والخصومات" stays.** The owner asked to remove it; it is kept because Apple 4.5.4 requires an in-app opt-out for marketing pushes. It is off by default, so campaigns, the send window and the interactive notifications reach only customers who turned it on. Revisit only with a consent flow that still meets Apple 4.5.4.

### 8.15 Wallet (حركة المحفظة) [Tawsilty]

Orange balance card ("0.0 ج.م"), "شحن المحفظة"; tabs الإضافات / الخصومات with their empty states. Top-up: "حدد طريقة الشحن" → محفظة الكترونية → amount sheet (min 10, max 10,000 ج.م) → "تأكيد البيانات" → payment provider. [Owner, 2026-11-23] **Top-up is excluded for now**, so "شحن المحفظة" is not shown. The wallet still holds invite credit and admin additions and deductions, and pays at checkout.

[Owner, 2026-11-26] Before Phase 17:
- **Paying:** "رصيد المحفظة" pays as much as the wallet holds, up to the order total; cash on delivery pays the rest.
- **Rejected or cancelled:** the wallet's part goes back to the wallet at once.
- **The delivery man:** he collects only the cash part; the app owes him the wallet part, settled outside the app for now.
- **The admin:** adds or deducts with a reason (العملاء, §11 A5); a deduction never takes the balance below 0.

Rebuilt in L6 in the lamha look and words (2026-11-28), together with §8.16, §8.17, §8.10's offers screen and §8.14's forms. The flows stay Tawsilty's.
- **محفظتي** (c18): the pen card with "رصيدك", the balance and "تقدر تدفع بيه في الفاتورة • الاستردادات بتنزل هنا على طول"; then "الحركات" with الإضافات / الخصومات as lamha's tabs and the rows on one white card (green ↙ and "+", grey ↗ and "−", the day). Still no top-up.
- **نقاطي** (c15): an ink card with رصيد النقاط, the balance, a marker bar to the minimum with "باقي <n> نقطة للاستبدال", قيمة نقاطك and الحد الأدنى للاستبدال; then "إزاي تجمع نقط" on a receipt from the admin's settings ("كل <earnEvery> في طلب" +1 نقطة, "النقطة الواحدة بتساوي" <value>); then المكتسبة / المنفقة as tabs over the rows. No tiers (lamha's are demo-only).
- **ادعُ أصدقاءك** and حسابي's invite card: lamha's pen gradient card; the page gets the top bar and white cards. Content unchanged.
- **العروض** (c08): "العروض والكوبونات" in the top bar, the kinds خصومات · كوبونات · عروض التوصيل and the scopes الكل · مطاعم · متاجر أخرى as lamha's tabs, the kind's title and line between them, then lamha's store rows.
- **قدّم شكوى / قدّم اقتراح**: the top bar, a white card with the kind's icon, "احكيلنا حصل إيه" ("احكيلنا حصل إيه في طلب #<code>" about a past order) or "اقتراحك إيه؟", a line on what happens next, the text box on paper and "ابعت". Sent: "الشكوى اتسجلت وهنتواصل معاك" / "شكراً على اقتراحك!". Delivery men share the form. "اختر الطلب" lists the orders like طلباتي's past rows. The help hub with the live chat and FAQ comes in L12 (#15).

[Demo, L12 #15] **المساعدة and the live chat** [Owner, 2026-11-29: customers only; the questions managed in the dashboard; one help page like c17; an attached order, photos, ready messages, and the admin closes a chat]:
- حسابي's الدعم والمساعدة is one row, **المساعدة** (c17): the pen card "كلّم الدعم دلوقتي" ("فريق وصّل بيرد عليك هنا", with the count of unread answers), the cards قدّم شكوى (Tawsilty's طلب سابق / عامة menu) and قدّم اقتراح, **أسئلة بتتكرر** (one answer open at a time, the first to start), then تواصل معنا's numbers. The demo's promises ("أقل من دقيقة", "بنرد خلال ساعة") are left out: nothing in the app keeps them.
- **دعم وصّل** (the chat, lamha's chat sheet as a page): one thread per customer, newest at the bottom, 50 messages a page. The customer's messages on the start side in pen, the team's in white, each with its time. Over the box: the demo's ready messages "فين طلبي؟", "عايز أغير العنوان", "في مشكلة في الدفع", "عايز أكلم حد". A message has words, up to 3 photos, or both (1,000 letters). "كلّم الدعم عن الطلب ده" on an order's page opens it with "عن طلب #<code>" over the box; the next message carries that order (removable with ✕). Opening the page marks the team's answers read. Live through the customer's socket.
- **Closing** [Owner]: an admin closes a solved chat; the customer sees "المحادثة دي اتقفلت. لو محتاج حاجة تانية اكتبلنا."; their next message, or the team's next answer, opens it again.
- **Push**: the customer is pushed when the team answers ("دعم وصّل" and the answer; tapping opens the chat; not kept in الإشعارات). Admins are pushed when a customer writes to a chat with nothing unread ("رسالة جديدة للدعم", "<name>: <text>"), so a burst rings once.
- **The team** answers from the dashboard's العملاء › المحادثات and the admin app's الدعم tab (§11.2), in words and (B1) photos. Each admin sees the sides its keys open (A1, B1); the replies show as the team, not by name.
- **أسئلة بتتكرر** come from الإعدادات › الأسئلة المتكررة (question up to 200 letters, answer up to 1,000; shown or hidden; in order; every change in سجل التغييرات). Guests can read them. Migration 0033 starts it with five [Derived] questions from the demo's, corrected to what the app does (no service fee; a wrong or missing item through "في مشكلة؟"; free delivery past a store's amount; cash or the wallet; points), for the owner to edit.
- **Drivers and the team's photos (B1, items 10 and 11)** [Owner, 2026-12-15]: a driver has the same live chat with the team (§10), on his own side: the dashboard's المحادثات shows **العملاء** (customers and stores) and **المناديب** in two tabs, each with the count of threads waiting, each tab only with its keys (`chats.customers.read/reply`, `chats.drivers.read/reply`; `chats.status` closes either side the account can read). The team answers in words, up to 3 photos, or both (private, signed links like the customer's); a photo opens large on a click. The admin app's الدعم lists both sides it may read, a driver marked "(مندوب)".
- API: `GET /v1/me/support/chat`, `POST /v1/me/support/chat/messages`, `POST /v1/me/support/chat/read`; `GET /v1/support/faqs`; `GET /v1/admin/support/chats?status=`, `GET /v1/admin/support/chats/:id`, `POST …/:id/messages`, `POST …/:id/read`, `PATCH …/:id`; `GET|POST /v1/admin/faqs`, `PATCH|DELETE /v1/admin/faqs/:id`, `PUT /v1/admin/faqs/order`. Socket: `support:message` to the customer, `support:chat` to every admin (admins now join an `admins` room). Tables `support_chats`, `support_messages`, `faqs` (migration 0033, which also adds the notice kinds `support_reply` and `support_message`).

### 8.16 Points (نقاطي) [Tawsilty]

Orange card: balance, progress bar, "باقي <n> نقطة للاستبدال", قيمة نقاطك (EGP value) and الحد الأدنى للاستبدال (240 نقطة). Tabs المكتسبة / المنفقة. Points are earned per order.

[Tawsilty, capture 2026-11-26, `customer/account/points-*-empty.png`] Empty tabs: "لا توجد نقاط مكتسبة" / "اطلب من التطبيق واكسب نقاط مع كل طلب", and "لا توجد نقاط منفقة" / "استبدل نقاطك بخصومات على طلباتك".

[Owner, 2026-11-25, §15.1 #4] The rules are global admin settings, with nothing set per customer:
- **Rate:** "X ج.م = Y نقطة". It works the same both ways: what earns a point is also what a point pays.
- **Earning:** only the cash paid for the items earns points, once the order is delivered. The delivery fee and any part paid with points earn nothing.
- **Spending:** points can pay the whole order, delivery fee included. Example: an order of 120 ج.م, with points worth up to 100 ج.م, takes all 100 and leaves 20 to pay in cash.
- **Minimum to spend:** an admin setting (default 100 points). It replaces Tawsilty's 240.
- Points never expire.

[Owner, 2026-11-26] Before Phase 18:
- **Two settings, not one rate:** what earns a point (every X ج.م) and what one point pays (ج.م) are set apart, so the admin picks how much comes back (§11 A21).
- **The wallet** counts as cash for earning.
- **Both switched on:** the wallet pays first, then points, then cash.
- The delivery man's speed points (§10) are built in Phase 24.

### 8.17 Invite friends (ادعُ أصدقاءك) [Tawsilty]

Code with copy, WhatsApp and share buttons; ربحت / رصيدك المتاح; "كيف تعمل الدعوة؟" (share code → friend signs up → both rewarded); rules: you get 300 ج.م at most 30 ج.م per order, valid 30 days; friend gets 25 ج.م valid 30 days and must receive their first order within 30 days of signing up; invite credit is only for restaurant and store orders; "متبقٍ لك 1000 مكافآت هذا الشهر"; list of friends who joined.

[Owner, 2026-11-26] Before Phase 19:
- **Rules:** Tawsilty's, as admin settings (التسويق والعروض › مكافآت الدعوة, §11 A17): every amount, limit and number of days.
- **Monthly cap:** in ج.م, 1000 ج.م of rewards a month.
- **Expiry:** a switch; off, invite money never expires.

---

## 9. Features: partner (store)

From the "شركاء توصيلتي" store listing [Tawsilty] and the client's requests:

A partner manages their store from **two places with the same powers** [Client]: the mobile app, and the partner area of the web dashboard (`/partner`, §11.1).

- Sign in with the phone + password the admin generated (§2); no sign-up. A forgotten password is reset by the admin.
- Tabs (from the owner's photos of the live partner app, which replace the older store-listing images): **الرئيسية · طلباتى · منتجات · حسابي**. Active tab orange, others grey.
- **الرئيسية = "الطلبات الجديده"** [Tawsilty]: a card per new order: dark-orange corner badge "#506898 - قيد المراجعة", "منذ 1 دقيقة" with a clock, an outlined "احصل على مساعدة" button (headset, opens support) and a light-orange "التفاصيل" button.
- **New order popup** [Tawsilty]: a white dialog over the list, opened as soon as an order arrives (with a ring): "طلب رقم # 506898", "هل تريد قبول أو رفض الطلب ?", print and mute icons, "ملاحظات العميل" with the note in red, "المنتجات <n>" in orange with a download icon, each product with a round photo, name, orange price and an outlined "<qty> عناصر" pill, then a green **قبول** and a red **رفض** button. [Client] It also shows **how the customer pays** (طريقة الدفع and the amount), so the store knows whether the money comes cash with the captain or is already paid.
- **Order details** [Tawsilty], a full screen without the tab bar:
  - Header: back arrow, "الطلب # 506898", the date with a calendar icon, and a print icon.
  - Status pill (green "تم التوصيل" with a tick when delivered), the customer's name, their phone with a green outlined "اتصال" button.
  - "التوصيل إلى" with the street and a pin icon; "موعد التوصيل" (الآن or the scheduled time); "ملاحظات العميل" in red with a notes icon.
  - "المنتجات" with "<n> منتج", each line "1 × name" and its price.
  - Money: الإجمالى (items), كلفة التوصيل, رسوم الخدمة, رسوم طريقة الدفع, then any discount in red ("كوبون خصم" or "المدفوع من رصيد دعوة الأصدقاء"); **المجموع** (what the customer pays) and **طريقة الدفع** ("الدفع عند الاستلام", "مدفوع بالكامل", or the e-wallet/card).
  - "معلومات المندوب" (captain's name), once a captain is assigned.
  - A light-orange box **"استلم من المندوب <amount>"**: what the store collects from the captain, the items total minus the commission (205 → 184.5, 95 → 85.5: **10%**). [Client] asked for exactly this ("عايزها تبان كده للمحل").
  - While preparing: "يرجى إرسال تجهيز الطلب قبل ٥ دقائق من موعد الاستلام ليتسنى للكابتن استلامه في الوقت المحدد." and a big orange **تم التجهيز** button.
- **Statuses** the store sees: قيد المراجعة (new) → قيد التجهيز (accepted) → تم التجهيز (ready, waiting for the captain) → جارية التوصيل (captain picked it up) → تم التوصيل; or مرفوض. [Owner, 2026-11-25] A pickup has no captain: after تم التجهيز the store taps **تم الاستلام** when the customer takes it, and it becomes تم التوصيل. [Owner, 2026-11-25, Phase 13] A store "delivered by: store" gets no captain either: after تم التجهيز it taps **خارج للتوصيل**, then **تم التوصيل**.
- **طلباتى**: the store's orders by status with the same cards. (The Tawsilty screen is not captured; it uses the status tabs of the admin orders page.)
- **Products** (المنتجات): search, category tabs, each product with image, name, price and an **availability toggle**.
- **Account**: [Client] no bell toggle there; instead a "الطلبات اللي اتعملت" row with the count of orders made.
- Reports: [Owner, 2026-11-29] not in L10; built with the admin reports in Phase 25 after their own thinking pass.

Rebuilt in L10 in the lamha look (2026-11-29; demo p03 منتجات, p05 حسابي; the orders have no lamha twin). The rules above stay.
- **Orders** (الطلبات الجديده, طلباتى, the details and the new-order popup) [Owner, 2026-11-29]: lamha's parts with the same content and Tawsilty's words: the top bar, white cards on paper, the money as a receipt with **المجموع** highlighted, pill buttons. طلباتى's tabs show their counts ("قيد التجهيز (2)"). Empty: "لا توجد طلبات جديدة" / "أول ما يوصل طلب هتسمع جرس ويظهرلك هنا", or "المحل مقفول" / "افتح المحل من حسابي عشان تبدأ تستقبل طلبات" while closed.
- **منتجات** (p03): "N صنف • كله متاح" or "• N خلصان", "دوّر على صنف", the note "أي صنف تقفله بيختفي من عند العملاء في نفس اللحظة.", ink category chips, a white card per category with the photo, the name, the price with a pencil, "متاح" or "خلصان النهارده" and the switch.
- [Demo, L10 #24] The pencil opens "سعر <item>" ("السعر الجديد بيظهر للعملاء على طول.", "احفظ السعر"): live at once. Every price a partner changes (app or /partner) is logged for the admin in التغييرات ("المحل غيّر سعر منتج": the store, from, to).
- **حسابي** (p05): the cover with the letter logo, the store's name, stars and area, then a white card: **مواعيد العمل** (a sheet sets بيفتح and بيقفل), **استقبال الطلبات** (مفتوح · زحمة · مقفول), **آراء العملاء** and "الطلبات اللي اتعملت" with its count; then the shared rows. p05's bank and staff rows are left out (neither exists).
- [Demo, L10 #21] **زحمة** [Owner, 2026-11-29]: the partner types the extra minutes (5 to 120, "المحل زحمة"); customers see the store's delivery time with them added and a "زحمة" tag on its card and page, until the partner picks مفتوح again. مقفول is the existing "closed now". `stores.busy_minutes` (migration 0032); `busyMinutes` on PATCH /v1/partner/store; `busy` on the catalog's stores.
- [Demo, L10 #23] **آراء العملاء**: the store's reviews with words, newest first, as its page shows them, with "رد وصّل" under a review the admin answered. Read only: the store owner does not reply, and tells the admin about a problem review [Owner, 2026-12-03]. `GET /v1/partner/reviews`. (Until 2026-12-03 the partner replied here with `PUT /v1/partner/reviews/:id/reply`; removed.) The store page's reviews are open to guests too (they were customers-only, an L8 gap).
- [Owner, 2026-11-29] The web /partner area does not get زحمة or the replies in L10 (the L phases are the mobile app); [Open] whether to add them there.

---

## 10. Features: driver

Tawsilty's driver side is the same customer app signed in with a delivery man's account. Three of its screens came in the client's WhatsApp (2026-11-22); on 2026-11-26 the owner lent a Fayoum delivery man's account and the rest was captured by adb outside a shift (`.impeccable/phone/driver/`). No shift was started, no offer was touched and nothing was sent or saved. The rules come from the client [Client] and the demo [Demo].

**Live chat with the team (B1, item 10)** [Owner, 2026-12-15]: حسابي's الدعم والمساعدة starts with **محادثة الدعم**, and his order's page ends with "كلّم الدعم عن الطلب ده" (that order attached to the next message, his own orders only). The same chat as the customer's (§8.14), with his ready messages "العميل مش بيرد", "العنوان مش واضح", "المورد اتأخر في التجهيز", "مشكلة في التطبيق", "عايز أكلم حد"; photos up to 3; pushed and live when the team answers. Ships with the next app build.

**Screens seen [Tawsilty]:**

- **Tabs:** الرئيسية · الطلبات الحالية (scooter icon) · حسابي. Active tab orange.
- **حسابي:** like the customer account: bell with a red count, avatar, name, "عرض الملف الشخصي". Two tiles: **فواتيري** (wallet icon, amount in green, e.g. "525.00 ج.م") and **نقاطي**. Groups: **العمل** (نوبات عملي with a clock, سجل الطلبات with a receipt), **الدعم والمساعدة** (تقديم مقترح, تقديم شكوى), **الحساب** (إعدادات حسابي). Footer credit.
- **Order details** ("تفاصيل الطلب #485804", back arrow), white cards on grey:
  - البائع (store name) with an orange "عرض الموقع" pin link, and عنوان البائع.
  - The customer's name with call, SMS and WhatsApp icons; their area with "عرض الموقع".
  - المنتجات, collapsible: "2 منتج" and the items total in orange; opens to "2× name" lines with prices. [Client] each line also shows the product photo next to the quantity.
  - **ادفع نقداً للبائع <amount>** in orange: what the captain pays the store.
  - **المبلغ — تحصيل النقود <amount>**: what the captain collects from the customer.
  - Orange button **خارج للتوصيل**.
  - In the example, the captain pays the store 270, which is the full items total (2 products, 270). The partner photos (§9) show the store collecting 90% of the items total. [Owner, 2026-11-25] Both are right: the amount follows the store's payment option (§8.7, "Who pays whom").
- **Order history** ("طلباتى", back arrow): two date pickers (from, to), an outlined blue "بحث" button; a card per order: "الطلب #500569", a status pill (ملغي red, تم التوصيل green), the store name, "الاجمالى <items count>", a red "تقديم شكوى" button, the date ("Wednesday, 18 November 2026") and the earning in green ("+ 25.0 ج.م"). A grey bottom panel: **اجمالى الارباح** and **عدد الطلبات المكتملة**.
  - Both dates start on today; an empty range shows "لا يوجد طلبات" under بحث. The pickers are the stock Material date dialog (orange header "اختيار التاريخ", الإلغاء / حسنًا). A cancelled card shows no earning. Totals count delivered orders only.
  - Tapping a card opens its details (the card above), without the step button. Once delivered, المبلغ shows **مدفوعة مسبقاً** instead of an amount when nothing was to be collected. The customer card here has no call icons, and the address cuts off with an orange "عرض المزيد".
  - "تقديم شكوى" on a card opens the complaint form titled "ما هو شكواك لطلب رقم 413600#".

**Captured 2026-11-26 [Tawsilty]:**

- **الرئيسية, location off:** blank screen, centred title "يرجى تفعيل الموقع", grey text "لا يمكن عرض الطلبات أو قبولها والموقع متوقف. يرجى تفعيل الموقع لعرض الطلبات القريبة منك.", a full-width orange button "تفعيل الموقع" with a reload icon. The button opens a small white dialog (✕ top corner) with one orange outlined button "تفعيل خدمة الموقع" (crosshair icon), which opens the phone's location settings.
- **الرئيسية, location on:** title **طلباتى** on the right; on the left a green pill switch **نشط** with a white ✓ circle (on duty). With no orders: "لا يوجد طلبات حاليا" and an orange "اعادة التحميل" button with a reload icon. The phone was outside Fayoum, so no offers came; the offer card stays [Open].
- **الطلبات الحالية:** centred title "الطلبات الحالية"; empty: "لا يوجد طلبات حاليا" and the same "اعادة التحميل" button.
- **حسابي:** as above, plus **إعدادات الإشعارات** (bell) under الحساب. فواتيري is a tile only: tapping it opens nothing. The bell opens **الإشعارات** (back arrow, "اليوم" group): white cards with a bell in a lilac circle, "طلب جديد", the date and time, a blue unread dot and a blue edge — one per offer sent to the area.
- **نقاطي:** an orange card "رصيد النقاط" (star icon), "0 نقطة", a progress bar "باقي 240 نقطة للاستبدال", and a translucent box with **قيمة نقاطك** "0.00 ج.م" and **الحد الأدنى للاستبدال** "240 نقطة". Tabs **المكتسبة** / **المنفقة** (orange underline). Empty: a bag icon, "لا توجد نقاط مكتسبة", "اطلب من التطبيق واكسب نقاط مع كل طلب" (المنفقة: tag icon, "لا توجد نقاط منفقة", "استبدل نقاطك بخصومات على طلباتك"). These are the customer's points words; Tawsilty reuses the customer screen.
- **نوبات عملي** → "نوبات العمل المتوفرة" (back arrow): a strip of 7 day chips (letter + date, the selected one orange), "لا توجد نوبات اليوم" when empty. With no shifts on this account, the shift card stays as the client's reference (above).
- **تقديم مقترح:** an illustration, orange "ما هو اقتراحك", a "الاقتراح" field with an underline ("ادخل اقتراحك"), an orange pill "ارسال".
- **تقديم شكوى:** first a small menu "نوع الشكوى": **طلب سابق** (list icon) or **عامة** (chat icon). عامة opens the same form as the suggestion: "ما هو شكواك", "الشكوي", "ادخل شكواك", ارسال. طلب سابق opened nothing on this account.
- **إعدادات حسابي** (also from عرض الملف الشخصي): an orange curved header "اعدادات حسابي" with "حسابي ›", the avatar with a camera badge, then fields الاسم, رقم الهاتف (with "11/11"), البريد الالكترونى, كلمة المرور, then four uploads with a file icon and the Tawsilty logo beside each: **صورة اثبات هويه**, **صورة السجل الرخصة**, **صورة الحالة الجنائيه**, **صورة كتيب السيارة**; dropdowns **نوع المركبة** and **المنطقة** (الفيوم); an orange "حفظ".
- **إعدادات الإشعارات:** "حسابي · اعدادات الخدمات والإشعارات", a big orange bell tile, switches **تفعيل الإشعار** ("إيقاف هذا الخيار يعطل وصول الإشعارات") and **ايقاف رسائل SMS من التطبيق**.

**Rules:**

- **Sign-in** with the phone + password the admin generated (§2); no sign-up. A forgotten password is reset by the admin.
- **Shifts**: the driver cannot start work at any time. The admin sets shift times; the "ابدأ الشفت" button unlocks **30 minutes** before the shift starts. [Client] reference from another app (`client-requests/client-driver-shift-reserved-start-reference-other-app.jpg`): a "نوبة عمل محجوزة" card with "ستبدأ في 9 دقائق", the time range, the place, "عرض على الخريطة", and a "بدء نوبة العمل" button.
- [Owner, 2026-11-25, §15.1 #5] **Schedule:** a global weekly schedule. For each of the 7 days it holds one time range, which may pass midnight, or no shift that day. The admin can give one delivery man his own schedule; without one, he follows the global schedule.
- **Starting:** the delivery man can start from 30 minutes before the shift until 15 minutes after it starts. After that he cannot start it; only the admin can start it for him. Delivery men are paid by delivery fees only, so the early 30 minutes are not counted as shift time.
- When the shift ends, the driver gets no new orders unless they **extend the shift**: +60 minutes each time, at most 3 times (3 hours). Both numbers are admin settings.
- **Offers:** [Owner, 2026-11-25, Phase 13] an order is offered when the store accepts it (قبول), to **every delivery man on shift at once**; the first to accept takes it, and a man may hold as many orders as he accepts. The offer counts down **60 seconds** (an admin setting); when nobody took it, it shows again to all of them. Ignoring an offer is **not** a skip: only pressing "تخطي" counts, and a man who skipped an order does not see it again. The admin can still give any accepted order to a delivery man from الطلبات. (This replaces "then goes to another delivery man" and "an offer left unanswered counts as a skip".)
- [Owner, 2026-12-02; store review R6] **His location orders the offers.** الرئيسية still asks for the location first (above), and now uses it: with each offers request the app sends where the phone is (`x-driver-location: lat,lng`, from a fix up to a minute old, only while the app is open), and every offer gets **"على بعد 2.4 كم منك"** under the store, the nearest first; the popup shows the nearest. The API uses the spot for that answer only: it is never stored and is kept out of the logs. Without a fix, or for "ابعت أي حاجة" (picked up from a zone, not a point) and a store with no map point, the offer has no distance and comes after the others, oldest first. Everyone on shift still sees every offer.
- [Owner, 2026-12-14] **His spot during a delivery (live tracking, §8.8).** From "خارج للتوصيل" until his last order on the way is handed over or cancelled, the app sends where he is: every **10 seconds**, or sooner after **50 m** moved, and keeps sending **with the screen locked or the app in the background**. Android shows a fixed notification while it runs ("وصّل بيشارك موقعك مع العميل لحد ما توصل الطلب"); iPhone shows its blue location pill. It needs only the "while using the app" permission (it starts while the app is open), never "Always". It stops on its own when he has no order on the way, when he signs out, and when the shift ends with nothing in his hands. Outside a delivery nothing is sent (the offers' spot above stays as it was).
- **Where it goes:** the API keeps his latest spot **in memory** and passes it live to the customer of each order he has on the way. It is never written to the logs. Only his **last known spot** is saved, for the admins (§11, §12): one row per delivery man, overwritten, no history. It is saved when his spots stop for **2 minutes**, when a delivery ends, when his shift ends, when the API shuts down, and at most once every **5 minutes** while he moves, so a crash loses at most 5 minutes.
- **Live tracking timings** [Derived, 2026-12-14; all in `packages/shared/src/tracking.ts` `TRACKING`, except the last two in the API's `tracking.service.ts`]:

  | What | Value | Why |
  |---|---|---|
  | The driver app sends his spot | every **10 s**, or sooner after **50 m** moved | Fresh enough for a moving pin without draining his battery or data |
  | …but never sooner than | **5 s** after the last send | The API keeps at most one spot per 5 s per driver; sooner would be dropped |
  | The customer's map calls a spot stale | older than **60 s** | About 6 missed sends: his phone is offline or the app was stopped |
  | "حوالي … دقيقة" | the straight-line km at **20 km/h**, rounded up, at least 1 minute | A motorbike's city average; no paid Google route (§15.2) |
  | His last known spot is saved | after **2 minutes** with no spot | His spots stopped: the delivery ended or his phone went quiet |
  | …and while he moves | at most every **5 minutes** | A crash or restart loses at most 5 minutes |
  | …and at once | when a delivery is delivered or cancelled, at his shift's end, and when the API shuts down | |
  | The API looks for saves due | every **30 s** | |
  | A saved spot leaves the API's memory | **1 hour** after it was sent | Memory stays small; the saved row remains |
  | The customer's map and home card re-check staleness | every **15 s** | |
  | The admins' map list is read again | every **30 s**, with live moves in between from the socket | |
- **Skips**: skipping offers is counted. After **2** skips the driver gets a warning notification; after **3** they are **suspended for 15 minutes**. All three numbers are admin settings. [Owner, 2026-11-25] Only skips in a row count: accepting an order or the end of a block starts the count again.
- **Speed points** [Owner, 2026-11-25]: the time from accepting the offer to delivering it, divided by the store-to-customer km (§8.7), gives his minutes per km. The admin sets levels, for example up to 10 min/km earns X points and up to 12 min/km earns Y. The admin also sets what a point is worth in ج.م, and that cash is added to what the app owes him.
- **Order offer and details**: store name and address, customer name, phone and address, items with prices, what to pay the store and what to collect. Steps: accept → at the store → "خارج للتوصيل" → delivered.
- **Order history** (سجل الطلبات) with a date range and totals, and a complaint button per order. It replaces the earnings screen.
- **Fines and deductions** (الخصومات والغرامات): every deduction with its amount, reason, date and order, so the driver always knows why money was taken.
- **Account**: profile, documents, logout.
- [Owner, 2026-11-26] **فواتيري** is his net earnings: his delivery earnings plus his speed points cash, less his fines. The admin adds fines (amount, reason, maybe an order) and may delete one made by mistake; he is told at once. Speed points stay a balance until the admin marks them paid in cash ("تم الصرف"). His earning on an order is fixed when he takes it, by his own fee rule when he has one (§8.7).
- Built in Phase 24. فواتيري opens nothing in Tawsilty, and نقاطي is the customer's points screen (captured 2026-11-26). Ours keep their pages, since fines and speed points need a place [Derived]. [Open] The dashboard pages, the offer card and the in-shift screens are not captured.

Rebuilt in L9 in the lamha look (2026-11-29, r01–r05). The rules above stay; the look and the Arabic wording move to lamha's.
- **Tabs** [Owner, 2026-11-29]: **الشغل** · الطلبات الحالية · **أرباحي** · حسابي. lamha has three tabs with the trip on الشغل; ours keeps الطلبات الحالية because a delivery man may hold several orders.
- **الشغل** (no map behind it [Owner, 2026-11-29]): lamha's status card with a dot and "لا يعمل" / "متاح، بندوّرلك على طلب" / "عندك عرض مشوار" / "إيقاف مؤقت", and "النوبة لحد … • النهارده: <amount> • N مشوار"; a red bar while blocked; the shift card ("نوبة عمل محجوزة" with the time and the black "بدء نوبة العمل", or "بندوّرلك على مشوار قريب" with "نوبتك … • فاضل N دقيقة", "مد النوبة 60 دقيقة", "فاضل N مرات مد" and "إنهاء النوبة"); then the offers. Empty: "مفيش طلبات دلوقتي" and "حدّث".
- **Offer** (card and popup at the bottom, with the countdown ring): "مشوار جديد #code", the km, the items and the fee in grey, the store's letter logo and the customer's area (or the send places), "ادفع نقداً للبائع" in pen, "هتحصّل كاش <amount> من العميل" on soft yellow or "الطلب مدفوع، مفيش تحصيل", the note, then **تخطّي** and the wider **اقبل المشوار**. [Owner, 2026-11-29] His earning is not shown on the offer (lamha leads with it).
- **Order:** the four stage bars, "روح استلم من" the store, "وصّل لـ" the customer with round call, SMS and WhatsApp buttons, المنتجات, "ادفع نقداً للبائع", "حصّل من العميل" with the cash in large type ("الطلب مدفوع" when nothing is left), and the steps **وصلت المحل** → خارج للتوصيل ("مستني المحل يجهّز الطلب" until ready) → **سلّمت الطلب** in green.
- **سجل الطلبات**, **فواتيري** (a receipt: أرباح التوصيل, نقاط السرعة, الخصومات; "صافي أرباحك" highlighted; then the fines as cards with lamha's warning tile, "بتتخصم من صافي أرباحك"), نقاطي and نوبات عملي take lamha's top bar, paper and white cards. حسابي adds the **الخصومات والغرامات** row with the count (r05).
- [Demo, L9 #26] **أرباحي** (`GET /v1/driver/earnings`): **كشف النهارده** as a receipt ("N مشوار" with his fees, **إكراميات** "بتوصلك كاملة من غير خصم", "ليك النهارده" highlighted); **الأسبوع ده**, a bar per day for the last seven Cairo days (fees and tips; tap one for its total); **مشاوير النهارده** (store ← area, #code • time • km, his fee, "+N إكرامية"). A trip counts on the day it was delivered. [Owner, 2026-11-28] No bonus and no cash pay-in ("معاك كاش … ورّد"); lamha's rating line is left out (riders are not rated).

---

## 11. Features: admin dashboard

Layout follows the Tawsilty admin (`admin.talbatelfayoum.com`, same platform) [Tawsilty]: a right-hand sidebar with search ("ابحث عن شاشة…") and these sections. The client may add more.

| Section | Pages |
|---|---|
| الرئيسية | Overview |
| الطلبات | Orders table: tabs قيد المراجعة · قيد التجهيز · جارية التوصيل · … ; orange header row; columns الكود (#504578) … العمليات (assign captain 🛵, notify 🔔, edit ✎). Under the code, outlined flag pills: "بدون كابتن" (red, no captain yet), "عميل" (purple with a person icon), "ملاحظات" (red); a flagged row gets a red bar beside the code. The middle columns are hidden in the photo [Open]; the demo shows store, customer, total, payment method and captain. Meaning of "عميل": [Open] (the demo uses "first order") |
| العملاء | Customers; الشكاوى والاقتراحات (complaints and suggestions) |
| الموردين | Stores: details, type (restaurant, market, pharmacy, courier), product layout (list/grid) [Client], pickup allowed [Client], fees, minimum order, hours, cover/background [Client] |
| المندوبين | Drivers: accounts, shifts and schedules [Client], skip rules [Client], fines [Client], live status, **live map** [Owner, 2026-12-14] |
| المنتجات والكتالوج | منتجات الموردين (store products), منتجات غير فعالة (inactive products) |
| التسويق والعروض | الإشعارات التفاعلية (push campaigns); banners [Client], home tiles order and images [Client], mart banner target [Client], coupons and offers [Client], lucky wheel prizes [Client], invite rewards |
| التقارير | Reports |
| الإعدادات [Needed] | Zones and delivery fees, the send-anything zone-to-zone prices (L7), service hours, points rules, invite rewards, app content (about, terms, privacy, contact numbers, social links), admin accounts |

The full list of dashboard modules, with sources and phases, is in §1.1.

**Drivers' live map** [Owner, 2026-12-14; phase T5] (المندوبين › الخريطة): a Google map (§8.9) with every delivery man. One on a delivery now (§10) shows live, moving, with his name and the order code(s) he carries. The others show at their **last known spot** in grey with "آخر ظهور <date, time>"; one never seen is listed beside the map as "لا يوجد موقع". A fixed note on the page reads: **"آخر موقع معروف هو المكان اللي وقف فيه تتبع آخر توصيلة للمندوب، مش مكانه دلوقتي. التطبيق بيبعت موقع المندوب أثناء التوصيل بس، مش طول الشيفت."** (tracking during the whole shift is out, §15.2).

**Built in Phase 3:**

- **Sign-in:** one page, `/sign-in`, for admins and partners. Tawsilty's admin sign-in is not captured [Open]; the page uses the app's sign-in words. Customers and drivers are told the dashboard is for admins and stores.
- **Sidebar:** exactly the sections and pages in the Tawsilty photo, plus الإعدادات › حسابات الإدارة (A23) [Needed]. The other §11 pages join the sidebar with their phases. The account's name and "تسجيل الخروج" sit at its foot.
- **حسابات الإدارة:** a table in the orders-table look (orange header row, actions in العمليات). Admins are added with a name and phone; the password is generated and shown once, like partner and driver accounts. Reset password and disable/enable ask first, using the address-delete confirm look (§6.3). An admin cannot reset or disable their own account, and the last enabled admin cannot be disabled.
- **الصلاحيات (A1, §2):** the owner's row says "المالك" and has no actions. "الصلاحيات" (🛡) opens `/settings/admins/<id>`: the keys in the sidebar's sections with Arabic names, "تحديد الكل" per section; what a ticked key needs is ticked with it and locked ("مطلوبة لصلاحية أخرى"). Nobody takes away their own "تعديل الصلاحيات". Resetting the password of, or disabling, another admin needs every key that account has (only the owner may do it to any staff account), so nobody takes over a bigger account. Each change is in سجل التغييرات ("تعديل صلاحيات مسؤول", the keys before and after). [Open: layout ours.]
- **What an account sees follows its keys (A1):** the sidebar lists only the pages it may open (an empty section goes); another page shows "ليس لديك صلاحية لهذه الصفحة"; without الرئيسية it lands on its first page. A store's own app percent and payment option, also in the store form, need "نسب التطبيق" (locked without it). The risky actions are hidden without their key (cancel and assign an order, wallet and points changes, delivery men's actions and تصفير, adding a store and partner accounts, "إرسال إشعار", admin accounts); any other action the account lacks is refused by the API with "ليس لديك صلاحية لهذا، اطلبها من مسؤول". Live events (the support inbox, the drivers' map) and the support-chat pushes reach only the admins with the matching key.
- **The admin bell (A2, items 6 and 6.1)** [Owner, 2026-12-15; layout ours]: a bell beside the logo (in the top bar on a phone) with the unread count. Its list, newest first, shows an icon per kind, the title, a line and "منذ …"; an unread line is tinted; a click marks it read and opens its page (the order in الطلبات, the chat in المحادثات, الشكاوى والاقتراحات); "تحديد الكل كمقروء"; each admin has their own read marks. It rings (the app's new-order sound) and shows a toast once per event: a new order; a customer's or store's message to a chat with nothing unread (the same once-per-burst rule as the phones); a new complaint or suggestion; an order problem: cancelled, rejected by the store, the customer's 30 minutes to approve a price over, a store that has not accepted within **5 minutes**, a platform delivery with no delivery man **10 minutes** after it started preparing (each problem once per order; the minutes in الإعدادات › التنبيهات, 1–240). The admin whose own action raised it (cancelling an order) gets it read, without a ring. An account sees only the kinds its keys open (orders, chats, complaints) and the bell only with "جرس التنبيهات"; every admin on the day it ships gets that key. Browsers play sound only after a click on the page: until then the bell shows "تفعيل الصوت"; a speaker in the list mutes this browser. Alerts are kept 30 days.

**Built in Phase 4:**

- **الموردين:** a table in the orders-table look with type tabs (الكل · المطاعم · ماركت · صيدليات · اطلب دليفري), the partner's phone, fee, minimum order and مفتوح / مغلق / مخفي. "إضافة متجر" is one page:
  - type and product layout (the layout follows the type until changed);
  - cuisines (restaurants only), logo and cover;
  - delivery minutes, fee, minimum order, delivered by, pickup allowed;
  - hours and "مغلق الآن", shown to customers;
  - the partner's name and phone.
  Saving shows the partner's password once, then opens the store. The edit page adds the store's partner accounts (add, reset, disable).
- **Store hours** [Open]: one daily range in Cairo time (a closing time earlier than the opening time runs past midnight; the same time means all day) plus a "مغلق الآن" switch. Tawsilty's hours screen is not captured; per-day hours replace this if it shows them.
- **A store can have more than one partner account** [Derived from §11.2]: making a store makes the first; the store page and the admin's mobile app add more ("and for a partner the store it belongs to").
- **منتجات الموردين:** pick a store; its categories in menu order (add, rename, image for the market grid, move up/down, delete only when empty) and its products (photo, name, category, price, unit, description, the متاح switch). **منتجات غير فعالة:** every store's switched-off products with "تفعيل". Customers still see a switched-off product, greyed with "غير متوفر", and cannot order it (§8.4).
- **أنواع الأكل** and **مربعات الرئيسية** (A12) [Open: names and layout ours]: أنواع الأكل under المنتجات والكتالوج, after Tawsilty's two pages; مربعات الرئيسية under الشاشة الرئيسية (below). Ordered lists with image, edit, delete. A home tile has a row (fixed or sideways), an optional badge and opens one vertical or one pinned store.
- **الشاشة الرئيسية** [Owner, 2026-11-29; name and layout ours] (`docs/phases.md` H1–H6): one sidebar group for everything that shapes the app's home, at `/home-screen/*`: ترتيب الشاشة الرئيسية (H2), مربعات الرئيسية, البنرات المتحركة (the carousel's slides), أقسام الرئيسية الملونة and أشرطة المنتجات (rails). ترتيب الشاشة الرئيسية lists every home block (نقاطي والمحفظة, the tiles, the carousel, the invite card, العروض والكوبونات, each coloured section, each rail) with move up and down and a "ظاهر" switch, saved at once; new sections and rails join at the bottom; the header and the order-in-progress strip are always on top. The banners are one table split into two pages by place. The old paths `/catalog/home-tiles`, `/catalog/home-sections` and `/marketing/banners` redirect.
- [Open] Tawsilty's stores and products admin pages are not captured: they use its orders-table look (orange header row, actions in العمليات) and the address-delete confirm look.
- **Images** are uploaded once from the form (JPEG, PNG or WebP, up to 8 MB; the server cannot read HEIC, so iPhone photos must be sent as JPEG), stored as JPEG at most 1600 px.
- **حلويات** has no vertical of its own (§1 lists it as a home tile): the seed pins it to a dessert store. [Open] whether it becomes a vertical with its own list (Phase 6).
- **Send anything** is seeded as §8.12 says; its product's terms after the first line are not captured [Open] and are written by the admin.

**Account creation** (الموردين and المندوبين): "إضافة" creates the partner or driver account with name and phone; the generated password is shown once with a copy button; "إعادة تعيين كلمة المرور" generates a new one; an account can be disabled (§2).

### 11.1 Partner area (`/partner`) [Client]

The restaurant's own part of the web dashboard. Same look as the admin area, its own sidebar, and only the signed-in partner's store:

| Page | What it covers |
|---|---|
| الطلبات | Live incoming orders, accept, prepare, ready for pickup, details, previous orders |
| المنتجات | Categories and products, prices, images, availability on/off |
| المتجر | Opening hours, open/closed now, cover |
| التقارير | The store's sales and orders |
| الحساب | Profile and sign out |

**New-order ring (A3, item 7)** [Owner, 2026-12-15]: like the partner app, الطلبات plays the app's new-order sound again and again while a new order (قيد المراجعة) has not been seen: answered, its popup closed, or its details opened; the tab's title blinks "(N) طلب جديد". Browsers play sound only after a click on the page: "تفعيل الصوت" sits beside "متصل" until then (any click works), then a speaker mutes it in this browser (the same choice as the admin bell).

**What a partner may edit** (decided 2026-11-23), the same in the mobile app and in `/partner`:

| Partner edits | Only the admin sets |
|---|---|
| Opening hours, open/closed now, cover image, product prices, product availability (and products and categories) | Delivery fee, minimum order, store type, product layout, pickup permission, delivered by, zone |

### 11.2 Admin in the mobile app [Client]

An admin who signs in to the mobile app gets one area only: **accounts**. It lists partner and driver accounts with search, and offers the same actions as the dashboard: create a partner or driver account (name, phone, and for a partner the store it belongs to), show the generated password once with copy and share, reset the password, disable or enable. Everything else stays on the web dashboard.

L12 (#15): a **الدعم** tab between الحسابات and حسابي, with the count of chats waiting on an answer: the customers' chats (مفتوحة · مغلقة), each with its last message and unread count; a chat shows the customer's name and phone, the messages live, the answer box, and إغلاق المحادثة / إعادة فتح (§8.14). The dashboard's العملاء › المحادثات does the same, with the customer's phone and WhatsApp and an attached order's store, status and total.

Built in Phase 4 (partners; drivers join in Phase 13): "الحسابات" with a search by name, phone or store; cards with the name, store, phone, "موقوف", and the reset and disable/enable icons (both confirm first in the address-delete look). "إضافة حساب" opens a sheet: pick the store (searchable radio list), name, phone. The password sheet has "نسخ" and "مشاركة" (the phone and password as a message). [Open] Tawsilty has no such screen; it uses the account screen's cards and sheets.

Rebuilt in L11 in the lamha look (2026-11-29). lamha has no admin screen, so it is made from lamha's parts and keeps the words above: the top bar "الحسابات" with the count of the listed accounts ("3 حساب", or "3 حساب • 1 موقوف", like p03's "9 صنف • 1 خلصان"), the segmented tabs الموردين · المندوبين, p03's search, a white card per account on paper (a letter logo, the name, the store, the phone, the "موقوف" or "في الشفت" tag, the reset and disable/enable buttons), and "إضافة حساب" at the bottom. The new-account sheet lists the stores as a white radio list with their logos; the password sheet shows the phone and the password in a dashed box. حسابي is the shared account screen (L5).

---

## 12. Data model

First draft; each phase finalises its tables.

- `users` (phone, password hash, name, email, gender, region, role, locale, invite code, invited_by, store_id for partners, session_version), `otp_codes`, `refresh_tokens` (with the session_version it was issued under)
- `addresses` (label, type, building, apartment, floor, street, landmark, phone, lat/lng, is_default)
- `zones` (delivery areas; Phase 8, with each store's zone and location)
- `home_tiles` (label, image, badge, row fixed/scroll, order, target vertical or store) (built in Phase 4)
- `stores` (vertical, name, logo, cover, delivery minutes, fee, minimum order, delivered_by, layout, pickup_allowed, opens_at, closes_at, closed_now, active), `store_categories` (name, image, order, parent for a sub-category), `products` (category, name, description, price, unit, image, active, order), `cuisines` (name, image, order), `store_cuisines` (built in Phase 4; ratings come from `ratings`, Phase 15)
- `product_option_groups` (title, required, max choices, order), `product_options` (name, price change, order), `product_ingredients` (name, order), `favorite_stores` (customer, store) (built in Phase 7)
- `carts`, `cart_lines`
- `orders` (customer, store, driver, address, mode delivery/pickup, scheduled time, status, items total, delivery fee (no service fee: owner, 2026-11-25), payment-method fee, discount and its source (coupon or invite credit), customer total, payment method, store commission and the amount the store collects from the captain, note), `order_lines`, `order_events` (status history)
- `ratings` (stars, tags, text)
- `tickets` (complaints, suggestions, order problems)
- `support_chats` (one per customer: status, unread on each side, last message), `support_messages` (sender, text, photos, attached order), `faqs` (question, answer, shown, order) (L12)
- `wallet_transactions` (add/deduct, reason), `points_transactions`, `invites`
- `coupons`, `offers`, `banners`, `wheel_prizes`, `wheel_spins`
- `prescriptions` (pharmacy uploads)
- `drivers` (vehicle, documents, status, his own fee rule), `shifts`, `shift_sessions`, `skips`, `suspensions`, `driver_fines`, `driver_payouts` (speed points paid in cash); on `orders`, his earning, when he took it, his minutes per km and speed points; on `drivers`, his **last known spot** (`last_lat`, `last_lng`, `last_seen_at`; one overwritten value, no history, admins only; live tracking, §10) [Owner, 2026-12-14]
- `notifications`, `push_tokens`, `campaigns`
- `settings` (one row per admin setting, e.g. shift rules)

---

## 13. API

REST under `/v1`, Swagger at `/docs`, socket.io for live order status and, while an order is جارية التوصيل, the delivery man's spot to its customer (live tracking, §8.8, §10; kept in memory, only his last known spot is saved for the admins). The offers' spot (§10) is still used for that answer only. Modules follow the features: `auth`, `me`, `addresses`, `catalog` (verticals, stores, products, search), `cart`, `orders`, `ratings`, `support`, `wallet`, `points`, `invites`, `marketing` (banners, coupons, offers, wheel), `pharmacy`, `partner`, `driver` (shifts, offers, skips, fines), `notifications`, `admin/*`. Endpoints are listed in each phase.

**Staff permissions (A1).** Every `/v1/admin/*` route names the permission keys that open it (`@Permission`, any one of them; shared lists such as the stores list name every page that reads them). A global guard checks them for admins after the role check: the owner passes, anyone else needs a key, read fresh on every call; an `/admin` route without keys is refused, and a test fails the build when one is missing. 403 `NO_PERMISSION` when the key is missing. Image upload (`POST /admin/uploads`) is open to any admin. `GET /v1/me` adds `isOwner` and `permissions` for admins. `GET`/`PUT /v1/admin/admins/:id/permissions` (`staff.permissions`): `{ keys }`, saved with what they need, unknown keys dropped; 403 `OWNER_ACCOUNT` for the owner (also on reset and disable), 403 `NO_PERMISSION` on reset and disable of an account holding a key the caller lacks, and on creating or editing a store with a changed `appPercent` or `payoutOption` without `stores.commissions`, 400 `OWN_ACCOUNT` when taking away your own `staff.permissions`. The key catalog and its Arabic names live in `packages/shared/src/permissions.ts`.

**Drivers' chat (B1).** `/v1/me/support/chat` takes drivers too (`/v1/me/uploads` as well, for the photos); a thread's `party` (`customer` or `driver`) is set from the account's role on its first message, and `customer_id` holds the driver's id for his thread. `GET /v1/admin/support/chats?party=&status=&offset=`: one side (403 without its read key) or, without `party`, every side the account may read; each row has `party`. `GET /v1/admin/support/chats/unread`: `{ customer?, driver? }`, threads with unread messages, only the sides the account may read. `POST /v1/admin/support/chats/photos` (a reply key): one private photo; `POST …/:id/messages` takes `{ text, photos? }` (words, up to 3 photos, or both). Reading, answering, marking read and closing a thread check its side's key (403). Live: `support:chat` goes to the admins with the side's read key; `support:message` reaches a driver too. Migration 0058 adds `support_chats.party` and gives the drivers' keys to every admin who had the customers' ones.

**Admin bell (A2).** `GET /v1/admin/alerts?before=` (`notifications.read`): the newest 50 this account's keys can see (`chat_message` → `chats.customers.read`, `driver_chat_message` → `chats.drivers.read` (B1), `ticket_new` → `tickets.read`, `order_new` and `order_problem` → `orders.read`), each with `read`, plus `unread` and `next`. `POST /v1/admin/alerts/:id/read` and `POST /v1/admin/alerts/read-all` (204; 404 for an alert the account cannot see). `GET`/`PATCH /v1/admin/alerts/settings` (`notifications.settings`): `storeAcceptMinutes`, `driverWaitMinutes`, whole minutes 1–240, audited. Live: `admin:alert` `{ alert, readBy }` to the admins with the kind's key. `GET /v1/admin/orders?id=` lists one order (the bell's link). An every-minute job raises the late-store and no-driver alerts, each once per order (`orders.store_late_alerted_at`, `no_driver_alerted_at`); the hourly sweep deletes alerts after 30 days.

---

## 14. Non-functional requirements

- Arabic RTL first; every screen works in English LTR too. Checked in L13 (2026-11-29) on every role's main screens from the web build: the layout mirrors, arrows point the right way, every app text has its English. Store, product and category names, the FAQ and other admin-typed content stay as the admin wrote them. English counts take their one or many form ("1 account", "3 accounts"; a text holds "one|many"), and lists join with the language's comma ("، " / ", ").
- Cold start under 3 s on a mid-range Android; lists scroll at 60 fps.
- Loading, empty and error states on every screen (Tawsilty's empty-state pattern, §6.3).
- Prices and totals are computed on the server; the app never trusts its own totals.
- Rate limits on sign-in, OTP and invite routes.
- **nginx in front of the API** [load test, 2026-12-03]: up to 8,192 connections per worker (`deploy/nginx-limits.sh`, applied by every deploy; Ubuntu's 768 refused live sockets after about 3,000). Per client address only a flood limit, 300 requests a second (burst 600), because mobile carriers put many phones behind one address; photo uploads 30 a second; sign-in and codes keep the API's own limit above. JSON over 1 KB is gzipped (the store list 89 KB → 4 KB, home 25 KB → 3 KB). Idle connections to the API are reused (keepalive), closed by nginx after 4 s, before Node's 5 s.
- **Accounts made on the server** [Owner, 2026-12-03: the first admin of an empty database, and store review accounts of every kind]. `node dist/core/db/create-account-cli.js --role admin|partner|driver|customer --phone 01xxxxxxxxx --first <name> [--last <name>] [--email <email>] [--store <id>]` in the API container adds the account with a generated password, printed once. A customer needs an email (sign-in codes go there); a partner needs the id of an existing store (made in the dashboard); a driver gets his driver record, as when an admin makes him.
- **Catalog kept in memory** [Owner, 2026-12-03: 30 s; load test: home, store lists, store pages and search were 60% of the server's work, the same for everyone in a zone]. The API keeps the home per zone, each store list per query, each search per word, scope and zone, and each store page for `CATALOG_CACHE_SECONDS` (default 30; 0 in tests). An admin's or store's edit (stores, products, banners, sections, layout, offers, open or closed) shows in the apps within 30 s. What belongs to one customer is worked out on every call: their address and its zone, the delivery fee to it, and a store's vouchers for them. Callers that come while a page is being read wait for that one read. Each API process keeps its own copy.
- Personal data (phones, addresses) only shown to the people who need it (the driver sees the customer's phone only during an active order).
- **App version check** [Owner, 2026-11-29: in the first build users install; built in L13]. The app sends its store build (Android's versionCode, iOS's buildNumber, from `app.config.ts`; CI sets it to main's commit count, shown in each run's summary) and platform on every call (`X-App-Build`, `X-App-Platform`). Each platform's **lowest working build** and **latest build** are set in the API's code, `apps/api/src/modules/app-version/app-version.policy.ts`, and change with a deploy [Owner, 2026-11-29: not an admin setting; no link]; a policy with the latest below the lowest stops the API at boot. Below the lowest, the API answers every call except `GET /v1/app/version-policy` and `/v1/health` with **426 UPGRADE_REQUIRED**, before any sign-in check, and the app shows "حدّث التطبيق" ("النسخة دي مبقتش شغالة. حدّث وصّل من المتجر اللي نزّلته منه عشان تكمل.") over everything, the offline screen too, with no button: nothing closes it, and nobody is sent anywhere; the user updates from the store they installed from. Below the latest, the app says once per new build "في نسخة جديدة" ("في نسخة أحدث من وصّل. حدّثها من المتجر لما تحب.", "تمام"). It checks when it opens and each time it comes back to the front. Calls without a build (the dashboard, the web build used for screenshots) are never refused. Both platforms ship at 1/1 (nobody told). To release: ship the build, raise latestBuild to its number and deploy; raise minBuild only when older builds must stop, never above a build people can get from the store. Migration 0034 made an admin table for it; 0035 drops it.
- **App versions report** [Owner, 2026-12-02: to know how many people are still on an old build before raising minBuild; a page under التقارير; every account type that uses the app]. Each account keeps its last build, platform and when it last called with them (`users.app_build`, `app_platform`, `app_seen_at`, migration 0050). The API writes them from the `X-App-Build` and `X-App-Platform` of a signed-in call, **at most once every 6 hours** for the same build and platform [Owner, 2026-12-02: 6 hours], and at once when the build or platform changes (the user updated); the write leaves `updated_at` alone. Calls without a usable build (the dashboard), guests (no account) and builds already refused (426) are not recorded. التقارير › إصدارات التطبيق (`GET /v1/admin/reports/app-versions`, admin only) counts the customers, drivers and partners (not admins, not deleted accounts) seen in the last **30 days**, one row per platform and build, newest first: each role in its own column, the total, the build's state against the policy now (محظور، محتاج تحديث، أحدث نسخة), and how many accounts are on older builds of that platform, which is how many a minBuild of that build would lock out. Cards per platform: active accounts, on the latest build, on an older one.

---

## 15. Open decisions and out of scope

### 15.1 Open decisions

| # | Decision | Status (owner, 2026-11-23) | Blocks |
|---|---|---|---|
| 1 | ~~SMS provider for OTP~~ | **Decided:** no SMS. Codes go by email through Gmail SMTP (§8.1). | — |
| 2 | ~~Payment methods at checkout and the e-wallet top-up provider~~ | **Excluded for now:** cash on delivery only; card, e-wallet and wallet top-up are not built (§8.7, §8.15). | — |
| 3 | ~~Delivery fee rules~~ | **Decided (2026-11-25):** base fee for a base distance, then a fee per started km, measured in a straight line from store to customer. These are admin settings; a delivery man's own values change only his earnings (§8.7). | — |
| 4 | ~~Points earn rate and EGP value~~ | **Decided (2026-11-25):** one admin rate for earning and spending; only cash paid for items earns points; points can pay the whole order, fee included; minimum to spend 100; points never expire. Delivery men earn speed points by level, paid in cash (§8.16, §10). | — |
| 5 | ~~Shift, skip and suspension defaults~~ | **Decided (2026-11-25):** a weekly schedule with a per-driver override; he can start from 30 min before until 15 min after the shift starts; extend by 60 min, at most 3 times; offers wait 60 s; warning after 2 skips, 15-minute block after 3. All admin settings (§10). Changed before Phase 13: every man on shift sees an offer at once, it shows again after 60 s, and only "تخطي" counts as a skip (in a row). | — |
| 6 | ~~Production server and domain~~ | **Decided:** everything stays local until the first real mobile build; the owner then provides a VPS. | Deploy (Phase 2), moved to just before that build |
| 7 | ~~Push provider~~ | **Decided:** Expo push service, called over its HTTP API with no SDK, as in the Maqar project. | — |
| 8 | App identity | **Partly decided (owner, 2026-11-26):** the name **وصّل** / **Wassal**, the package and bundle ID `com.bittech.wassal` ([Owner, 2026-12-04] `com.wassal.app` was taken on Google Play), the logo ([Owner, 2026-12-03] one logo for everything, Arabic and English: `docs/brand/logo.png`, وصّل, Wassal and the tagline "من الأبلكيشن لحد بابك", on white since 2026-12-07) and its colours: orange `#D04702`, amber `#F2A922`, cream `#FBF7EE`. **Still open:** the footer credit; who owns the Google Play and Apple developer accounts. | Store release (Phase 26) |
| 9 | Screens not captured yet. The WhatsApp export (read 2026-11-23) brought the customer's delivered order details and rating screen (§8.8) and three driver screens (§10); a delivery man's account (2026-11-26) brought the rest of the driver side outside a shift. Still missing: the partner products and account screens, the driver offer card and in-shift screens, and admin pages beyond the orders list. Live tracking is in scope since 2026-12-14 (§8.8). | Partly cleared | Phases 12, 13, 25 |
| 10 | ~~Lucky wheel~~ | **Excluded for now.** Tawsilty has none; the client sent a reference from another app (`client-requests/client-lucky-wheel-reference-other-app.jpg`: "لفة الحظ", 8 prizes of points, discounts and free delivery, "لف العجلة", "متبقي 1 لفة اليوم"). | — |
| 11 | ~~What the captain pays the store~~ | **Decided (2026-11-25):** three admin options, set globally or per store: the full items total; the items total minus the app's percentage; or nothing, with the app paying the store later (§8.7). | — |

### 15.2 Out of scope (until this file says otherwise)

- Dark mode.
- Tablet and desktop layouts for the mobile app.
- Ride-hailing (ZTechX's other "توصيلة" app).
- ~~Live order tracking~~: in scope since 2026-12-14 (§8.8, §10).
- Road routes and arrival times from Google (Directions, Distance Matrix): paid per call; the straight line and a 20 km/h estimate are used instead [Owner, 2026-12-14] (§8.8).
- The delivery man's photo, vehicle, plate number, and a customer chat with him [Owner, 2026-12-14].
- Tracking the delivery man during his whole shift (outside a delivery) [Owner, 2026-12-14]: not built, so the admins' "last known spot" is where his last delivery's tracking stopped (§11).

---

## 16. Reference material

- `.impeccable/phone/`: 125 Tawsilty screenshots, git-ignored, sorted into `customer/<area>/`, `partner/`, `driver/`, `admin/` and `client-requests/`, each file named after what it shows. `.impeccable/phone/INDEX.md` lists them all; open only the ones a task needs.
- `whatsapp-export/`: the client's WhatsApp chat with all its media (the full chat file plus about 1,000 files). Git-ignored. The useful Tawsilty screens from it are copied into `.impeccable/phone/`.
- `apps/demo`: the approved clickable demo.
- Tawsilty admin photo: sidebar and orders table (§11).

---

## 17. Change log

| Date | Change |
|---|---|
| 2026-11-23 | First version. One mobile build for all three roles; design follows Tawsilty; ports 3000 (dashboard), 3001 (demo), 3002 (mobile), 4000 (API). |
| 2026-11-23 | §5.1 added: identity in `app.config.ts` (placeholders), manual-only build workflows, our own Android upload key. §15.1 #8 widened to the full app identity. |
| 2026-11-23 | §1.1 module map added: 21 customer, 6 partner, 8 driver, 4 shared and 23 dashboard modules, each with its section, source and phase. New tag [Needed]. |
| 2026-11-23 | Partner and driver accounts are generated by an admin (password shown once, reset by the admin, no sign-up). Partners manage their store from the mobile app and from the web dashboard's partner area `/partner` (§11.1, modules W1–W5). |
| 2026-11-23 | Admins can also create, reset and disable partner and driver accounts from the mobile app (§11.2, modules M1–M2); the app now has four roles. What a partner may edit is decided (§11.1). Repo renamed to `lamha-app`. |
| 2026-11-23 | Second phone capture (open stores in Fayoum): checkout (§8.7) is no longer open; product options and removable ingredients (§8.5); restaurant vs. market store layouts and vouchers (§8.4); offers screen (§8.10); pharmacy request screen (§8.11); send-anything is a 1 ج.م product (§8.12); search results (§8.13); home sections and badges (§6.3, §8.2). |
| 2026-11-23 | Partner app from the owner's photos (§9): tabs الرئيسية · طلباتى · منتجات · حسابي, new-orders list, accept/reject popup, order details with the money breakdown and "استلم من المندوب" (10% commission), "تم التجهيز". Client: the store sees the payment method. Admin orders table details (§11). Screenshots sorted into folders with an index (§16). |
| 2026-11-23 | Owner's decisions (§15.1): sign-in codes by email through Gmail, no SMS (§8.1); cash only, with card, e-wallet and wallet top-up excluded for now (§8.7, §8.15); local only until the first real mobile build; Expo push; lucky wheel excluded for now (#10). Missing screens wait for the owner's WhatsApp export. |
| 2026-11-23 | Read the client's WhatsApp from 2026-11-22 17:28 on (§16): Tawsilty delivered order details and rating screen (§8.8), driver tabs, account, order details and order history (§10), invite reward is an admin setting (§8.2). New open item: what the captain pays the store (§15.1 #11). |
| 2026-11-23 | Phase 0 done: §6.1 ink, ink-2 and danger measured (`#1F1F1F`, `#8A8A8A`, `#F44336`); §6.3 the two confirm-dialog looks and the double-circle empty state, from the screenshots. |
| 2026-11-23 | Phase 1 done (§8.1): the app opens on sign-in [Derived]; the uncaptured sign-in, sign-up step 1, forgot and new-password screens follow Tawsilty's sign-up pattern [Open]; errors are codes the app translates; admins also get the حسابي tab to sign out; profile phone change and avatar photo [Open]. |
| 2026-11-23 | Phase 3 done (§11): one `/sign-in` for admins and partners [Open look]; the admin sidebar as in the Tawsilty photo plus حسابات الإدارة (A23); the partner sidebar (§11.1); admin accounts with a generated password shown once. The partner store guard moves to Phase 4, with the stores. |
| 2026-11-24 | Phase 4 done (§11, §11.2, §12): stores with their partner accounts (a store may have several), categories, products, inactive products, cuisines and home tiles in the dashboard; the admin's الحسابات tab in the app. Stand-ins marked [Open]: one daily hours range, the stores and products admin pages, the أنواع الأكل and مربعات الرئيسية names, the accounts tab, حلويات as a pinned store, the send-anything terms. `verticals` became `home_tiles`; zones move to Phase 8, product options to Phase 7. |
| 2026-11-24 | Phase 5 done (§8.2): the customer home with the header, rotating search, tiles and invite card. Stand-ins marked [Open]: the address line until Phase 8, and the closed invite card staying hidden. |
| 2026-11-24 | Phase 6 done (§8.3, §8.13): store lists with the cuisine circles, chips, sort and rating sheets, closed look and empty state; search with tabs, suggestions and results. Stand-ins marked [Open]: توصيل سريع as 30 minutes or less, the darkened closed picture, the no-results screen, "في <type>" suggestions. Offer chips and badges wait for Phase 20. |
| 2026-11-24 | Phase 7 done (§8.4, §8.5, §8.14, §12): the store page in both layouts, category pages with sub-categories, the product sheet with option groups, removable ingredients and "تُطلب معًا", the bottom bar, favourites; the admin sets choices and sub-categories. Stand-ins marked [Open]: the in-memory cart until Phase 10, the store search as a category page, optional and multi-choice groups, "تُطلب معًا" as the next items of the menu. Store offer cards and rails wait for Phase 20. |
| 2026-11-24 | CodeRabbit review of Phases 0–7 (§8.1, §11, §12): sessions end through a per-account session version (reset, disable, deletion, copied token), reset tickets work once and only for their account, code tries are counted before the check, the last enabled admin cannot be disabled (`LAST_ADMIN`), Arabic-keyboard digits in the code boxes. Both apps drop answers that arrive after sign-out and start an empty data cache for each account. The app shows a retry when the server cannot be reached at launch [Open]. Dashboard dialogs keep keyboard focus inside. |
| 2026-11-24 | Third phone capture (signed out, offline, store details): screens built from it. §8.1: the welcome screen and one phone step for every role (`POST /v1/auth/phone`), "أهلاً بعودتك", "إسترجاع بيانات الدخول" and "كلمة مرور الحساب" with the confirm field; the new-phone email step stays [Open] (no SMS: codes go by email). The no-connection screen. §8.4: the store's "البحث" page, switched-off products greyed with "غير متوفر" (no longer hidden, §11), "لا توجد منتجات حاليا", "مجاني" for a 0 fee, the heart and "التوصيل بواسطة" confirmed. §8.13: the no-results screen and "في المتاجر". §8.14: the phone change by an emailed code and the avatar photo (`/v1/me/phone`, `/v1/me/avatar`, migration 0004), the sign-out confirm (§6.3 third dialog look), favourites newest first confirmed. |
| 2026-11-24 | CodeRabbit round 2 (§8.4, §8.5, §8.13, §11, §12): partner search matches the full name; search lists every store with a matching product (not only those among the first 200 products); category changes of one store run one at a time and a main category with sub-categories cannot be deleted even by a racing request (migration 0005, `CATEGORY_NOT_EMPTY`); saving a product with unchanged choices keeps their ids; a growing cart line takes the current price; HEIC is no longer offered (the server cannot read it); the seed's catalog runs in one transaction. Apps: a late launch restore or sign-in no longer overrides a newer sign-in or sign-out; the dashboard keeps a session the browser would not store when it renews it; dashboard Save waits for an image upload; the store picker and the cuisines list show a retry when they fail. |
| 2026-11-24 | Phase 8 built (§8.2, §8.3, §8.9, §11): delivery zones outlined in the dashboard (الإعدادات › المناطق), each store's zone and location, saved addresses (migration 0006) with the sheet, map picker and form, store lists and search limited to the chosen address's zone, "الأقرب إليك" by distance. Stand-ins marked [Open]: no Google Maps key yet (a stand-in instead of the map on Android), the confirm zoom level, the uncaptured wording and the dashboard map. |
| 2026-11-24 | Project review, batch A (§8.1, §8.9, §8.14, §14): a new email needs a code sent to it (`/v1/me/email`, migration 0007); reset codes die with an email change; phone-change codes are per account; a 30-second refresh retry; account deletion is one transaction and address writes lock the account; clashing writes answer 409; update forms refuse null for required fields; production refuses to start without mail; `TRUST_PROXY`. |
| 2026-11-24 | Project review, batch A2 (§8.14, §14): data that has served its purpose goes. A replaced or deleted profile photo's file is removed; deleting an account also removes its favourites and the codes sent to its phone or email; an hourly sweep deletes codes a day after they expire and refresh tokens past their expiry (revoked ones stay until then, for the reuse alarm). |
| 2026-11-24 | Project review, batch B (§8.9, §8.13, §11): an address in a switched-off zone lists no stores, search or suggestions; search and suggestions limit by the chosen address's zone before their own limits (suggestions now take `addressId`); a zone outline with repeated corners, no area or crossing edges is refused (`ZONE_SHAPE`); every store has a delivery zone [Owner, review F21]: the store form needs one and the API refuses a store without it. |
| 2026-11-24 | Project review, batch C (§8.4, §8.9, §8.13, §8.14): the cart empties on sign-in and sign-out; sign-out clears the phone first, then tells the server; when the saved addresses cannot load, store lists, search and the sheet say "تعذر تحميل العناوين" with a retry (never every store); a list never keeps another address's stores while loading; the edit screen says "العنوان غير موجود" for a gone address; the map keeps a spot the customer moved to when the location fix comes late, shows the banner when no fix can be had, rechecks on return from settings, and its plus code always matches the pin; the form waits for "التوصيل متاح" ("جارٍ التحقق من التوصيل…", "تعذر التحقق من التوصيل" with a retry); a late save never chooses for another account; a search product opens its store on that product's sheet; search boxes stop at the API's 100 characters; a failed heart says so. New wording not captured from Tawsilty [Open]. |
| 2026-11-24 | Project review, batch D (§5, §5.1): the dashboard reads the root `.env` (NEXT_PUBLIC_API_URL) in dev and build; the seed refuses to run in production; the AAB build refuses the placeholder app ID and any API URL that is not `https://<host>/v1` or is local; the iOS archive fails on xcodebuild's own exit status and checks the app's Info.plist; `.env.example` and the README cover NODE_ENV, CORS_ORIGINS, TRUST_PROXY, production mail, the phone's Wi-Fi address, migrations, the seed and the test databases. |
| 2026-11-24 | Project review, batch E (§5, §11, §14): the dashboard no longer keeps any token in localStorage [Owner, review F11]. With the `X-Session: cookie` header (dashboard only) the API puts the refresh token in an HttpOnly, SameSite=Strict cookie `tawsela_rt` on `/v1/auth` (Secure in production) and leaves it out of the body; refresh and sign-out read it from there. The page keeps the account and the 15-minute access token in memory, signs in again from the cookie on load, and tells its other tabs about sign-in and sign-out. The old localStorage entry is removed. Two renewals of one token at the same moment (two tabs) both go through. Production needs the dashboard and the API on the same site (for example dashboard.<domain> and api.<domain>) and the dashboard's origin in CORS_ORIGINS. The phone app is unchanged. |
| 2026-11-24 | Project review F70 [Owner]: الإعدادات › سجل التغييرات (`/settings/audit`, `GET /v1/admin/audit`, migration 0008 `audit_log`). Every admin change to admin accounts, partner accounts (create, password reset, disable or enable), stores (create, and each save with the fields it sent, availability included) and zones (create, edit; the outline as its corner count) is recorded with the admin, the time and the target, by the names they had then. Generated passwords are never recorded. Newest first, 50 at a time with "عرض المزيد". Kept for good until the owner sets a retention [Open]; the page's name and wording are ours [Open]. Also: store builds run from main only and refuse a bad build number (F56); `db:push` removed (F68). |
| 2026-11-25 | Phases renumbered [Owner]: "8a" (English LTR and the language switch) is now Phase 9, and every later phase moves up one (Cart 10 … Release 26). Every phase reference here, in `docs/phases.md` and in code comments follows; §15.1 decision numbers and § section numbers are unchanged. |
| 2026-11-25 | Phase 10 cart (§8.6, §12): migration 0009 stores one cart per customer and persists its lines, note and fulfillment choice. Store changes require confirmation, prices come from the catalog, and checkout readiness checks availability and the minimum order. Pickup is offered only where allowed. Uncaptured details are listed in the phase plan. |
| 2026-11-25 | Owner's decisions (§15.1 #3, #4, #5, #11): the delivery fee by straight-line distance, with a per-driver override for his earnings only (§8.7); three per-store options for who pays whom (§8.7); customer points rules and the delivery man's speed points (§8.16, §10); the weekly shift schedule, start window, extend limit, offer timeout and skip rules (§10). Live tracking is out of scope (§8.8, §15.2). |
| 2026-11-25 | Owner, before Phase 11 (§8.7): no service fee ("رسوم الخدمة" line removed); later delivery is today only, in half-hour slots until the store closes; the wallet and coupon sections stay hidden until Phases 17 and 20; stores delivering with their own people use the same fee rule. |
| 2026-11-25 | Phase 11 built (§8.6, §8.7, §8.8, §11): checkout with the distance fee, the map confirm, today's later slots and cash on delivery; orders with their amounts and who pays whom fixed when placed; الإعدادات › رسوم التوصيل والدفع; the store's own payment option; الطلبات table; طلباتي list. Uncaptured wording marked [Open] in the phase plan. [Derived] option 3 still takes the app's percentage before the app pays the store. |
| 2026-11-25 | Phase 12 built (§9, §11.1, §12 S3): the store's orders in the partner app and `/partner`, live over socket.io (a partner hears only their store); قبول, رفض, تم التجهيز, and تم الاستلام for a pickup [Owner], each step once and kept in the history; the new-order popup (vibration now, ring with Phase 16); the details with "استلم من المندوب"; طلباتى by status; the menu with the متاح switch; hours, مغلق الآن and the cover for the partner; "الطلبات اللي اتعملت" ([Derived] delivered orders). Print on `/partner` only. Uncaptured screens marked [Open] in the phase plan. |
| 2026-11-25 | Phase 13 built (§9, §10, §11, §11.2, §12 S3), migration 0012: delivery men accounts in المندوبين and the admin's app; the global week and the rules in المندوبين › نوبات العمل والقواعد, and one man's own week; starting a shift (30 min before to 15 min after), extending and ending it, the admin starting it late; offers to every man on shift at once over the live socket, the first to accept takes it, shown again after 60 s, only "تخطي" counts (in a row), warning and block [Owner]; وصلت للمتجر, خارج للتوصيل (once ready) and تم التوصيل; the admin's 🛵 in الطلبات; a store delivering itself sends its orders out and closes them [Owner]. Uncaptured screens marked [Open] in the phase plan. |
| 2026-11-25 | Phase 14 built (§8.8, §12 S3), migration 0013: تفاصيل الطلب as in the photo (no service fee); the order's steps while it runs [Open], refreshed live for the customer; "اطلب تاني" inside the details once the order is over [Derived], with another store's cart asked first and missing items left out. |
| 2026-11-25 | Phase 15 built (§8.8, §8.14, §11), migration 0014: the rating screen as in the photo with the owner's split (1-3 bad, 4-5 good), opened once by itself after delivery and from the details; the store's average in the lists; complaints (عامة or a past order, and from the order's details) and suggestions; التواصل معنا from the admin's numbers; الشكاوى والاقتراحات (mark done, no in-app reply) and أرقام التواصل in the dashboard [Owner]. Good chips and star words 2-5 marked [Open]. |
| 2026-11-25 | Phase 16 built (§8.14, §9, §10, §11, §15.1 #7), migration 0015: push through Expo's HTTP API with no SDK; tokens per phone; الإشعارات with the unread dot; إعدادات الإشعارات (تفعيل الإشعار only); the owner's push events; الإشعارات التفاعلية sent now to every customer or one zone [Owner]. Real pushes wait for the Expo project ID [Open]. |
| 2026-11-26 | Phase 17 built (§8.15, §8.7, §9, §10, §11 A3, A5), migration 0016: حركة المحفظة as in the photos without top-up; محفظتي on حسابي; "رصيدك" at checkout paying as much as the wallet holds [Owner]; a rejected order's wallet money back at once [Owner]; the delivery man collects the cash part only, the app owes him the rest [Owner]; العملاء in the dashboard with add and deduct, never below 0 [Owner]. The movement rows and the العملاء page are not captured [Open]. |
| 2026-11-26 | Phase 18 built (§8.16, §8.2, §8.7, §11 A5, A21), migration 0017: نقاطي as in the photo; نقاطي on حسابي and "استخدم ووفر" on الرئيسية; two point settings [Owner] in الإعدادات › النقاط; points earned on the items once delivered, the wallet counting as cash [Owner]; spent at checkout after the wallet [Owner], down to the minimum; a rejected order's points back; the admin adds or deducts points in العملاء. The delivery man's speed points moved to Phase 24 [Owner]. |
| 2026-11-26 | Phase 19 built (§8.17, §8.1, §8.2, §8.14, §11 A17), migration 0018: ادعُ أصدقاءك as in the photos; حسابي's invite card; Tawsilty's rules as admin settings [Owner] with the cap in ج.م [Owner] and an expiry switch [Owner]; the friend's welcome money at sign-up; the inviter's reward on the friend's first delivered order in time; invite money kept piece by piece in the wallet, first to pay, within its per-order limit, for restaurant and market orders only, back on a rejection, and taken out when it expires. The friends' rows are not captured [Open]. |
| 2026-11-26 | Phase 20 built (§8.2, §8.3, §8.4, §8.7, §8.10, §11 A14–A15), migration 0019: one kind of code for قسائم and checkout coupons [Owner], made by the admin only [Owner], an amount or a percentage with a cap [Owner], uses per customer set by the admin [Owner], who pays set per offer [Owner]; product discounts as an old price [Owner]; free delivery per store; the code before the wallet and points [Owner]; banners opening a store or its products [Owner]; the offers screen, the row badges, the store page's cards and قسائمي, the market's "العروض", and "وفر على طلبك". The dashboard pages and the code error texts are not captured [Open]; the coloured store sections are not built. |
| 2026-11-26 | Fourth phone capture (open items, pharmacy): several carts at once with "سلاتي" and no replace dialog, adding from a closed store, the count badge, the upsell row (§8.6, §8.4); the greyscale closed look with "يفتح الساعة" (§8.3, §8.4); the wrong-code toast (§8.10); the pharmacy request going straight to checkout with the price sent later (§8.11); the empty points tabs (§8.16). Guesses replaced; code rework listed in phases.md. Things no phase builds are in §18. |
| 2026-11-26 | §8.11: the pharmacy sets a request's price on قبول; the wallet may pay a request's fee; no codes or points on requests (owner). |
| 2026-11-26 | §8.12: an "اطلب دليفري" order goes straight to the delivery men, with the note on the offer (owner). |
| 2026-11-26 | §10: فواتيري is his net earnings; the admin adds and deletes fines; speed points are paid out in cash by "تم الصرف" (owner). Phase 24 built, migration 0022. |
| 2026-11-26 | §6, §15.1 #8: the app is وصّل / Wassal, `com.wassal.app`; the owner's logo and its rust replace Tawsilty's orange in the app and the dashboard. The English logo and a vector file are still to come (owner). |
| 2026-11-26 | §10: captured Tawsilty's driver side from a Fayoum delivery man's account, off shift: home (location off, نشط, empty), current orders, account, notifications, نقاطي, shifts, history and details, complaint and suggestion forms, profile with documents, notification settings. The offer card and the in-shift screens stay [Open]. |
| 2026-11-28 | Rule 4 and §6: the mobile app's look moves to the lamha demo (client: the demo looks far better than the APK). §6 now lists lamha's colours with the rust as pen, Noto Sans Arabic, and lamha's parts (receipt, stamp, top bar, tab bar, stepper, segmented tabs, switch, sheet, toast, empty state). Flows and rules still follow Tawsilty; the web dashboard keeps its look. Plan: `docs/phases.md` L0–L12. |
| 2026-11-29 | H6 (§8.2, §8.9), migration 0039: any home block may be limited to chosen zones from ترتيب الشاشة الرئيسية; `GET /v1/catalog/home` takes `addressId` or `zoneId` like the store lists, and with no zone known shows only the blocks for every zone. |
| 2026-11-29 | H5 (§8.2): lamha's "كل المطاعم" (the zone's restaurants with sort and filter chips) and the floating "شوف الفاتورة" bar become home blocks `stores` and `cartbar`, switched off until the admin turns them on in ترتيب الشاشة الرئيسية. |
| 2026-11-29 | H4 (§8.2, §11), migration 0038: a rail may have a heading and a line under it and the admin's picks from any stores, each with a sticker (Tawsilty's "فطارك جاهز علي ذوقك ❤️"); each card shows its store's logo and "+" adds to that store's cart. Without picks a rail keeps its store's first products. Home's banners add `title`, `subtitle` and `items`; `products` keeps the banner's own store's for older apps. |
| 2026-11-29 | H3 (§8.2, §11), migration 0037 `home_texts`: الشاشة الرئيسية › نصوص وصور الرئيسية sets the headings over the carousel, نقاطي والمحفظة ("استخدم ووفر" comes back when set) and العروض والكوبونات, and each offer tile's title and picture (`GET`/`PUT /v1/admin/home-texts`, `texts` on home); empty keeps the app's own words. |
| 2026-11-29 | H2 (§8.2, §11), migration 0036 `home_layout`: the admin orders the home's blocks and switches each on or off (الشاشة الرئيسية › ترتيب الشاشة الرئيسية, `GET`/`PUT /v1/admin/home-layout`); `GET /v1/catalog/home` adds `layout`, the shown blocks with something in them in that order, and the app draws home from it. |
| 2026-11-29 | H1 (§11): the dashboard's new الشاشة الرئيسية group gathers the home tiles, the carousel, the coloured sections and the product rails at `/home-screen/*`; the banners page splits into البنرات المتحركة and أشرطة المنتجات; the old paths redirect. H2–H6 planned in `docs/phases.md` [Owner]. |
| 2026-12-03 | Owner: (1) a store's product discounts read "خصم حتى <biggest saving>" only (no "على منتجات", and "حتى" even when every saving is the same), on the store rows and the store page's card. (2) Only the admin replies under a store review: التقييمات (§11) gets a "رد وصّل" column (رد, عدّل الرد, انشر الرد, امسح الرد; 2 to 500 letters, the word filter applies), `PUT` and `DELETE /v1/admin/ratings/:id/reply`, logged as `rating.reply`; the store page and the partner's آراء العملاء label it "رد وصّل"; the partner's reply button and `PUT /v1/partner/reviews/:id/reply` are gone (beta: no partner replies existed). |
| 2026-12-03 | Load test fix (§14): checkout's bill (quote and placing) read the address and the zones outside its own transaction, so with 10 checkouts at once every MySQL connection waited for another and the API stopped answering until restarted. They now read inside it. `DB_POOL_SIZE` (default 10) sets the pool; the API e2e tests run with 1, so any such read hangs a test instead of production. |
| 2026-12-03 | Owner: MySQL stays at `innodb_flush_log_at_trx_commit=1` while in beta (§4 "Database durability"). Load test fixes, nginx (§14): 8,192 connections per worker (`deploy/nginx-limits.sh`, run by setup and every deploy); the per-address limit raised from 30 to 300 requests a second (uploads keep 30); JSON gzipped; keepalive to the API. |
| 2026-12-03 | Owner: the catalog is kept 30 s (§14 "Catalog kept in memory", load test F2): home per zone, store lists, search and store pages, `CATALOG_CACHE_SECONDS`; the customer's fee and vouchers stay per call. Home reads its independent parts at once instead of one after another. |
| 2026-12-03 | Load test fixes F9, F10: the live connections' minute recheck reads every connected account in one query (one per 1,000) instead of one by one, and skips a pass while the last is still running. The store's order counts (every status, all time: the screens show the delivered total) and status tabs read the new index `orders_store_status_idx` (store, status; migration 0053) instead of the store's rows. |
| 2026-12-03 | Load test fixes F6, F7: report indexes (migration 0054): `orders_created_idx`, `order_events_order_status_idx` (order, status, at), `order_events_status_at_idx` (status, at, order), `audit_log_target_idx`; on a copy of the load test's data a 30-day revenue, speed or peak report went from 0.6–0.9 s to about 0.2 s (a year's revenue 3.2 s → 1.6–2.1 s; summary tables later if needed). Reports already default to the last 30 days, a year at most. Search words for "الفيوم بتطلب إيه النهارده" are written in batches (every 5 s or 200 words, and on a stop; the API now closes its modules on SIGTERM): a crash loses at most those seconds of words; trending writes the waiting words before it reads. |
| 2026-12-03 | Load test fixes F11–F13 (`docker-compose.yml`): the API keeps 20 MySQL connections (`DB_POOL_SIZE`, was 10). Each request's log line keeps only the method, address, client address, app build and platform, status and time (about 200 bytes, was 1.5 KB with every header; no header is logged), and the API container keeps 5 × 50 MB of logs (about 4 hours of a peak; was 30 MB, 5 minutes). Once a minute a `runtime` log line gives the event loop's lag (p50, p99, max) and memory, a warning when p99 passes 200 ms. MySQL's slow log is on for queries over 0.5 s (`/var/lib/mysql/slow.log` in its volume). No alert is sent anywhere yet: the `runtime` warnings and the slow log are read by hand. |
| 2026-12-03 | Stress re-test fix: "الفيوم بتطلب إيه النهارده" waited for every queued search-word write, and under load timed out (533 of 2,192 at 30 s). The search words are now written one batch at a time (a flush during a write waits for the next), a search never waits for them, and the trending words are kept 30 s like the catalog (words from the last seconds join at the next write). |
| 2026-12-03 | Review fixes (CodeRabbit, 5440b80..57a90bb): a delivery man's accept that waited for the order re-reads his account under a lock, so one disabled or deleted meanwhile does not get it (as assign); the admin's reply returns and logs the words that request saved, not another admin's; a private photo link's signature is blanked in the request log; MySQL's slow log is rotated weekly or past 50 MB, 4 kept (`deploy/logrotate-mysql-slow`, installed by every deploy); `nginx-limits.sh` finds an indented `worker_rlimit_nofile`; the catalog cache shares a load however long it runs and counts its time from the end; tests wait for every search word they add. |
| 2026-12-03 | Owner: accounts can be made on the server (§14 "Accounts made on the server"): `create-account-cli.js` adds an admin, partner, driver or customer with a generated password, for the first admin after the data wipe and for store review accounts. |
| 2026-12-03 | Owner: the real logo (§6, `docs/brand/logo.png`) replaces the old one everywhere: app icon, adaptive icon and splash on black, the sign-in screens, the dashboard sign-in and favicon. |
| 2026-12-03 | Owner: the app name people see is وصّل only, in every phone language and in both store listings (no English "Wassal" under the icon). `Wassal` stays the project's internal name (Xcode project, scheme). |
| 2026-12-04 | Owner, §15.1 #8: the package and bundle ID is `com.bittech.wassal` (`com.wassal.app` was taken on Google Play). Only `app.config.ts` holds it. Firebase lists the new Android app in the same project, the CI secret `GOOGLE_SERVICES_JSON_BASE64` carries the new file, and Expo has the new identifier with the same upload key and FCM key. Phones see it as a new app: the old one must be removed. |
| 2026-12-04 | Owner, §8.2: the home header greets the customer under the delivery row: "صباح الفل يا <first name> 👋" (a guest: "صباح الفل 👋") over "نفسك في إيه النهارده؟"; English "Good morning, <name> 👋" / "What are you craving today?". |
| 2026-12-05 | Owner, §8.9: Google Maps on Android, iPhone and the dashboard (three restricted keys). The dashboard's map moved off Leaflet and OpenStreetMap, whose public tiles answered "Access blocked". iPhone moved off Apple's map, which has far less of Egypt. |
| 2026-12-07 | Owner, §6, §15.1 #8: the logo is now on white in a brighter orange. Orange `#D04702` replaces the rust `#B44A0E` in the app, the dashboard and the code emails; the icon, adaptive icon, splash and favicons are on white; the dashboard's mark is the logo's و. |
| 2026-12-14 | Owner: **live tracking comes in** (was out of scope, §15.2). While an order is جارية التوصيل the customer sees the delivery man move on a map (§8.8 "Live tracking", look from the owner's reference video); the driver app sends his spot every 10 s or 50 m, also in the background, with the while-in-use permission only (§10); the API keeps it in memory and saves only his last known spot for the admins (§10, §12); the admins' live map with its note (§11). Free estimate only: straight line and 20 km/h, no Google Directions. Out for good: the delivery man's photo, vehicle, plate, chat with him, and whole-shift tracking (§15.2). Phases T1–T5 in `docs/phases.md`; store paperwork in `docs/store-readiness.md` §7. |
| 2026-12-15 | Owner, §8.14: the request to remove "العروض والخصومات" is skipped and flagged (Apple 4.5.4). |
| 2026-12-16 | A1 (item 19), §2, §11, §13: staff permissions per admin account (capellastore style, no roles); the first admin is the owner with every key; every admin on the day it ships keeps every key; الصلاحيات page; sidebar, pages, risky actions, live events and support pushes follow the keys. |
| 2026-12-16 | A2 (items 6, 6.1), §11, §13: the admin bell in the dashboard: new orders, chat messages, complaints and suggestions, and order problems (cancelled, rejected, approval over, store late 5 min, no driver 10 min, editable); one ring and a toast per event, read marks per admin, kinds by key; الإعدادات › التنبيهات. |
| 2026-12-16 | CodeRabbit review of `6bbe2b0..e7dbf9c` (4 of 19 findings held up): §11 and §13, `staff.manage` no longer resets or disables an admin with keys it lacks; a store's percent and payment option need `stores.commissions` in the store form too; §10, the driver's phone ignores a late "nothing on the way" from the previous delivery and starts tracking once the permission is given. |
| 2026-12-16 | A3 (item 7), §11.1: the partner dashboard's الطلبات rings like the app, again and again until each new order is answered or seen, with a blinking tab title. |
| 2026-12-16 | B1 (items 10, 11), §8.14, §10, §13: drivers chat live with the team (محادثة الدعم in حسابي, "كلّم الدعم عن الطلب ده" on his order; in the next app build); the dashboard's المحادثات has العملاء and المناديب tabs with waiting counts and their own keys; the team answers with up to 3 photos, which open large. Migration 0058. |
| 2026-12-02 | CodeRabbit review of `59ec6ee..5440b80` (11 of 13 findings held up): the 5-year sweep also erases "ابعت أي حاجة" addresses; a photo another order still uses is not deleted; the 2-year support sweep fixes unread counts; a delivery man on an order not yet delivered is not deleted (`DRIVER_HAS_ORDERS`), and assigning re-checks him under a lock; a malformed link signature is a 404; a review with no words cannot be reported; the app re-checks the shift after reading the location; "ابعت أي حاجة" offers stay oldest first; the dashboard says when hiding a review fails; development refuses `/uploads/requests` however it is spelled; a report keeps its filing time (0051 not yet live, fixed in place); store-readiness §4.1 lists search words. Not taken: a retry after a crash between a migration's last statement and its ledger row (milliseconds; the deploy's backup covers it). |
| 2026-12-02 | Store review S8 (a second review's findings, `docs/store-readiness.md` R14–R20): prescriptions, complaint and chat photos only through short-lived signed links (`/v1/files/requests`), never a public path; deletion also blanks review text; the server keeps the retention periods (orders 5 years, prescription and complaint photos 90 days, support 2 years, unattached uploads 1 day); admins delete driver and partner accounts; "العروض والخصومات" (off by default) gates campaigns and the send window; the driver's spot only on shift; a prescription needs its photo and the pharmacy's "راجعت الروشتة"; a word filter on reviews and replies and "حظر" a reviewer; the privacy and delete pages list the periods, Apple Maps and the fuller data list. Migration 0052. |
| 2026-12-02 | Store review S4 (§8.8, §11 الشكاوى والاقتراحات): "إبلاغ" under each store review for signed-in customers (a reason from five; once each, a second report changes it); التقييمات in the dashboard shows the reports, filters to the reported ones and hides or shows a review (logged as `rating.hide` / `rating.show`). A hidden review leaves the store page and the partner's آراء العملاء; its stars still count. Migration 0051. |
| 2026-12-02 | Store review S3 (§8.14): حسابي › التطبيق for every role opens سياسة الخصوصية and الشروط والأحكام on wassal.team in the in-app browser, and الدعم والتواصل for drivers, partners and admins (customers keep المساعدة); the phone step's terms line links both pages. |
| 2026-12-02 | CodeRabbit review of `7b30981..80c6b2f` (8 of 20 findings held up): with the driver's spot the offers are picked nearest first before the list's 50-limit; the app gives up on a location fix after 3 seconds and asks without it; nginx lets partner photo uploads (`/v1/partner/uploads`) through at the 8 MB the API allows (they were cut at 1 MB); the privacy policy says order records keep the address and phone written on them; the terms say the sender of "ابعت أي حاجة" pays at pickup in both languages; `setup-server.sh` compares the CORS line as plain text; store-readiness: R6 stays ⚠️ (the gate still requires location), Play financial features = rewards and points. |
| 2026-12-02 | Store review S2: the public pages on `wassal.team` (سياسة الخصوصية، الشروط والأحكام، الدعم، حذف الحساب; Arabic then English; support email `applamha3@gmail.com` and the admin's numbers), served by the dashboard's app, with nginx letting only those paths through and the certificate taking `wassal.team` and `www`. `GET /v1/support/phones` is open to anyone. Deleting an account now also removes its push tokens and its notifications. |
| 2026-12-02 | Store review S1 (`docs/store-readiness.md`): the app asks only for location while in use, photos and camera, each text naming its real use in Arabic and English; "Always" location, microphone, motion, Face ID and the unused Android permissions removed; the iOS privacy manifest declared. |
| 2026-12-02 | §10 Store review R6 (owner): the driver app's location gate now has a use. `GET /v1/driver/offers` takes `x-driver-location` ("lat,lng"); each offer gets `pickupKm` (straight line to the store, one decimal) and the nearest come first; no header, a bad one, "ابعت أي حاجة" or a store with no point: no distance, oldest first. Never stored, redacted from the logs. App: "على بعد … كم منك" on the offer card and the popup. Shared `driver-location.ts`. |
| 2026-12-02 | §14 App versions report: each account's last app build, platform and time (migration 0050), written at most once every 6 hours per build; التقارير › إصدارات التطبيق counts the accounts seen in the last 30 days per platform and build, and how many a higher minBuild would lock out. |
| 2026-11-29 | L13: the version policy moves into the API's code (owner: not an admin setting, no update link); the update screen and prompt just say to update from the store; الإعدادات › إصدار التطبيق removed; migration 0035 drops `app_versions` (§14). |
| 2026-11-29 | L13 (2 of 4): the English LTR pass (§14): one or many forms for English counts, the list comma per language, the home card's short "Points". |
| 2026-11-29 | L13 (1 of 4): the app version check: the build on every call, 426 below the lowest build, the update screen and the once-per-build prompt, (§14). Migration 0034. Review fixes for 78e2289..5ffd03b in their own commit. |
| 2026-11-29 | L12: the live support chat and أسئلة بتتكرر (Demo #15): المساعدة in حسابي, the chat with photos, an attached order and the ready messages, the team's inbox in the dashboard (العملاء › المحادثات) and the admin app (الدعم), closing and reopening, pushes both ways; the questions managed in الإعدادات › الأسئلة المتكررة. Migration 0033 (§8.14, §11.2, A24, A25, C22, M3). |
| 2026-11-29 | Ports [Owner]: API 4000, dashboard 3000, mobile 3001 (was 3002), demo 3002 (was 3001). The app's web build (`pnpm --filter @tawsela/mobile web`) runs for screenshots, with web stand-ins for the map and the secure store. |
| 2026-11-29 | L11: the admin's الحسابات in the app rebuilt from lamha's parts, with the count of accounts in the top bar (§11.2). |
| 2026-11-29 | L10: the partner screens in the lamha look (orders in lamha's parts with Tawsilty's words; منتجات and حسابي as p03 and p05); Demo #21 زحمة (migration 0032), #23 review replies, #24 price edits from the app, logged for the admin; #22 reports moved to Phase 25 (§9). |
| 2026-11-29 | Review fixes for 910f6ed..78e2289: pushes go on "silent" only to phones that made that channel (§8.14, migration 0031); one deploy at a time (a lock on the server); a retried deploy keeps its first backup; nginx gets its previous site back when a new one fails. Google links an existing account by email only for Gmail or a Workspace domain (§8.1); a Google or Apple sign-up left half-way never joins a later phone sign-up; a guest cart line whose choice was removed shows as unavailable instead of failing the cart; guest lines that failed to join for now stay on the phone and join on the next launch. |
| 2026-11-29 | L9: the driver screens in the lamha look (tabs الشغل · الطلبات الحالية · أرباحي · حسابي, lamha's status, shift and offer cards, no map); Demo #26: أرباحي with today's statement, tips, the week's bars and today's trips (§10). |
| 2026-11-29 | L8: the sign-in screens in the lamha look; Demo #17: two intro slides, browsing without an account with carts on the phone that join the account's at sign-in, "نوصلك فين؟" (zone kept on the phone), Google and Apple sign-in built and hidden until their keys (§8.1). Migration 0030 (`google_sub`, `apple_sub`). |
| 2026-11-28 | L7: the pharmacy page and "الروشتة" in the lamha look; Demo #18 "ابعت أي حاجة" as a form with the admin's zone-to-zone prices, fixed size extras and cash at pickup (§8.12); Demo #19 the customer approves a pharmacy's price within 30 minutes, or it is cancelled and can go to another pharmacy (§8.11). Migration 0029: `send_prices`, the send columns, the `awaiting_approval` status and four notices. |
| 2026-11-28 | L6: محفظتي, نقاطي (with "إزاي تجمع نقط" from the settings), the invite card and page, العروض and the complaint and suggestion forms in the lamha look and words (§8.10, §8.14–§8.17). No API change. |
| 2026-11-28 | L5: حسابي, the saved addresses, الملف الشخصي, المفضلة, الإشعارات and their settings in the lamha look and words (§8.14). Built: "صوت الإشعار" (#20), silent pushes on Android's "silent" channel; migration 0028 adds `users.notification_sound`. |
| 2026-11-28 | L4: طلباتي, the order and the rating screen in the lamha look and words (§8.8). Built: "في مشكلة؟" with the problem items and up to 3 photos (#13), shown in the dashboard's الشكاوى والاقتراحات. Migration 0027 adds `tickets.items` and `tickets.photos`. The live support chat (#15) moves to its own phase, L12; the final pass becomes L13. |
| 2026-11-28 | L3: the cart, سلاتي and checkout in the lamha look and words (§8.6, §8.7). Built: the free-delivery and minimum-order bars in the cart (#7), and the rider tip at checkout (#8: 5 / 10 / 20 / any amount up to 500, delivery by the app's riders only, cash on top of the total, all to the rider). Migration 0026 adds `orders.tip`. |
| 2026-11-28 | L2: the store page and item sheet in the lamha look and words (§8.4, §8.5). Built: the reviews sheet with the store's reply, the info sheet, "شارك", and a note for the store on each item, carried to the order. Migration 0025 adds `cart_lines.note`, `order_lines.note`, `ratings.reply` and `ratings.replied_at`. |
| 2026-11-28 | L1: home, store lists and search in the lamha look and words (§8.2, §8.3, §8.13). Built: the balance on the نقاطي and المحفظة shortcuts, the coloured store sections with their admin page (out of §18), the order on its way on home, recent and trending searches with "ابعت طيار يجيبها", and "اطلب من جديد" on the restaurants list; a heart on store cards. |

---

## 18. Found in the capture 2026-11-26 (not in any phase)

These show in Tawsilty but no phase in `docs/phases.md` builds them. Each needs the owner to place it in a phase (or drop it).

- **Titled product rails on الرئيسية** (`customer/home/home-section-new-and-product-rail.png`): a heading with a subtitle and an arrow ("فطارك جاهز علي ذوقك ❤️" / "اختيارك بقى أسهل") over a row of products with "+", including "السعر حسب الاختيار". Phase 20 built only the banner-headed rail. Built in H4 (2026-11-29): the heading and subtitle, products from any stores and stickers; "السعر حسب الاختيار" and the arrow are not built [Open].
- **The market's themed rails** on the store page (§8.4): still not built.
