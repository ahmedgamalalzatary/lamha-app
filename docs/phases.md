# Tawsela: build phases

The order in which the real product is built. Each phase points at the contract (`docs/project-contract.md`) for what it must do.

## Rules for every phase

**Definition of done ("full green"):**

1. **Database (when the phase changes the schema):** the schema in `packages/db` is changed and a migration generated (`db:generate`). The migration runs on an empty database and on the previous one.
2. **API:** endpoints work as listed, with role guards and validated input; Swagger is updated; unit tests cover every business rule; e2e tests cover the main flow, including forbidden and invalid cases.
3. **Mobile:** screens follow the lamha look (contract §6) with the content of §8–§10; Arabic RTL and English LTR both work; loading, empty and error states use the shared parts (§6.3); data comes from the real API.
4. **Dashboard:** pages match the Tawsilty admin layout (contract §11); Arabic RTL.
5. **Green:** `pnpm build lint typecheck test test:e2e` passes at the repo root.
6. **Tests, written first, only where they matter:** business rules, formatters, guards, data rules and each screen's main flow. Not plumbing.
7. **Checked by hand:** the flow is run end to end on a phone or emulator against a local API and MySQL.
8. **Docs:** the phase's status is updated here; decided [Open] items are updated in the contract with a change log line.
9. **Commit:** each phase is its own commit.

**Order:** phases run in order. A phase blocked by an open decision (contract §15.1) waits for it; its "Decide first" column lists them.

**Status values:** ⬜ not started, 🟨 in progress, 🔍 in-verify (built and full green, but its mobile screens are not yet checked by hand on a phone, rule 7), ✅ done (also checked on a phone), ⛔ excluded for now (not built until the owner says otherwise). A phase with mobile screens stays 🔍 until the owner checks it in the app.

## Overview

| # | Phase | Status | Decide first (§15.1) |
|---|---|---|---|
| 0 | Foundation | 🔍 in-verify | none |
| 1 | Accounts: phone, email code and password | 🔍 in-verify | none (#1 decided: email) |
| 2 | Production server and deploys (moved to just before the first real mobile build) | 🟨 in progress | a domain (server set up, deploy kit ready) |
| 3 | Dashboard shell and sign-in (admin and partner areas) | ✅ | |
| 4 | Catalog: verticals, stores, categories, products | 🔍 in-verify | |
| 5 | Customer home | 🔍 in-verify | |
| 6 | Store lists, filters and search | 🔍 in-verify | |
| 7 | Store page and product sheet | 🔍 in-verify | |
| 8 | Addresses, zones and the map picker | 🔍 in-verify | Google Maps key |
| 9 | English LTR and the language switch (project review F47) | 🔍 in-verify | none |
| 10 | Cart | 🔍 in-verify | none |
| 11 | Checkout and placing an order (cash only) | 🔍 in-verify | none (#3, #11 decided) |
| 12 | Partner: orders and products (mobile and `/partner`) | 🔍 in-verify | none (uncaptured screens marked [Open]) |
| 13 | Driver: shifts, offers and skips | 🔍 in-verify | none (home and current orders rebuilt from the 2026-11-26 captures; the offer card stays [Open]) |
| 14 | Order status and the delivered view (live tracking out of scope) | 🔍 in-verify | none (the active order view marked [Open]) |
| 15 | Ratings, complaints and support | 🔍 in-verify | none (good chips and star words marked [Open]) |
| 16 | Notifications and push (Expo push) | 🔍 in-verify | none (Expo project and Android FCM set up; real pushes need a workflow-built app) |
| 17 | Wallet (top-up excluded for now) | 🔍 in-verify | none (movement rows and the العملاء page marked [Open]) |
| 18 | Points | 🔍 in-verify | none (movement rows and the checkout row marked [Open]) |
| 19 | Invite friends | 🔍 in-verify | none (friends' rows and the share message marked [Open]) |
| 20 | Offers, coupons and banners | 🔍 in-verify | none (dashboard pages and code error texts marked [Open]) |
| 21 | Lucky wheel | ⛔ out of scope (owner, 2026-11-28) | none |
| 22 | Pharmacy: prescriptions and product photos | 🔍 in-verify | none (the partner side and the notice wording marked [Open]) |
| 23 | Send anything (اطلب دليفري) | 🔍 in-verify | none (the customer's first status marked [Derived]) |
| 24 | Driver: history and fines | 🔍 in-verify | none (history rebuilt from the 2026-11-26 captures; the dashboard pages marked [Open]) |
| 25 | Admin: overview and reports (moved into D0–D19, 2026-11-30) | ➡️ see D0–D19 | none |
| 26 | Release: hand the owner a signed IPA and AAB | ⬜ | none (the owner takes the builds from there) |
| 27 | Codebase folder layout | ✅ done | none |
| H1–H6 | Home screen control: one dashboard category, block order and show/hide, editable blocks, richer rails, new blocks, per-area blocks (see "Home screen control" below) | 🔍 H1–H6 built and green (2026-11-29); phone check waits for an APK | none |
| L0–L13 | Mobile UI moves to the lamha demo look (see "Lamha UI move" below) | 🟨 L0–L9 done; L10–L12 built and green (2026-11-29); L13 in progress (version check and English pass built; phone check 2026-11-29: the owner confirmed sign-in, home, store lists and search, store page, addresses, order status and rating, offers, pharmacy, support chat, admin in the app and the version check; cart and checkout, partner, driver, notifications, wallet, points, invite, send anything and English still to check) | none to start; Google/Apple keys (L8, hidden until then) |
| D0–D19 | Dashboard updates: reports, money, coupons, campaigns, couriers, products (see "Dashboard updates" below) | ⬜ planned (2026-11-30) | none (owner's answers 2026-11-30) |
| S1–S7 | Store review readiness: permissions, public pages, in-app links, review reports, pharmacy on iOS, review prep, builds (see "Store review (S1–S7)" below) | 🟨 S1–S4 built and green (2026-12-02); S5 decided; S6 out for now; S8 built and green; S7 next (its upload waits for the owner) | none |
| T1–T5 | Live tracking: the delivery man on the customer's map while جارية التوصيل, the admins' live map (see "Live tracking (T1–T5)" below) | 🔍 T1–T5 built and green (2026-12-14); phone check with the next APK | none (owner's answers 2026-12-14) |

---

## Phase 0: Foundation

The skeleton every feature plugs into. The only visible result is that the apps show they reach the API.

- **API:** `@nestjs/config` loads the root `.env` and validates it; Drizzle MySQL module; `/v1` prefix, validation pipe, one error shape, CORS; Swagger at `/docs`; `GET /v1/health` checks the API and the database.
- **Shared:** enums and labels for roles, verticals, order statuses, address types; money, phone and time formatters (contract §7).
- **Mobile:** Expo Router root layout; Alexandria font; Tawsilty theme tokens (contract §6.1); i18n with Arabic default and RTL; API client using `EXPO_PUBLIC_API_URL` from the root `.env`; React Query; splash; empty role-based tab layouts (customer, partner, driver, admin); toast, bottom sheet, empty state and confirm dialog components (contract §6.3).
- **Dashboard:** RTL layout with the sidebar from contract §11, Alexandria, theme tokens, API client.
- **Tests:** health e2e; formatter unit tests.

**Done when** the mobile app and the dashboard launch in Arabic and show the API is healthy.

## Phase 1: Accounts: phone, OTP and password

Contract §2, §8.1, §8.14 (profile), §9 and §10 (sign-in).

No SMS: the code goes by email through Gmail SMTP (`nodemailer`); without `SMTP_HOST` the API writes it to its log (contract §8.1, §15.1 #1).

- **Database:** `users` (email required for customers), `otp_codes`, `refresh_tokens`.
- **API:** request a code (phone + email, sent by email), verify the code, complete profile (with optional invite code), sign in with phone + password, refresh, sign out, forgot password by email code (customers only); `GET/PATCH/DELETE /me`; role guard; rate limits. Partner and driver accounts cannot sign up or use forgot password: they only sign in with admin-generated credentials (contract §2). Seed: an admin, a partner and a driver.
- **Mobile:** phone, OTP, personal details and sign-in screens for customers; one sign-in screen (phone + password) for partners, drivers and admins; after sign-in the tab bar matches the role; profile screen; sign out; delete account (customers).
- **Tests:** OTP expiry and attempts; each role's guard; partners and drivers refused on sign-up and forgot password; refresh; deletion.

## Phase 2: Production server and deploys

Docker Compose (API + MySQL), nginx, Let's Encrypt, the dashboard build, backups before each deploy, migrations on deploy. Same pattern as the owner's other servers.

**Moved:** everything runs locally until the first real mobile build. This phase runs just before that build, on a VPS the owner provides then (contract §15.1 #6). Later phases don't wait for it.

**Must not be forgotten (found since):**
- nginx forwards the live socket: `/socket.io/` to the API with `proxy_http_version 1.1` and the `Upgrade` and `Connection` headers. The apps and `/partner` connect over WebSocket only; without them live orders, offers and status stop (CodeRabbit review, 2026-11-25).
- If push security is on, `EXPO_ACCESS_TOKEN` (Phase 16). The Expo project ID is in `app.config.ts`.
- Migrations are not transactional in MySQL: take the database backup before each deploy, and restore it if a migration stops halfway.

**Server (2026-11-27):** the owner gave the VPS (#6). It is set up like the realestate (MQR) server: Docker with Compose and buildx, nginx, certbot, git, Docker log limits, nightly image clean-up; UTC (the app keeps UTC in MySQL and computes Cairo times itself). Deployed 2026-11-27 on a temporary sslip.io address (no domain yet), with Gmail for the code emails; one admin made by hand (the seed never runs in production). The server is slower per core and on synced disk writes than the owner's Hostinger servers (measured 2026-11-27), so builds keep a package cache.

**Deploy kit (copied from realestate, adapted):**
- `Dockerfile`, two targets sharing one install: `api` (the built API, its migrations and production packages) and `web` (the dashboard as a small Next.js server, `output: "standalone"`, not a static export, because `/stores/[id]` takes any store and the pages use cache components; the API's address is set at build time). Packages and Next.js's build cache are kept between builds; Docker's own builder is used, so images need no export and import.
- `docker-compose.yml`: project `tawsela` with `mysql`, `api` (127.0.0.1:4010) and `web` (127.0.0.1:3010), memory capped, photos in `/srv/tawsela/uploads`.
- `deploy/nginx-tawsela.conf`: `api.<domain>` (`/v1`, `/socket.io/` as a WebSocket, `/uploads/` from disk, 10 MB for photo uploads) and `admin.<domain>` (the dashboard), one Let's Encrypt certificate for both.
- `deploy/setup-server.sh`: the folders, `.env.production` with generated secrets (never printed), the build helper, the certificate and the site.
- `deploy/server-deploy.sh`: refuses to start without `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS`; builds both images first; backs up the database; migrates; starts the API, then the dashboard, each health-checked and rolled back to its previous image if unhealthy.
- `deploy/deploy.sh` (run on the PC): only a clean commit that is on `origin/main`; the server, key and domain come from the git-ignored `.env.deploy`, so none of them is in the repo. The live check goes through nginx; the backup is deleted only when everything is green.

**Before the first `sh deploy/deploy.sh --setup`:** a domain with `api.` and `admin.` pointing at the server, `DEPLOY_DOMAIN` in `.env.deploy`, then the SMTP values in `/root/tawsela/.env.production` on the server. Release builds then use `EXPO_PUBLIC_API_URL=https://api.<domain>/v1`.

## Phase 3: Dashboard shell and sign-in

Contract §11 and §11.1. One sign-in page; the role decides the area: admins land in the admin area (sidebar from §11, empty pages), partners in `/partner` (its own sidebar, empty pages). A partner can never open an admin page or another store's data (guard on every `/v1/partner/*` route by the account's store). Admin users (A23).

**Built:**

- **API:** `/v1/admin/admins` (admins only): list, create with a generated password shown once, reset the password (old sessions end), disable or enable (signed out at once). An admin cannot reset or disable their own account (`OWN_ACCOUNT`), and the last enabled admin cannot be disabled even by two admins at once (`LAST_ADMIN`), so one admin always stays. Seed: two more admins.
- **Dashboard:** the session in `localStorage`, renewed once on a 401, one renewal across tabs (the realestate pattern); `/sign-in` for admins and partners (customers and drivers are turned away and their new session ended); the area gate; the admin sidebar as in the Tawsilty photo plus الإعدادات › حسابات الإدارة; the partner sidebar (الطلبات, المنتجات, المتجر, التقارير, الحساب); empty pages show "قريباً"; sign-out in the sidebar; partner الحساب (name, phone, sign-out).
- **Tests:** the dashboard tests run against the real API (built `apps/api`) on its own database `tawsela_web_test`, with no mocked requests.
- **Moved to Phase 4:** the store guard on `/v1/partner/*`. A partner belongs to a store, and stores arrive in Phase 4; until then `/v1/partner/*` has no routes.

## Phase 4: Catalog

Contract §8.3–§8.5, §11 (الموردين, المنتجات والكتالوج).

- **Database:** `verticals`, `stores`, `store_categories`, `products`, `cuisines`, `zones`.
- **API:** public catalog reads; admin CRUD with image upload (`sharp`).
- **Dashboard:** stores (type, layout, pickup allowed, fees, minimum order, hours, cover), categories, products, inactive products, cuisines, home tiles (order and images).
- **Partner store guard (from Phase 3):** every `/v1/partner/*` route reads the store from the signed-in partner's account; a partner never reaches another store's data.
- **Partner accounts:** creating a store generates its partner account; the password is shown once with a copy button; reset password and disable (contract §2, §11). The same actions in the mobile app for admins (contract §11.2, M2).
- Seed from the demo's data.

**Built:**

- **Database:** `stores` (one daily opening range in Cairo time plus "closed now"), `cuisines`, `store_cuisines`, `store_categories`, `products`, `home_tiles`; `users.store_id` puts a partner on a store.
- **API:**
  - `/v1/admin/stores`: list, by type, open now; a new store comes with its partner account, and the password is shown once.
  - `/v1/admin/stores/:id/categories`, `/v1/admin/categories/:id` (delete only when empty), `/v1/admin/stores/:id/products`, `/v1/admin/products/:id`, `/v1/admin/products/inactive`.
  - `/v1/admin/cuisines`, `/v1/admin/home-tiles`: a tile opens one vertical or one store. Every short list has a `PUT …/order`.
  - `/v1/admin/uploads`: sharp, at most 1600 px, JPEG.
  - `/v1/admin/partners`: list and search, add one to a store, reset, disable.
  - `/v1/catalog/*` for the apps: home tiles, cuisines, active stores by type and cuisine, a store page with its active products.
  - `/v1/partner/store` behind the **partner store guard**: the store always comes from the partner's own account.
- **Dashboard:**
  - الموردين: table with type tabs; add or edit a store, with its partner accounts.
  - منتجات الموردين: store picker, categories in order, products with photo and the متاح switch.
  - منتجات غير فعالة with تفعيل.
  - أنواع الأكل and مربعات الرئيسية (both new under المنتجات والكتالوج).
- **Mobile:** the admin's الحسابات tab: partner accounts with search; add one for a store, reset, disable. The password is shown once with نسخ and مشاركة.
- **Seed:**
  - The demo's 16 stores with their menus and photos, plus the 1 ج.م "اطلب دليفري" store.
  - 10 cuisines and 9 home tiles.
  - The seeded partner runs the first store.
- **Moved:**
  - `zones` go to Phase 8, with the map and the delivery-zone check.
  - Product option groups and ingredients (§8.5) go to Phase 7, with the product sheet.
  - Product discounts (old price) go to Phase 20.

## Phase 5: Customer home

Contract §8.2: header with the address, rotating search, vertical tiles, invite card. (Banners and the wheel arrive in Phases 20–21.)

**Built:**

- **API:** `GET /v1/catalog/home` gives the tiles customers may open (a tile pinned to a hidden store is left out) and the invite card's rewards. It replaces `GET /v1/catalog/home-tiles`. The rewards are Tawsilty's 300 and 25 ج.م (`INVITE_REWARDS` in shared) until Phase 19 makes them admin settings.
- **Shared:** `formatAmount` writes whole amounts without decimals ("300 ج.م"), as the invite card does.
- **Mobile (customer الرئيسية):**
  - The orange header with "التوصيل إلى" and the search box. The search word changes every 3 seconds: بيتزا · المطاعم · الأكلات المفضلة · أفضل العروض.
  - The tiles: a fixed first row, four across, then a row that scrolls sideways. Each tile has its image, its label (up to 2 lines) and an optional dark badge. A tile opens its type's store list (`/stores/<type>`) or its pinned store (`/store/<id>`); both are placeholders until Phases 6 and 7.
  - The invite card with ✕; pull to refresh; grey skeleton tiles while loading; the error with "إعادة المحاولة".
- **Tests:** React Query now hands its updates on in a microtask under Jest (`jest.setup.ts`). Before that, an update queued while `renderRouter`'s fake timers were on was lost, and the screen stayed on its skeleton.
- **[Open] stand-ins (contract §8.2):** the address reads "حدد موقعك" and opens nothing until Phase 8; the search box opens nothing until Phase 6; the invite card opens nothing until Phase 19, and once closed it stays hidden on that phone.

## Phase 6: Store lists, filters and search

Contract §8.3 and §8.13: per-vertical lists, cuisine circles, chips, sort and rating sheets, closed state, empty state, search tabs.

**Built:**

- **Shared:** `applyStoreFilter` (sort sheet, rating floor, توصيل سريع, الاستلام), `STORE_SORTS`, `RATING_FLOORS`, `FAST_DELIVERY_MINUTES`, the search tabs (`SEARCH_SCOPES`, `inSearchScope`), with unit tests that use real rating values.
- **API:**
  - `GET /v1/catalog/stores` adds `q` (name contains; `%` and `_` are matched as text), `sort`, `minRating`, `fast` and `pickup`.
  - `GET /v1/catalog/search?q=&scope=` returns each matching store with its matching products (a store matches by its name or by a product).
  - `GET /v1/catalog/search/suggestions` returns up to 8 product names with their store type.
- **Mobile:**
  - **Store list** (`/stores/<type>?title=`, opened from a home tile): the top bar (back, التوصيل إلى, cart), a search box "ابحث عن <tile label>", the cuisine circles (restaurants; tap again to clear), "<n> المتاجر", the chips رتب حسب ▾ · التقييم ▾ · توصيل سريع · الاستلام, the radio sheets, the store rows (picture with the logo, "مغلق" while closed, جديد or the rating, time, fee), and the empty state.
  - **Search** (`/search`, opened from the home search box): tabs الكل · مطاعم · متاجر أخرى, the empty prompt, "ابحث عن «…»" with suggestions ("في المطاعم", and ↖ to put the name in the box), and results as each store followed by its products.
- **Stand-ins and later work:** see contract §8.3 and §8.13.

## Phase 7: Store page and product sheet

Contract §8.4–§8.5: cover, info row, category grid, category pages, product sheet, minimum-order bar, favourites, layout per store type. Adds product option groups and base ingredients (moved from Phase 4), with their admin editing.

**Built:**

- **Database:** `product_option_groups`, `product_options`, `product_ingredients`, `favorite_stores`; `store_categories.parent_id` (a sub-category, one level deep).
- **Shared:** `product.ts` holds the sheet and cart rules, with unit tests:
  - Customizable items, "السعر حسب الاختيار" and picking in a group (a radio swaps; ticks stop at the limit).
  - Required groups, the item price and "تُطلب معًا".
  - Merging cart lines, the bar's count and total, and what is left to reach the minimum order.
- **API:**
  - Products carry `optionGroups` and `ingredients` everywhere. Creating or editing a product with them replaces the old ones (`OPTION_GROUP` when a group asks for more choices than it has rows).
  - Categories take `parentId` (`CATEGORY_DEPTH`, `CATEGORY_OTHER_STORE`). A category with sub-categories cannot be deleted.
  - The store page keeps a main category whose products are in its sub-categories.
  - `GET/PUT/DELETE /v1/me/favorites[/:storeId]` (customers).
- **Dashboard (منتجات الموردين):**
  - The category form picks a main category ("قسم فرعي من …" in the list).
  - The product form edits option groups (name, مطلوب, the most choices, rows with a price change) and base ingredients.
  - Dialogs scroll when long.
- **Mobile:**
  - **Store page** (`/store/<id>`):
    - Cover with back, search and the heart; "مغلق" pill; logo, name, rating; the info row مدة التوصيل · رسوم التوصيل · التوصيل بواسطة.
    - Restaurant layout: category tabs that pin under the white bar once scrolled, ☰ with item counts, and products as a list ("قابل للتخصيص", "+" or "‹").
    - Market layout: the "الأقسام" grid.
  - **Category page** (`/store/<id>/category/<id>`): product search, sub-category circles (الكل shows a section each), and the product grid.
  - **Product sheet:** option groups with "مطلوب" and "اختر 1", ingredient chips that strike through, "تُطلب معًا", the stepper and "أضف للسلة <price>" (grey with "أكمل الاختيارات للإضافة للسلة" until complete).
  - **Bottom bar:** the minimum order, then "عرض السلة · <count> · <total>" (opens the cart tab).
  - **المفضلة** from حسابي (الخدمات المفضلة).
- **Seed:** a few demo items get choices (شاورما فراخ, وجبة شاورما فراخ عربي, كلاسيك سماش, موز priced by weight). توصيلة ماركت's خضار وفاكهة gets الخضار and الفاكهة as sub-categories. This step also fills an existing dev database.
- **Stand-ins and later work:** see contract §8.4, §8.5 and §8.14. The cart stays in the app's memory until Phase 10.

## Phase 8: Addresses, zones and the map picker

Contract §8.9: saved addresses sheet, map picker with zoom gate and location banner, address form with validation, delivery zone check. Adds the `zones` table (moved from Phase 4) and each store's zone and location.

- **API:**
  - Migration 0006 adds `zones`, `addresses`, and `zone_id`, `lat` and `lng` on stores.
  - `/v1/me/addresses` lists, adds, replaces and deletes addresses; `POST /v1/zones/check` checks a spot.
  - `/v1/admin/zones` lists, adds and edits zones.
  - Store lists and search take `addressId`.
- **Dashboard:** الإعدادات › المناطق (outline on the map); the store form's zone and location.
- **App:**
  - The "العناوين المحفوظة" sheet, from the home, the store lists and حسابي › عناويني.
  - The map picker (`/address/map`).
  - The address form (`/address/new`, `/address/<id>`).
- **Seed:** one zone, الفيوم, holding every store, each at its own spot.
- **Stand-ins and later work:**
  - See contract §8.9.
  - The map needs `GOOGLE_MAPS_API_KEY` in the root `.env`, or as a CI secret, for Android builds.
  - Delivery fees per zone wait for checkout (§15.1 #3).

## Phase 9: English LTR and the language switch

Contract §7, §14 and S2. Phase 0 added both dictionaries. The project review (F47) found that the app still forced Arabic RTL.

- The visible language switch on the account screen [Client: "عايز اللغة تبان من بره"], saved in the profile's `locale` (`PATCH /v1/me`) and on the phone, so the next launch opens in it.
- **[Open]** The Tawsilty account captures do not show a language switch. Tawsela uses an account-group row and the existing confirmation dialog pattern, with a warning that the app will reload to apply the change.
- `useT()` follows the chosen language; the layout turns LTR for English and back to RTL for Arabic (React Native needs a reload when the direction flips).
- Back arrows and chevrons mirror. Prices keep their precision and numbers keep Latin digits (§7).
- Catalog text (store, product, category names) stays as the admin typed it, one language, until the client decides whether merchants enter both (review F48).
- Phone verification: use a fresh native build that includes the RTL configuration change. Check both switch directions and reopening the app, then walk through the mobile screens in Arabic and English.

## Phase 10: Cart

Contract §8.6: one store per cart, steppers, delete confirm, upsell row, note sheet, payment summary, empty cart, service-closed toast, pickup only where allowed.

- Migration `0009_customer-cart` adds `carts` and `cart_lines`. Each customer has one cart. Its items, note and fulfillment choice survive signing out and reopening the app. Account deletion clears the cart.
- The customer-only API reads or edits `/v1/me/cart`, adds at `POST /v1/me/cart/lines`, adjusts or removes at `PATCH` or `DELETE /v1/me/cart/lines/:id`, and checks readiness at `POST /v1/me/cart/validate`. The server checks product choices, price, store hours and minimum order.
- **[Open]** The same-store suggestions use the first ten available menu products outside the cart. The captures do not show the store replacement dialog, pickup selector, retry and validation wording, or the per-line cap of 99. Adding or increasing items while the store is closed also uses the service-closed message.
- “تابع للدفع” validates the cart and shows the service-closed toast when applicable. A successful check shows a checkout availability message **[Open]** until Phase 11 adds checkout.
- Phone verification: run against an API with migration 0009 applied. Check store replacement, item editing, note entry with the keyboard open, pickup, and the closed-store toast in Arabic and English.

## Phase 11: Checkout and placing an order

Contract §8.6–§8.7: confirm the location on a map, the distance-based delivery fee and the store's payment option (§8.7), points as payment once Phase 18 exists, payment method (cash on delivery only; card and e-wallet excluded for now), coupon, place order; server-side totals; order created for the store.

- **Migrations:**
  - `0010_orders` adds `delivery_settings` (one row: base fee 20 for 2 km, 10 per km, option 2 at 10%), `orders`, `order_lines`, `order_events`, and each store's own `payout_option` and `app_percent`.
  - `0011_store-fee-and-audit` removes the per-store `delivery_fee` and lets the audit log name the settings.
- **Shared (TDD):** `deliveryFeeFor` (a started km counts whole), `payout` (the 3 options), `deliverySlots` (today's half-hour slots, at least 30 minutes ahead, while the store is open), `slotLabel`.
- **API:**
  - `GET`/`PATCH /v1/admin/settings/delivery`, recorded in سجل التغييرات.
  - `POST /v1/me/checkout/quote` and `POST /v1/me/orders` (customers). The order rechecks the cart, the address (the customer's own, in the store's zone), a spot moved on the map (in the same zone), the store's location, the slot and the total the customer saw.
  - A repeated request id gives back the same order; racing taps place one.
  - Every amount and who pays whom is copied into the order; lines keep the product's name, choices and price. The cart empties.
  - `GET /v1/me/orders`, `GET /v1/admin/orders?status=`.
  - Store lists, search and the store page give the fee to the chosen address (`addressId`), or the base fee without one.
- **Dashboard:**
  - الإعدادات › رسوم التوصيل والدفع, with a worked example.
  - The store form drops the fee and adds who pays the store and the app's percentage (empty follows الإعدادات). It warns when the store has no location.
  - الطلبات: status tabs, "#code", "بدون كابتن" and "ملاحظات" flags with the red bar, store, customer, total, payment method.
- **App:**
  - "تابع للدفع" opens **إتمام الدفع** (`/checkout`).
  - "تنفيذ الطلب" opens the map on the address's spot; "تأكيد الموقع" prices that spot and places the order. A changed bill is shown first, and the next tap places it.
  - A pickup skips the address, the map and the fee.
  - Then طلباتي lists the orders.
- **[Open] not captured:**
  - the pickup wording ("الاستلام من <store>", "جاهز خلال …")
  - "لا توجد أوقات متاحة اليوم"
  - "تم إرسال طلبك"
  - the طلباتي cards
  - the changed-bill and checkout error wording
  - the order code as 100000 + id.
- **[Derived]** In option 3, the store is owed the items total minus the app's percentage. The app pays it later.
- **Changed from the plan:** a store's location stays optional in the form. Without it, the store cannot take delivery orders (`CHECKOUT_NO_STORE_LOCATION`), and the form says so.
- **Phone verification:**
  - Place a delivery order (the map confirm, then طلباتي) and a pickup for later today.
  - Change the fee in the dashboard while checkout is open.
  - Check the orders table.

## Phase 12: Partner: orders and products

Contract §9 and §11.1: incoming orders live (socket), accept/prepare/ready, past orders with counts, product availability toggles, notifications, account with the orders-made count. Built twice on the same API: in the mobile app and in the web dashboard's partner area (`/partner`: orders, products, store settings the partner may edit). The partner edits only what contract §11.1 allows.

Owner's answers before the phase (2026-11-25):
- A pickup is closed by the store: after "تم التجهيز" it taps **تم الاستلام** when the customer takes it.
- A new order vibrates the phone now; the ring sound comes with notifications (Phase 16).
- `/partner` gets live orders through `socket.io-client` (installed in the web app).
- Print: on `/partner` it opens the browser's print page; hidden on the phone.

- **No migration.** The order's status and its history (`order_events`) already exist.
- **Shared (TDD):** `nextStatus`: قبول and رفض on a new order, تم التجهيز on an accepted one, تم الاستلام only on a ready pickup. A delivery leaves "تم التجهيز" with the delivery man (Phase 13). The types for the cards, the details and the counts; the socket events; error `ORDER_STATUS`.
- **API:**
  - `GET /v1/partner/orders?status=`, `GET /v1/partner/orders/counts`, `GET /v1/partner/orders/:id`, `POST /v1/partner/orders/:id/{accept|reject|ready|collected}`. Only the partner's own store; another store's order is "not found".
  - Each step locks the order, so two phones tapping at once move it once; the other gets 409 `ORDER_STATUS`. Each step is added to the history with who made it.
  - Live socket (socket.io, same CORS rule as the API): a partner connects with the access token and hears only their store: `order.placed` with the card, `order.status` with the new status. Anyone else is disconnected.
  - `PATCH /v1/partner/store` takes only hours, closed now and the cover; any other field is refused. `/v1/partner/categories` and `/v1/partner/products` are the admin's menu code held to the partner's store.
- **Dashboard `/partner`:**
  - الطلبات: status tabs in the admin table's look, "متصل" while live. A new order opens the popup (قبول, رفض). التفاصيل opens the details with the next step and طباعة.
  - المنتجات: the admin's menu page for the partner's own store, without the store picker.
  - المتجر: hours, مغلق الآن, cover.
  - الحساب: "الطلبات اللي اتعملت".
  - التقارير stays "coming soon" until Phase 25.
- **App (partner tabs):**
  - الرئيسية: "الطلبات الجديده" with the cards. A new order vibrates and opens the popup over any tab.
  - The details screen (`/partner-order/:id`) as in the photo, with "استلم من المندوب" and the 5-minute note, then تم التجهيز, or تم الاستلام for a ready pickup.
  - طلباتى: status tabs, same cards. منتجات: search, category tabs, the متاح switch.
  - حسابي: "الطلبات اللي اتعملت" with the count; it opens طلباتى.
- **[Open] not captured:**
  - طلباتى, منتجات and every `/partner` page (they use the admin pages' look).
  - The live connection dot and "متصل"/"غير متصل".
  - "احصل على مساعدة" shows "الدعم متاح قريباً" until support exists (Phase 15).
  - "لا توجد طلبات جديدة", the pickup wording on the details ("استلام من المحل", "موعد الاستلام").
  - The print and mute icons on the phone wait for a printer and the ring sound.
- **[Derived]**
  - "الطلبات اللي اتعملت" counts the store's delivered orders.
  - "استلم من المندوب" shows on deliveries unless the store's option is 3 (the delivery man pays nothing).
  - The popup shows the oldest unanswered new order; closing it (back button, Escape) leaves it in قيد المراجعة.
- **Changed from the plan:** "notifications" (push) stays with Phase 16; the live socket covers the open app.
- **Phone verification:**
  - Sign in as a partner, place an order from a customer phone: the partner phone vibrates and the popup opens; قبول.
  - Open the details, تم التجهيز. A pickup: تم الاستلام.
  - منتجات: switch a product off and see it greyed for the customer.
  - The same on `/partner` in the browser, and طباعة.

## Phase 13: Driver: shifts, offers and skips

Contract §10: driver accounts generated from the dashboard or the admin's mobile app (password shown once, reset, disable); shift schedule from the admin, start unlocks 30 min before, end and extend, offers with details, accept/skip with warning and suspension, order steps to delivered; dispatch from the dashboard (assign driver, "بدون كابتن" flag).

Owner's answers before the phase (2026-11-25):
- Build it without the driver home and current-orders screenshots; those parts are [Open].
- **Rebuilt 2026-11-26** from a Fayoum delivery man's account (contract §10): the location gate ("يرجى تفعيل الموقع" and the "تفعيل خدمة الموقع" dialog), "طلباتى" with the "نشط" pill, "لا يوجد طلبات حاليا" with "اعادة التحميل" on الرئيسية and الطلبات الحالية, "نوبات العمل المتوفرة" with the week strip, and the "نوع الشكوى" menu on حسابي. The offer card and the in-shift screens stay [Open]. The profile's documents, vehicle type and area are not built yet.
- An order is offered when the store accepts it, to **every delivery man on shift at once**; the first to accept takes it.
- A delivery man may hold as many orders as he accepts.
- Nobody accepts in 60 s: it shows again to all of them. Ignoring it is not a skip; only "تخطي" counts.
- Skips count in a row: accepting an order or the end of a block starts the count again.
- A store "delivered by: store" gets no offers: the store taps خارج للتوصيل, then تم التوصيل.

- **Migration 0012:** `driver_settings` (the global week and the 8 rule numbers, one row), `drivers` (his own week, skips in a row, blocked until), `shifts` (scheduled start and end, extensions, who started it, ended), `order_skips`; `orders.driver_id` and `orders.at_store_at`; the audit log's target may be an order.
- **Shared (TDD):** the week from Sunday in Cairo time (a range past midnight, the same time = all day), `shiftAt` (the shift running now or the next, Egypt's summer time included), the start window, `skipOutcome`, `driverStep` (وصلت للمتجر → خارج للتوصيل once ready → تم التوصيل), the store's own `out` and `delivered`; the API shapes, socket events and error codes.
- **API:**
  - `GET /v1/driver/shift`, `POST /v1/driver/shift/{start|extend|end}`; `GET /v1/driver/offers`, `POST /v1/driver/offers/:id/{accept|skip}`; `GET /v1/driver/orders`, `GET /v1/driver/orders/:id`, `POST /v1/driver/orders/:id/{arrived|out|delivered}`.
  - Admin: `/v1/admin/drivers` (list, create, password, disable), `PUT /v1/admin/drivers/:id/schedule`, `POST /v1/admin/drivers/:id/shift`, `GET|PATCH /v1/admin/settings/drivers`, `POST /v1/admin/orders/:id/driver`. Each change goes in سجل التغييرات.
  - Accepting locks the order, so of several men tapping at once one takes it and the rest get `OFFER_TAKEN`. A man off shift or blocked sees no offers and cannot accept. He sees the customer's phone only on his own orders (§14).
  - Live socket: delivery men join the drivers' room (`offer.new`, `offer.gone`) and their own (`driver.order` when the store marks it ready or the admin moves it). The store hears when a man takes its order.
- **Dashboard:**
  - المندوبين: the table (name, phone, account, الشفت: في الشفت / خارج الشفت / موقوف حتى, own or global week), إضافة with the password once, reset, disable, the week dialog, and بدء الشفت for a man who missed his window.
  - المندوبين › نوبات العمل والقواعد: the global week and the numbers.
  - الطلبات: الكابتن shows his name; 🛵 (العمليات) gives an accepted delivery to a man, working ones first. "بدون كابتن" shows only on deliveries the app's captains bring.
  - `/partner`: خارج للتوصيل and تم التوصيل for a store delivering itself.
- **App:**
  - الرئيسية: the status pill (يعمل / لا يعمل), "نوبة عمل محجوزة" with "ستبدأ في … دقيقة", the time range and بدء نوبة العمل (locked outside the window, with why); while working "نوبة العمل الحالية", تمديد and إنهاء; the block notice; الطلبات الجديدة as cards with قبول and تخطي.
  - The offer popup over every tab: it vibrates, counts down, and rings again each round; back leaves it on الرئيسية until the next round. A skip shows the warning or the block at once (push in Phase 16).
  - الطلبات الحالية: his orders not yet delivered.
  - تفاصيل الطلب as in the photo: البائع with عرض الموقع, the customer with call, SMS and WhatsApp, المنتجات folded with each line's photo [Client], ادفع نقداً للبائع, المبلغ — تحصيل النقود, then the step button.
  - حسابي › العمل › نوبات عملي: his week.
  - The admin's الحسابات: a المندوبين tab; a driver account has no store.
- **[Open] not captured:**
  - The driver's الرئيسية and الطلبات الحالية (§15.1 #9): the status pill and the shift card follow the client's reference from another app; the cards use the store's card look.
  - The offer popup (the store's popup look), the warning and block wording, and the نوبات عملي screen.
  - المندوبين and نوبات العمل والقواعد in the dashboard (the orders-table look; names ours).
  - Stores have no written address: عنوان البائع shows the store's zone, and the customer's area is their address's zone.
- **[Derived]**
  - The admin may start a man's shift from 30 minutes before it until it ends; a shift he already worked (ended early) does not start again, the next one does.
  - تمديد is offered during the shift; ending it keeps the orders he holds.
  - He goes out (خارج للتوصيل) only once the store marked the order ready; the admin's 🛵 works until then and may replace the man who had it.
  - Disabling a delivery man ends his shift.
- **Changed from the plan:** speed points (§10) wait for Points (Phase 18); his own fee values (§8.7) and earnings wait for history and fines (Phase 24); the warning goes by push with Phase 16.
- **Phone verification:**
  - Set a week in نوبات العمل والقواعد; sign in as the delivery man and start the shift in its window; extend; end.
  - Two delivery men on shift: a store accepts an order; both phones vibrate and pop up; one accepts, the other's popup goes.
  - Skip three offers: the warning, then the block.
  - وصلت للمتجر, wait for تم التجهيز, خارج للتوصيل, تم التوصيل; call and WhatsApp the customer; عرض الموقع.
  - In the dashboard: 🛵 on an order, and بدء الشفت for a late man. In the admin's app: add a delivery man.

## Phase 14: Order status and the delivered view

Contract §8.8: the order's status while it is active (no driver location: live tracking is out of scope); the plain details view once delivered; reorder inside طلباتي.

- **Migration 0013:** order lines also keep the chosen options and struck-out ingredients by id, so "اطلب تاني" can rebuild them. Lines placed before this have none and come back without choices.
- **Shared (TDD):** `customerSteps` (review → preparing → ready → out for delivery → delivered; a pickup has no "out for delivery"; none for a rejected or cancelled order), `customerStatusLabel` (a pickup reads "جاهز للاستلام" and "تم الاستلام"), `canReorder`; the details and reorder shapes.
- **API:**
  - `GET /v1/me/orders/:id`: the customer's own order with its lines, address, captain and payment (404 for anyone else's).
  - `POST /v1/me/orders/:id/reorder` (`replaceCartId` optional): the order's lines back in the cart with their choices, added like "+" (up to the quantity limit). Lines gone from the menu or whose choices changed are left out and counted (`skipped`); none left is `CART_ITEM_UNAVAILABLE`. An order still running is `ORDER_STATUS`. (Changed 2026-11-26: the lines go in that store's own cart beside any other, also while it is closed, and `replaceCartId` is gone; see the rework below.)
  - Live socket: a customer joins their own room and hears `order.status` when the store moves the order, a delivery man takes it or moves it, or the admin assigns one.
- **App:**
  - طلباتي: a card opens تفاصيل الطلب; the list and the open order refresh live.
  - تفاصيل الطلب as in the photo: the arrow back, the green "تم التوصيل" pill with a tick, the store's logo, name, date and "رقم الطلب", عنوان التوصيل with a pin, معلومات المندوب (الاسم), the lines "2 × name" with prices and choices, المجموع, رسوم التوصيل, **قيمة الطلب**, طريقة الدفع, وقت التوصيل. No رسوم الخدمة (owner, 2026-11-25).
  - "اطلب تاني" fills the cart and opens it; a cart from another store asks first; what was left out is said in a toast.
- **[Open] not captured:** the order screen while it runs: the same details with a "حالة الطلب" list of steps (done, now, next) under the store.
- **[Derived]**
  - "اطلب تاني" shows once the order is over (delivered, rejected or cancelled), at the bottom of تفاصيل الطلب; never as a one-tap button outside طلباتي [Client].
  - It adds to a cart of the same store rather than emptying it.
  - A pickup shows "استلام من المحل" with the store's name instead of the address, and وقت الاستلام.
- **Phone verification:**
  - Place an order; open it from طلباتي and watch its steps move as the store accepts and marks it ready, and as a delivery man takes it (his name appears).
  - Once delivered: the plain view matches the photo.
  - "اطلب تاني": with an empty cart, with another store's cart (the question), and with an item turned off in the menu (the toast).

## Phase 15: Ratings, complaints and support

Contract §8.8 and §8.14: star rating with good/bad chips and text; order problems open a support ticket; suggestions and complaints (general or about a past order); contact us; dashboard الشكاوى والاقتراحات.

Owner's answers before the phase (2026-11-25):
- 1 to 3 stars is a bad rating (the problem chips); 4 and 5 is good (the good chips).
- The rating screen opens by itself once, the next time the app opens after delivery; "قيّم طلبك" in the order's details too.
- The admin reads complaints and suggestions, calls or WhatsApps the customer and marks them done. No reply screen in the app.
- The admin keeps the "تواصل معنا" numbers in the dashboard.

- **Migration 0014:** `ratings` (one per order: stars, chips, text), `tickets` (complaint or suggestion, an optional order, open or done, who closed it), `support_phones`; the store's `rating_sum` and `rating_count`; `orders.rating_skipped_at` (✕ on the popup); the audit log's target may be a ticket.
- **Shared (TDD):** Tawsilty's 6 problem chips and 6 good chips, the word under each star, `isBadRating`, `ratingProblem` (a bad rating needs a chip; the chips must fit the stars), `ticketProblem`; the API shapes; `ALREADY_RATED`.
- **API:**
  - `POST /v1/me/orders/:id/rating` (delivered orders, once; the store's sum and count move in the same transaction), `GET /v1/me/rate-prompt`, `POST /v1/me/orders/:id/rating/skip`; the order's details carry `rating`.
  - `POST /v1/me/tickets` (a complaint may name the customer's own order; a suggestion may not), `GET /v1/support/phones`.
  - Admin: `GET /v1/admin/tickets` (by type and status), `PATCH /v1/admin/tickets/:id` (done or open again), `GET /v1/admin/ratings`, `GET|PUT /v1/admin/settings/support-phones`. Changes go in سجل التغييرات.
  - Store lists and the store page show the average of the ratings (2 decimals) instead of "جديد".
- **Dashboard:** العملاء › الشكاوى والاقتراحات with الشكاوى, الاقتراحات and التقييمات tabs: the customer with call and WhatsApp, the text, the order and store, مفتوحة / تم الحل; التقييمات with the stars, the chips and the comment. الإعدادات › أرقام التواصل.
- **App:**
  - The rating screen as in the photo: ✕ on the beige top, the logo, "كيف كان طلبك من …؟", the stars and their word, the chips, the red "اختر سبب واحد على الأقل", "أخبرنا المزيد" and "أكمل" (grey until complete). It opens by itself once when the app opens; ✕ stops it for that order.
  - تفاصيل الطلب: "قيّم طلبك" once delivered, "تقييمك" with the stars after; "تواصل مع الدعم الفني" opens a complaint about the order.
  - حسابي › الدعم والمساعدة: تقديم مقترح, تقديم شكوى (the "نوع الشكوى" menu: طلب سابق → pick the order, عامة), التواصل معنا (the sheet of numbers; a tap calls).
  - تقديم شكوى / تقديم اقتراح as in the photos: "ما هو شكواك", the underlined field, "ارسال".
- **[Open] not captured:**
  - The good chips and the words for 2 to 5 stars (سيئة, مقبولة, جيدة, ممتازة), and "ما الذي أعجبك؟".
  - The forms' drawings (an icon stands in), the order picker, the thank-you and sent toasts.
  - الشكاوى والاقتراحات and أرقام التواصل in the dashboard (the orders table's look; names ours).
- **[Derived]**
  - The popup asks about delivered orders of the last 3 days only.
  - The rating is of the store; it moves the store's stars. The delivery man is not rated here (his speed points come with Phase 18).
  - The complaint-type menu floats in the middle of the screen.
  - A complaint about an order names it under the question.
- **Phone verification:**
  - Deliver an order, close and open the app: the rating screen comes up. Rate 2 stars (needs a chip), and another order 5 stars (no chip needed). The store's stars change in the list.
  - ✕ on the popup: it does not come back; "قيّم طلبك" in the details still works.
  - Send a complaint (عامة and طلب سابق) and a suggestion; see them in the dashboard; WhatsApp the customer; mark one done.
  - Add numbers in أرقام التواصل; open التواصل معنا and call one.

## Phase 16: Notifications and push

Notification list, notification settings (push only; no SMS), push tokens sent through Expo's push HTTP API with no SDK, order status pushes, dashboard الإشعارات التفاعلية campaigns.

Owner's answers before the phase (2026-11-25):
- Pushes: the customer's order status; the store's new order; a delivery man's new offer, his order ready, and the skip warning and block.
- Campaigns go to every customer, or to customers with an address in one zone.
- Campaigns are sent now only (no scheduling).

- **Migration 0015:** `push_tokens` (one per phone, moving to whoever signed in last), `notifications` (الإشعارات, read or not, where a tap goes), `campaigns`; `users.notifications_enabled`; the audit log's target may be a campaign.
- **Shared (TDD):** every notice's wording in Arabic and English, `customerStatusNotice` (accepted, rejected, on its way, delivered; a pickup's ready and picked up), `isExpoPushToken`; the API shapes.
- **API:**
  - Expo's push HTTP API, no SDK, in chunks of 100, with EXPO_ACCESS_TOKEN when set; a DeviceNotRegistered answer drops the token. Nothing is sent while NODE_ENV is test; the API tests catch the pushes in memory.
  - `POST|DELETE /v1/me/push-tokens`, `GET /v1/me/notifications` (newest first, `limit`, `before`, the unread count), `POST /v1/me/notifications/read`; `PATCH /v1/me` takes `notificationsEnabled`.
  - Who is told: the store's partners of a new order; the customer when the store or the delivery man moves the order; every delivery man on shift and not blocked of a new offer (push only, not kept); his order ready; his skip warning and block. Each notice goes in الإشعارات, in the account's language, after the change is saved; disabled and deleted accounts get nothing; "تفعيل الإشعار" off stops the push only.
  - `POST /v1/admin/campaigns` (title, message, a zone or every customer), `GET /v1/admin/campaigns`; recorded in سجل التغييرات.
- **Dashboard:** التسويق والعروض › الإشعارات التفاعلية: the title, the message, "إلى" (كل العملاء or a zone), a confirm, "تم الإرسال إلى N عميل", and the sent ones.
- **App:**
  - After sign-in the app asks for permission once and sends the phone's token; signing out takes it back. A push shows on top even with the app open; tapping one opens its order (or الرئيسية for an offer).
  - حسابي: the bell opens الإشعارات and shows a red dot for new ones; "إعدادات الإشعارات" in الحساب, for every account.
  - الإشعارات as in the photo: the white header with the chevron, the pale page, and "لا توجد إشعارات — ستظهر هنا إشعاراتك عند وصولها" with the violet bell.
  - إعدادات الإشعارات as in the photo, without the SMS switch: "حسابي  اعدادات الخدمات والإشعارات", the orange bell tile, "تفعيل الإشعار".
- **[Open]**
  - The Expo project exists (2026-11-26); its ID is in `app.config.ts`. Real pushes need an app built by the GitHub workflows (not Expo Go).
  - Android FCM set up (2026-11-26): Firebase project `wassal-app`, its `google-services.json` in the git-ignored `keys/` (the `GOOGLE_SERVICES_JSON_BASE64` secret on CI, written by the APK and AAB workflows), and its FCM V1 service account key uploaded to the Expo project's credentials for `com.wassal.app` and, since 2026-12-04, `com.bittech.wassal` (the same key; `google-services.json` lists both). iOS push waits for the Apple developer account (contract §15.1 #8).
  - The notices' wording, the list's rows, the dashboard page (not captured).
- **[Derived]**
  - An offer pushes once, when the store accepts; the 60-second rounds do not push again.
  - Opening الإشعارات marks them read.
  - A pickup's "ready" pushes the customer.
- **Changed from the plan:** the store's ring sound for a new order (Phase 12) is the push's sound for now.
- **Phone verification (needs an app built by the GitHub workflows, and FCM on Android):**
  - Allow notifications; place an order: the store's phone gets "طلب جديد"; accept it: the customer's gets "تم قبول طلبك"; tap it: the order opens.
  - Two delivery men on shift get "طلب جديد متاح"; the one who takes it gets "الطلب جاهز" when the store marks it ready; three skips bring the warning and the block.
  - Turn "تفعيل الإشعار" off: no more pushes, the list still fills.
  - Send a campaign to a zone from the dashboard; only that zone's customers get it.

## Phase 17: Wallet

Contract §8.15: balance, additions and deductions, paying with the wallet. E-wallet top-up is excluded for now (§15.1 #2).

Owner's answers before the phase (2026-11-26):
- "رصيد المحفظة" pays as much as the wallet holds, up to the order total; cash on delivery pays the rest.
- A rejected or cancelled order's wallet money goes back to the wallet at once.
- The delivery man collects only the cash part; the app owes him the wallet part (settled outside the app for now).
- The admin adds or deducts with a reason; a deduction never takes the balance below 0.

- **Migration 0016:** `wallet_transactions` (add or deduct; admin, order or refund; the amount, the reason, the order, who added it); `users.wallet_balance`; `orders.wallet_paid`.
- **Shared (TDD):** `walletPays` (as much as it holds, up to the total, in piastres), `cashDue`, `adjustProblem` (above 0, up to 10,000, piastres, a reason, never over the balance); the API shapes; the audit action `customer.wallet`.
- **API:**
  - `GET /v1/me/wallet`: the balance and the movements, newest first.
  - The checkout quote gives `walletBalance`; `POST /v1/me/orders` takes `expectedWalletPaid`, and a balance that moved since the screen loaded is a changed bill (409 CHECKOUT_TOTAL_CHANGED). The payment and the order are saved together, with the customer's row locked; a retried tap takes nothing more.
  - A store's رفض gives the wallet money back in the same save.
  - Orders carry `walletPaid` for the customer, the store and the admin; the delivery man's "تحصيل النقود" is the cash part only.
  - `GET /v1/admin/customers?q=` (name, phone or email) and `POST /v1/admin/customers/:id/wallet` (422 WALLET_BALANCE over the balance), recorded in سجل التغييرات.
- **Dashboard:** العملاء › العملاء: the customers with their wallet balance and the search; the wallet button adds or deducts with the amount and the reason. The store's order details show "المدفوع من المحفظة" in red and المجموع as what is left to collect ("مدفوع بالكامل" when nothing is); the admin's الطلبات shows the wallet's part under the total.
- **App:**
  - حسابي: the محفظتي tile with the balance opens حركة المحفظة.
  - حركة المحفظة as in the photos, without "شحن المحفظة": the orange "رصيد المحفظة" card, الإضافات and الخصومات with their empty states (the green and the red arrow).
  - إتمام الدفع: "رصيدك" with "رصيد المحفظة" and its switch, "المتاح <amount>", or "لا يوجد رصيد متاح" in red with the switch off; switched on, "المدفوع من المحفظة" shows in the summary and الإجمالي and "تنفيذ الطلب" show the cash left.
  - The order details (customer and store) show the wallet's part; the delivery man's details show it under "تحصيل النقود".
- **[Open]**
  - The movements' rows (not captured): the reason ("دفع الطلب #…", "استرداد الطلب #…", or the admin's reason), how long ago, and the amount in green or red.
  - The dashboard's العملاء page (not captured); the customer's profile, orders and block are not built yet (§11 A3).
- **[Derived]**
  - The switch starts off.
  - The customer sees the admin's reason on the row.
  - The most the admin adds or deducts at once: 10,000 ج.م (Tawsilty's top-up limit).
  - The app shows the newest 200 movements.
- **Phone verification:**
  - With an empty wallet, محفظتي shows 0.00 ج.م; حركة المحفظة shows both empty states and no "شحن المحفظة"; checkout shows "لا يوجد رصيد متاح" with the switch off.
  - The admin adds 50 with a reason in the dashboard: the tile, the card and الإضافات show it.
  - Order for more than 50 with the switch on: the summary takes 50 and "تنفيذ الطلب" shows the rest; الخصومات shows "دفع الطلب #…"; the store's details show "المدفوع من المحفظة" and the rest as المجموع; the delivery man's "تحصيل النقود" is the rest.
  - The store rejects such an order: the 50 comes back in الإضافات as "استرداد الطلب #…".

## Phase 18: Points

Contract §8.16: earning per order, progress to 240, value, earned and spent tabs, redeeming.

Owner's answers before the phase (2026-11-26):
- Two settings, not one rate: what earns a point (كل X ج.م = نقطة) and what a point pays (ج.م). One rate both ways would give back 100% of what is spent.
- The part paid from the wallet earns points like cash.
- With both switched on, the wallet pays first, then points, then cash.
- The delivery man's speed points move to Phase 24, with his history and money.

- **Migration 0017:** `points_settings` (one row: earn every, point value, minimum), `points_transactions` (add or deduct; order, refund or admin); `users.points_balance`; `orders.points_spent`, `points_paid` and `points_earned`.
- **Shared (TDD):** `pointsEarned`, `earnBase` (the items only; what points paid earns nothing), `pointsPay` (whole points, after the wallet, up to what is due, the fee included, none below the minimum), `pointsWorth`, `pointsToGo`, `pointsAdjustProblem`; `cashDue` takes the points too; the audit actions `customer.points` and `settings.points`.
- **API:**
  - `GET /v1/me/points`: the balance, its value, the rules and the movements.
  - The quote gives `pointsBalance` and the rules; `POST /v1/me/orders` takes `expectedPointsSpent`, checked like the wallet's. What an order earns is fixed when it is placed and given when it is delivered (by the store, a pickup, or the delivery man); a rejected order gives its points back.
  - Orders carry `pointsSpent` and `pointsPaid`; the delivery man's "تحصيل النقود" leaves out what points paid.
  - `GET|PATCH /v1/admin/settings/points`; `POST /v1/admin/customers/:id/points` (422 POINTS_BALANCE over the balance); both recorded in سجل التغييرات.
- **Dashboard:** الإعدادات › النقاط with the three fields and an example; العملاء shows each customer's points and adds or deducts them with a reason; the store's details and the admin's الطلبات show what points paid.
- **App:**
  - نقاطي as in the photo: the orange card with رصيد النقاط, the bar to the minimum, "باقي <n> نقطة للاستبدال", قيمة نقاطك and الحد الأدنى للاستبدال; المكتسبة / المنفقة with "لا توجد نقاط مكتسبة".
  - حسابي: نقاطي beside محفظتي. الرئيسية: "استخدم ووفر" with نقاطي and المحفظة, as in the photo.
  - إتمام الدفع: a نقاطي row under رصيد المحفظة with its switch, "<n> نقطة = <amount>", or "باقي <n> نقطة للاستبدال" in red with the switch off; switched on, "المدفوع بالنقاط" shows in the summary.
  - The order details (customer, store, delivery man) show what points paid.
- **[Open]**
  - المنفقة's empty state, the movement rows and the checkout's points row are not captured.
  - The dashboard's النقاط page (not captured).
- **[Derived]**
  - The defaults: 10 ج.م earn a point and a point pays 0.10 ج.م (1% back); 100 points to spend (owner's default).
  - Points pay the items before the fee when working out what earns.
  - What an order earns is fixed when placed; a rejected order gives its points back; the admin's deduction never goes below 0.
  - "يمكنك استبدال نقاطك الآن" once the minimum is reached.
- **Phone verification:**
  - With no points, نقاطي shows 0, "باقي 100 نقطة للاستبدال", 0.00 ج.م and "لا توجد نقاط مكتسبة"; حسابي and الرئيسية open it.
  - Order 170 ج.م of items for delivery and have it delivered: 17 points come in المكتسبة.
  - The admin adds 1000 points: checkout shows "1000 نقطة = 100.00 ج.م"; switched on, the summary takes them, and the delivery man's "تحصيل النقود" is the rest.
  - The store rejects such an order: the points come back.

## Phase 19: Invite friends

Contract §8.17: codes, rewards with their limits and expiry, monthly cap, friends list, share sheet and WhatsApp.

Owner's answers before the phase (2026-11-26):
- Tawsilty's rules, as admin settings: the inviter gets 300 ج.م (at most 30 an order, 30 days) once the friend's first order is delivered; the friend gets 25 ج.م at sign-up (30 days) and must get a first order within 30 days; invite money pays restaurant and market orders only.
- The monthly cap is in ج.م: 1000 ج.م of rewards a month.
- Expiry is a switch in the settings.

- **Migration 0018:** `invite_settings` (one row with Tawsilty's numbers), `invites` (inviter, friend, waiting / rewarded / missed, the reward), `invite_credits` (each piece of invite money: what is left, the per-order limit, the expiry), `invite_credit_uses` (what an order took, so a rejection puts it back); `orders.invite_paid`; the wallet's reasons gain the invite reward, the welcome money and expiry.
- **Shared (TDD):** `walletPlan` (invite money first, the soonest to expire first, each piece within its per-order limit, restaurant and market orders only, then the regular balance), `inviteRewardFor` (the month's cap), `firstOrderInTime`, `inviteExpiry`, `inviteSettingsProblem`, `INVITE_DEFAULTS`; the overview shapes; the audit action `settings.invites`.
- **API:**
  - Sign-up with a code keeps the invite and gives the friend the welcome money.
  - A friend's first delivered order (by the store, a pickup, or the delivery man), within the days, gives the inviter the reward up to what the month allows; otherwise the invite is missed. One step after every delivery does this and the points.
  - The checkout quote's `walletBalance` is what the wallet can pay on this order; placing takes invite money piece by piece and records `invitePaid`; a rejection puts it back on its pieces.
  - Expired invite money leaves the wallet with its own row, when a wallet is read or every hour; with the switch off it never expires.
  - `GET /v1/me/invite` (the code, the rules, ربحت, رصيدك المتاح, what the month still allows, the friends); `GET|PATCH /v1/admin/settings/invites`, recorded in سجل التغييرات; the home card's amounts come from the settings.
- **Dashboard:** التسويق والعروض › مكافآت الدعوة with every amount, the days and the expiry switch; the store's details show "المدفوع من رصيد دعوة الأصدقاء" in red.
- **App:**
  - ادعُ أصدقاءك as in the photos: the orange card with the reward, رمز دعوتك with نسخ, واتساب and مشاركة; ربحت and رصيدك المتاح (opening the wallet); "كيف تعمل الدعوة؟" with the admin's rules (without the days when nothing expires) and "متبقٍ لك <n> مكافآت هذا الشهر."; the friends, or "لم يسجّل أحد برمزك بعد".
  - حسابي: the orange invite card with رمزك and مشاركة, as in the photo; الرئيسية's invite card opens ادعُ أصدقاءك.
  - حركة المحفظة names the invite rows; the order details show what invite money paid.
- **[Open]**
  - The friends' rows, the shared message's wording and the dashboard page (not captured).
- **[Derived]**
  - Invite money pays before the regular balance, the soonest to expire first.
  - A reward the month's cap leaves at 0 counts as missed; a partial one is paid.
  - Friends show by first name only.
  - The admin's deduction takes regular money first, then invite money.
  - The month is Cairo's calendar month.
- **Phone verification:**
  - Customer A shares the code by WhatsApp; customer B signs up with it: B's wallet shows 25 ج.م as "رصيد دعوة صديق"; A's ادعُ أصدقاءك lists B as "بانتظار أول طلب".
  - B's first order is delivered: A gets 300 ج.م ("مكافأة دعوة صديق"), ربحت shows 300, and "متبقٍ لك 700 مكافآت هذا الشهر.".
  - A orders from a restaurant with the wallet on: only 30 of the 300 is taken; from a pharmacy none of it is.

## Phase 20: Offers, coupons and banners

Contract §8.2 and §8.10: offer banners, the mart banner with its product row, offer tiles, coupons, offers grouped by the customer's coupon, "عروض التوصيل" and "خصومات" filters; dashboard management.

Owner's answers before the phase (2026-11-26):
- Vouchers (قسائم) and checkout coupons are one kind of code: one naming a store shows in its قسائمي sheet; any code can be typed at checkout.
- Who pays a discount (the app or the store) is set per offer.
- The admin sets how often a customer may use a code, and an optional total for everyone.
- The admin alone makes offers, codes and banners; stores cannot.
- A code takes a fixed amount or a percentage with an optional cap.
- A product discount is a new price per product, with the old price struck through.
- At checkout the code comes first, then the wallet, then points, then cash.
- A banner opens a store, or the store's products as one grid (the mart banner).

- **Migration 0019:** `coupons` (the code as typed and as matched, its store or none, amount or percentage, cap, minimum, dates, uses per customer and in all, who pays, on/off), `coupon_uses` (one per order; a rejection deletes it), `banners` (image, carousel or rail, store, what it opens, order, on/off); `products.old_price` and `discount_paid_by`; `stores.free_delivery_from` and `free_delivery_paid_by`; on `orders` the code, its discount and payer, the waived delivery fee and its payer, and the product discounts the app pays; audit targets for codes, banners and products.
- **Shared (TDD):** `couponDiscount`, `couponProblem` (not found, other store, below the minimum, used, used up), `couponInputProblem`, `normalizeCode`, `deliveryDiscount`, `productSaving`, `discountRange`, `storeItemsBase` (what the store is paid on, by who pays each discount), `hasOffer`; the `خصومات` and `عروض التوصيل` filters; `formatDay` ("30 نوفمبر 2026").
- **API:**
  - `GET|POST /v1/admin/coupons`, `PATCH|DELETE /v1/admin/coupons/:id` (a code matching another however it is typed is 409 `COUPON_CODE_TAKEN`); `GET|POST /v1/admin/banners`, `PATCH|DELETE /v1/admin/banners/:id`; `PUT /v1/admin/products/:id/discount`; the store's free delivery on `PATCH /v1/admin/stores/:id`. Each change is in سجل التغييرات. A partner's product form refuses an old price.
  - Every store a customer sees carries its offers: its newest own code, its free delivery and its product discounts. The store page adds قسائمي: the codes that work there now, its own first, then the app's.
  - `GET /v1/catalog/offers?kind=&scope=` lists the stores with that kind of offer; `/v1/catalog/stores` takes `discounts` and `freeDelivery`.
  - `GET /v1/catalog/home` adds the active banners of visible stores; a rail brings the store's first 10 products.
  - The quote and the order take `couponCode`: a code that cannot be used is 422 with its reason; placing locks the code, so a limited code's last use goes once. Free delivery waives the fee and the quote shows the usual one. The store is paid on its full prices less what it pays itself; points are earned on the items less the code.
- **Dashboard:** التسويق والعروض › البنرات, الكوبونات والقسائم and خصومات المنتجات; the store form's توصيل مجاني; the store's order details show "خصم الكوبون".
- **App:**
  - الرئيسية: "العروض والكوبونات" (three tiles opening the offers screen on their tab), the banner carousel with its dots, and the rails with their products' "+".
  - The offers screen as in the photos: the orange header following the tab, خصومات · كوبونات · عروض التوصيل and الكل · مطاعم · متاجر أخرى.
  - Store rows: the lime discount, the green free delivery and the voucher badge; free delivery on every order strikes the fee through beside "مجاني". The chips خصومات and عروض التوصيل.
  - The store page: the voucher, free-delivery and discount cards; قسائمي with copy; the market's "العروض" rail with "وفر …" and the struck old price; one grid for "عرض الكل" and "عرض المنتجات".
  - Checkout: "وفر على طلبك" with تطبيق and "من فضلك أدخل الكوبون أولا"; "خصم الكوبون" in the summary; the usual fee struck through on a free delivery. The order details show the code's discount.
- **[Open]**
  - The dashboard pages, the code error texts and "المزيد من المعلومات" (not captured; it shows the rule).
  - Tawsilty's coloured store sections ("الأكثر طلبًا 🔥") and the market's themed rails are not built.
  - "Offers grouped by the customer's coupon" is read as the كوبونات tab: the stores with their own codes.
- **[Derived]**
  - The row's voucher is the store's newest own code; codes for every store show only in قسائمي.
  - Free delivery from 0 is every order; it counts the items after product discounts, before the code.
  - A store-paid free delivery costs the store the fee only when the app's captains deliver.
  - "صالح حتى" ends at the end of that day in Cairo.
  - An applied code reads "إزالة"; a code that stops working is taken off with its reason.
- **Phone verification:**
  - The admin adds a carousel banner and a rail for the mart: الرئيسية slides the banner, the rail shows the products, and the rail's banner opens them as one grid.
  - The admin makes "Black Friday" (6 ج.م from 150 ج.م) for a store: its row shows the voucher badge; its page shows the card; قسائمي copies the code; at checkout it takes 6 ج.م off, and a second order is told it was used.
  - The admin sets free delivery from 300 ج.م and an old price on one product: the row shows both badges, the product shows "وفر …", and an order of 300 ج.م has the fee struck through.

## Phase 21: Lucky wheel

**Excluded for now** (contract §15.1 #10). Skipped until the owner says otherwise.

Contract §8.2: one spin a day, prizes (points or coupons) from the dashboard.

## Phase 22: Pharmacy

Contract §8.11: prescription and product-photo requests, the "اختر صيدلية" sheet, and checkout before the price is known (the 2026-11-26 capture showed there is no step where the customer confirms a price).

Owner's answers before the phase (2026-11-26):
- The pharmacy types the medicine price when it taps "قبول" (app and `/partner`). That fixes the order's total, the app's share and what the delivery man pays the store, and the customer gets a notice with the price.
- On a request the wallet may pay the delivery fee; the medicine is cash on delivery. Codes and points are not offered on requests.

- **Migration 0021:** on `orders`, `request_kind` (prescription or product), `request_image`, `request_text` and `priced_at`.
- **Shared (TDD):** `PharmacyRequest`, `OrderRequest` (with `priced`), `requestComplete` (a photo or a text), `REQUEST_IMAGE_PATTERN`, `parseRequestPrice` (Latin or Arabic digits, two decimals at most), `requestPricedNotice`. Customer, partner and admin orders carry `request`.
- **API:**
  - `POST /v1/me/uploads` (customers): the request's photo, kept at up to 1600 px under an unguessable name.
  - The quote and the order take `request` (`storeId`, `kind`, `image`, `text`) instead of `cartId`: an open, active pharmacy; a delivery; items 0; no minimum order and no free delivery; a code is 400; points are 400 on placing. The order has no lines.
  - `POST /v1/partner/orders/:id/accept` takes `{ price }`: required for an unpriced request (422 `ORDER_PRICE_REQUIRED`), refused on an order of products. It sets the items total, the total, the app's share, what the store is owed and the points earned, then sends "تم قبول طلبك" with the price and the total.
  - Fixed on the way: the delivery and points settings reads looped forever when their row was missing and two requests added it at once (a read in a transaction kept its old snapshot). The reread is now a locking read.
- **App (customer):** the pharmacies page's "سهلنا الطلب عليك" card (توصيل فوري, 30 - 60 دقيقة, روشتة طبية, صورة المنتج); "اختر صيدلية (<n>)" with "التالي" per pharmacy and "لا توجد صيدليات حالياً"; "الروشتة" with the camera box, "اختر الصورة" (التقط صورة · اختر من المعرض), "أو", "اكتب طلبك" and the red "يرجى رفع صورة او كتابة طلبك"; checkout with the red "سيتم إعلامك بسعر الطلب من قبل الصيدلية", the fees only, the wallet and no code or points; the order shows the request, and offers no "اطلب تاني".
- **App (partner) and `/partner`:** the popup and the order details show the request (its kind, its photo full size on tap, its text) instead of products, and "سعر الطلب" before "قبول".
- **[Open]**
  - The partner side of a request, the price notice wording and the "صورة المنتج" screen title are not captured.
  - The delivery man's screens show a request as an order with no lines.
  - Tawsilty's limit for "اكتب طلبك" is not captured; 500 characters [Derived].

## Phase 23: Send anything

Contract §8.12: no new screens. Seed an "اطلب دليفري" store with one 1 ج.م product; make sure the cart note reaches the driver and the store's orders.

Owner's answer before the phase (2026-11-26): an "اطلب دليفري" order has nothing to prepare and no store staff, so it goes straight to the delivery men.

- **Already there:** the seed's "اطلب دليفري" store (courier, no minimum, open all day, "موتوسيكل" with the 1 ج.م "اطلب دليفري" and its terms), given the zone and a spot like every seeded store; the cart note on the store's orders, the dashboard's الطلبات and the delivery man's order.
- **API:** a delivery from a courier store is placed as "تم التجهيز" and offered to every working delivery man at once (socket and push), skipping قبول and تم التجهيز; any other store still waits for the store. Offers carry the customer's note.
- **App:** the delivery man's offer shows "ملاحظات العميل" with the note in red.
- **[Derived]** The customer's order starts at "تم التجهيز", with the review and preparing steps already done.

## Phase 24: Driver: history and fines

Contract §10: order history with a date range, totals and complaints; fines with reasons; dashboard fines.

Moved here from Phase 18 [Owner, 2026-11-26]: the delivery man's speed points (minutes per km, levels set by the admin, paid in cash) and his نقاطي tile. And from Phase 13: his own fee values (§8.7) and his earnings.

Owner's answers before the phase (2026-11-26):
- فواتيري is his net earnings: delivery earnings plus speed points cash, less fines.
- The admin adds fines (amount, reason, maybe an order) and may delete one; the delivery man is told.
- Speed points are a balance until the admin taps "تم الصرف" when he pays them in cash; the balance starts again and the payout is listed.
- The native date picker (`@react-native-community/datetimepicker`) may be installed; the next phone check needs a new dev build.

- **Migration 0022:** on `orders`, `taken_at`, `driver_fee`, `minutes_per_km` and `driver_points`; on `drivers`, his own `base_fee`, `base_km`, `per_km`; on `driver_settings`, `speed_levels` and `point_value`; the tables `driver_fines` and `driver_payouts`; the `driver_fine` notice.
- **Shared (TDD):** `minutesPerKm`, `speedPoints` (the fastest level reached), `isSpeedLevels`, `driverEarning` (his own rule on the order's distance, else the fee before a free delivery), `isFeeRuleOrNull`, `netEarnings`, `isDayString`, `cairoDayRange` (Cairo days; the earlier day first), `fineProblem`.
- **API:**
  - Taking an order (قبول, or the admin's 🛵) fixes his earning and the time; delivering it gives his speed points from the admin's levels.
  - `GET /v1/driver/history?from=&to=`: his delivered, cancelled or rejected orders placed in those Cairo days, with the items count, the earning on a delivered one, اجمالى الارباح and عدد الطلبات المكتملة.
  - `GET /v1/driver/money` (فواتيري) and `GET /v1/driver/points` (نقاطي).
  - `PUT /v1/admin/drivers/:id/fee`, `GET /v1/admin/drivers/:id/money`, `POST` and `DELETE /v1/admin/drivers/:id/fines`, `POST /v1/admin/drivers/:id/payouts` (409 `NO_POINTS` without a balance; his row is locked so two taps pay once); each in سجل التغييرات.
  - `PATCH /v1/admin/settings/drivers` takes `speedLevels` (up to 10) and `pointValue`.
  - `POST /v1/me/tickets` takes delivery men too: a complaint names one of his orders; the admin's list says who sent it.
- **App:** حسابي as in the photo: فواتيري (net, green) and نقاطي tiles; العمل › نوبات عملي and سجل الطلبات; الدعم والمساعدة › تقديم مقترح and تقديم شكوى. "طلباتى" as in the photo: the two date boxes (the phone's date dialog), the outlined blue "بحث", the cards (code, status pill, store, "الاجمالى", the red "تقديم شكوى" opening a complaint about that order, the date in English, "+ <earning>" in green) and the grey panel. فواتيري: the net, what makes it, and الخصومات والغرامات. نقاطي: the balance and its value, the levels, the orders and payouts.
- **Dashboard:** المندوبين gets a الرسوم column and two actions: "حساب" (his net and what makes it, "تم الصرف", "إضافة خصم" with an optional order code, the fines with delete) and "رسوم" (his own fee rule). نوبات العمل والقواعد gets نقاط السرعة (levels and the point value). الشكاوى والاقتراحات marks a delivery man's ticket "مندوب".
- **[Derived]**
  - طلباتى opens on 1 January to today, as in the photo; the list changes on "بحث" only. The date is when the order was placed; a stopped order's card has the photo's pale orange band.
  - Amounts show two decimals like the rest of the app (the photo shows "25.0").
  - An order taken before this phase earns the fee the customer was asked for and no speed points.
  - Speed is from his taking the order (or the admin giving it to him) to تم التوصيل, over the store-to-customer line.
- **[Open]** The fine notice wording and the dashboard pages are not captured. In Tawsilty فواتيري opens nothing and نقاطي is the customer's points screen; ours keep their pages [Derived].
- **Rebuilt 2026-11-26:** طلباتى starts on today, reads "لا يوجد طلبات" when empty, and a card opens the order without the step button; "مدفوعة مسبقاً" when nothing is to be collected [Derived]; a complaint about an order asks "ما هو شكواك لطلب رقم …#" (customer too).
- **Phone verification (new dev build):**
  - As the admin, set speed levels and a point value; give one delivery man his own fee.
  - Deliver an order quickly: نقاطي goes up; فواتيري adds the earning and the points.
  - Fine him with a reason: the push arrives; فواتيري lists it and takes it off. "تم الصرف" in the dashboard empties نقاطي.
  - سجل الطلبات: pick the dates in the phone's dialog, "بحث", the totals; "تقديم شكوى" on a card reaches الشكاوى والاقتراحات marked "مندوب".

## Phase 25: Admin: overview and reports

Contract §11: الرئيسية overview and التقارير. Also the partner reports (demo #22, moved here from L10 on 2026-11-29): the web partner التقارير page and the app's. [Owner, 2026-11-30] Moved into the dashboard updates D0–D19 (below): الرئيسية is D2, the admin reports D4 and D8–D17, the partner reports D4.

## Phase 26: Release

Brand assets, store listings, Android and iOS builds, release checks on real phones.

Brand applied early (owner, 2026-11-26; contract §6, §15.1 #8):
- The name وصّل / Wassal, `com.bittech.wassal` (owner, 2026-12-04: `com.wassal.app` was taken on Google Play), the scheme `wassal://`; phones set to Arabic show وصّل under the icon. The Expo slug stays `tawsela` (it names the push project; only the owner sees it).
- Google Maps keys set (owner, 2026-12-05): Android, iPhone and the dashboard all draw Google's map (contract §8.9). [Open] Add Google Play's app-signing SHA-1 to the Android key after the first AAB upload (`docs/store-readiness.md` §6); the owner tests the store build's map once the app is accepted.
- The logo's colour replaces Tawsilty's orange in the app and the dashboard (orange `#D04702` since 2026-12-07, with the logo on white; before that rust `#B44A0E`, on black).
- The icon, Android adaptive icon (with its monochrome layer), splash and favicons are cut from the owner's 1254 px PNG (`docs/brand/`). iOS uses the plain icon until there is a vector for an Icon Composer one.
- The welcome screen and the dashboard sign-in show the Arabic logo; the sidebar shows the mark. [Open] English screens show the word "Wassal" until the English logo comes.
- Still to come: the English logo and a vector file (then redraw every icon), the footer credit, the store accounts.
- A new dev build is needed to see the new icon, splash, name and package; the new package installs beside the old app.

## Phase 27: Codebase folder layout

Contract §5, Code layout. Use the existing test suites after all four steps. The demo is outside this phase.

1. Mobile. Organize feature APIs, components, screens and hooks by responsibility.
2. API. Put module request DTOs in `dto/` and module guards in `guards/`.
3. Dashboard. Use the same feature folders as mobile. Route entry points live in `src/app/`.
4. Shared. Move unit tests to `test/unit/` and keep the build scoped to `src/`.

Build, lint, typecheck and all 346 unit tests passed. The mobile and dashboard end-to-end suites passed. The API run passed 207 of 208 tests, with one five-second timeout. All four tests in that file passed on an isolated retry with the original timeout. Verification for this phase was automated.

## Lamha UI move (L0–L13)

The client saw the APK and said the lamha demo looks far better (2026-11-28). The mobile app's UI moves to the look of `apps/demo`'s lamha screens (the customer and rider screens, and the partner menu, reports and account): paper background, receipt cards with torn edges, dashed perforations, dotted leaders, highlighter totals, stamps, the pen/stamp/void colour roles and **Noto Sans Arabic**. Where a lamha screen exists, its Arabic wording replaces ours. The main colour stays the logo's (orange `#D04702` since 2026-12-07; lamha's `#F55905` is not used). **Scope:** the mobile app only, all four roles; the web dashboard keeps its look. Features stay as built; demo-only features are added only when the owner picks them.

**Reference shots:** `.impeccable/lamha/` (git-ignored), phone width 390, named `c*` customer, `r*` rider, `p*` partner. The demo runs with `pnpm --filter ./apps/demo dev` (port 3002); delete `apps/demo/AGENTS.md` afterwards.

**Our screens** are shot from the app's web build at the same width: the API on 4000 (`pnpm --filter @tawsela/api dev`, on the migrated and seeded dev database) and `pnpm --filter @tawsela/mobile web` (port 3001); sign in with a seed account (`01000000001` admin, `…02` partner, `…03` driver, the root `.env`'s `SEED_PASSWORD`). On web the map and the secure store are stand-ins (`apps/mobile/metro.config.js`, `apps/mobile/web/`). Don't set `CI=1`: it turns off file watching, so edits never reach the page. Shots go to `.impeccable/ours/` (git-ignored) and are compared with the demo's before each L commit.

**Each phase:** shoot the demo pages in the phase (plus any sheet or state not yet shot) and our matching screens; list the differences per screen (layout, parts, words); rebuild on real data; change the Arabic strings to lamha's and update the tests and contract text that quote the old ones; English strings follow the new Arabic meaning; full green; one commit; the phase stays 🔍 until checked on the phone.

| # | Phase | Our screens | Lamha source |
|---|---|---|---|
| L0 | Foundation | shared components, tab bars, theme, font | `globals.css`, `components/ui/*`, `tab-bar.tsx` |
| L1 | Home, store lists, search | `customer/index`, `stores/[vertical]`, `search` | `c02`, `c03`, `c04`, `c02b` address sheet |
| L2 | Store page and product sheet | `store/[id]` (index, products, category, search) | `c05`, item sheet |
| L3 | Carts and checkout | `customer/cart`, `cart/[storeId]`, `checkout` | `c06` |
| L4 | Orders and rating | `customer/orders`, `order/[id]`, `rate/[id]` | `c07`, `c19` |
| L5 | Account, profile, addresses, favourites, notifications | `customer/account`, `profile`, `address/*`, `favorites`, `notifications`, `notification-settings` | `c12`, `c13`, `c14`, `c11`, `c16` |
| L6 | Wallet, points, invite, offers, support | `wallet`, `points`, `invite`, `offers`, `support/[type]`, `support-orders` | `c18`, `c15`, `c08`, `c17` |
| L7 | Pharmacy, send anything | `pharmacy-request`, the send-anything store | `c09`, `c10` |
| L8 | Welcome and sign-in | `(auth)/*` (8 screens) | `c01*` (only welcome and the code step have a twin) |
| L9 | Driver | `driver/*`, `driver-*` (10 screens) | `r00`–`r05` |
| L10 | Partner | `partner/*`, `partner-order/[id]` | `p03`–`p05` (orders have no lamha twin) |
| L11 | Admin mobile | `admin/*` | none: built from lamha's parts |
| L12 | Live support chat and FAQ (#15) | a new chat screen from الدعم; the admin's chat inbox (web dashboard and admin mobile) | lamha's support screen (`c17`) and parts |
| L13 | App version check (first), English LTR pass, APK, phone check | every screen; the version check: the app sends its build (`X-App-Build`, `X-App-Platform`), `GET /v1/app/version-policy` with each platform's minimum and latest build set in the API's code (`app-version.policy.ts`, no store link), the API refuses builds below the minimum (426), a blocking "update" screen below it and a dismissible prompt below the latest [Owner, 2026-11-29: must be in the first build users install] | |

**Demo features added (owner's picks, 2026-11-28).** Each is built inside its L phase, in the lamha look, with API, tests and contract entries like any feature.

| Phase | # | Feature | Decided |
|---|---|---|---|
| L1 | 1 | Points and wallet shortcut cards on home | |
| L1 | 2 | Coloured store sections on home | Managed from a new web-dashboard page (current dashboard look) |
| L1 | 3 | Strip for the order in progress on home | With the free-cancel countdown only if a cancel feature exists (it does not; #10 was not picked) |
| L1 | 4 | Search: recent searches, "what Fayoum orders today", "send a rider" on no results | No voice search |
| L2 | 5 | Store page: share link, info sheet, reviews list | A review shows first name, stars, date, text and the store's reply |
| L2 | 6 | Note to the store per item | |
| L3 | 7 | Cart: "add X and delivery is free" bar | |
| L3 | 8 | Rider tip at checkout | 5 / 10 / 20 ج.م, any amount, or "لأ شكراً"; added to the cash collected; 100% to the rider |
| L4 | 13 | Complaint: pick the problem items and attach photos | |
| L5 | 20 | Notification sound switch | |
| L12 | 15 | Live support chat and FAQ | Included, in its own phase (owner, 2026-11-28) |
| L7 | 18 | Send anything as a real form | Pickup and drop-off, item type, size; price from an admin zone-to-zone table plus a size extra; the sender pays cash at pickup |
| L7, L10 | 19 | Pharmacy prices the prescription | The pharmacy prices it in the partner app, the customer approves; auto-cancelled after 30 minutes (customer notified, can send to another pharmacy) |
| L8 | 17 | Intro slides, browsing without an account, area pick, Google and Apple sign-in | Guests sign in at checkout and keep their cart. Google and Apple are built but hidden until the owner provides the Google OAuth client and Apple developer access |
| L9 | 26 | Rider earnings | Today's statement and tips only (no bonus, no cash pay-in) |
| L10 | 21 | "Busy" store status | The partner types the extra minutes added to the delivery time |
| Phase 25 | 22 | Partner reports | Order counts, top items, peak hours; statement: sales, the commission, net already received from drivers (no bank payouts). [Owner, 2026-11-29] Moved out of L10 to Phase 25, built with the admin reports after its own thinking pass; L10 keeps the reviews and replies (#23) |
| L10 | 23 | Reply to reviews | Shown under the review on the store page |
| L10 | 24 | Edit a product's price from the app | Live at once; each change logged for the admin |

Not taken: 9 (points at checkout already exist), 10–12, 14, 16, 25, 27, 28; and the lucky wheel, customer live tracking, card payment and top-up, the single-cart conflict sheet and partner sign-up.

**L0 detail.** `theme.ts` gets lamha's roles: `paper #F5F5F5`, `sheet #FFFFFF`, `ink #262626`, `ink2 #6B6B6B`, `ink3 #767675`, `rule #E5E5E5`, `leader #BFBFBF`, `pen` = rust with its 700/900/100/50 shades, `stamp #05A437`/`#EBF4E5`, `void #C01B21`/`#FAEBE9`, `marker #CFFF00`, `markerSoft #FEF2D7`, `cocoa #411517`, `gold #EAA407`; card radius 14; the sheet and lift shadows. Font: Noto Sans Arabic (`@expo-google-fonts/noto-sans-arabic`) replaces Alexandria. Shared parts rebuilt: receipt card with a torn edge (SVG), perforation, leader, highlighter, stamp with its drop-in, top bar, stepper, segmented tabs, switch, empty state, section header, photo, store letter-logo, rating, button, sheet, toast, press-scale, and the tab bars with lamha's ink line. Contract §6 and rule 4, and rules 3–4 above, stop saying "match Tawsilty's look".

## Home screen control (H1–H6)

[Owner, 2026-11-29] Everything that shapes the customer's home is managed from one dashboard category, الشاشة الرئيسية, and the admin decides which blocks exist and their order. Compared from the screens of our app, Tawsilty (`.impeccable/phone/customer/home/`) and lamha (`.impeccable/lamha/c02-*`).

**Blocks on home today:**
- **Built and managed, but on scattered pages:**
  - icon tiles: a tile opens a vertical or one store;
  - coloured store sections;
  - carousel slides and product rails, both on one banners page;
  - the invite card's amounts.
- **Built but fixed in code:**
  - the offer tiles;
  - the points and wallet cards;
  - the carousel heading;
  - the order of all blocks.
- **Not built:**
  - Tawsilty-style rails;
  - lamha's all-stores list and floating invoice bar;
  - per-area blocks.
- **Always on top and not managed:** the header (address, favourites, search) and the order-in-progress strip.

Each phase follows the rules above: tests first, full green, one commit, and the status kept here.

| # | Phase | What it does | Touches | Status |
|---|---|---|---|---|
| H1 | One category | A new sidebar group **الشاشة الرئيسية** holds مربعات الرئيسية, البنرات المتحركة, أقسام الرئيسية الملونة and أشرطة المنتجات, under new `/home-screen/*` paths; the old paths redirect. The banners page splits in two: the carousel's slides and the product rails, each page listing and adding only its own place | Dashboard | ✅ built and green (2026-11-29) |
| H2 | Order and show/hide | A page **ترتيب الشاشة الرئيسية** lists every block as its own row: each coloured section, each rail, the tiles, the carousel, the invite card, the offer tiles, and the points and wallet cards. The admin drags rows into any order and switches each on or off. New sections and rails join at the bottom. The API stores the layout and sends it with `GET /v1/catalog/home`; the app draws home in that order (needs a new APK). Old apps ignore the field. Built: migration 0036 `home_layout`, `GET`/`PUT /v1/admin/home-layout` (`LAYOUT_BLOCKS` when the list is not every block once), `layout` on home (only shown blocks with something in them), `/home-screen` in the dashboard | API, dashboard, app | 🔍 built and green (2026-11-29); phone check waits for an APK |
| H3 | Edit the fixed blocks | The carousel heading, each offer tile's title and picture, and the heading over the points and wallet cards become dashboard settings. Built: migration 0037 `home_texts` (one row), `GET`/`PUT /v1/admin/home-texts`, `texts` on home, the page نصوص وصور الرئيسية (`/home-screen/texts`). An empty field keeps the app's own (translated) words; a tile picture fills the tile under its title | API, dashboard, app | 🔍 built and green (2026-11-29); phone check waits for an APK |
| H4 | Tawsilty-style rails | A rail gets a title, a subtitle and products picked from any stores (each shows its store's logo), and each product can carry a sticker ("يظبط يومك", "وفر 5 ج.م"). Built: migration 0038 (`banners.title`, `banners.subtitle`, `rail_picks`), `title`/`subtitle`/`picks` on the banner endpoints, `items` on home's banners (picks of active products in visible stores, or else the banner's store's first products; `products` keeps only the banner's own store's for older apps), the rail editor on أشرطة المنتجات, and each card's "+" adding to its own store's cart | API, dashboard, app | 🔍 built and green (2026-11-29); phone check waits for an APK |
| H5 | New blocks from lamha | The all-stores list with sort and filter chips, and the floating invoice bar, each a block in the H2 list. Built: block kinds `stores` (كل المطاعم: the zone's restaurants with the store lists' chips and sort and rating sheets) and `cartbar` (شوف الفاتورة floating over home: one cart shows its count, store and total and opens it; several show "عندك N سلة" and open سلاتي). Both start switched off, so home looks the same until the admin turns them on | API, dashboard, app | 🔍 built and green (2026-11-29); phone check waits for an APK |
| H6 | Per-area blocks | Any block can be limited to chosen zones; a customer sees only their zone's blocks (Tawsilty shows a bare home in Giza). Built: migration 0039 (`home_layout.zone_ids`), `zoneIds` on the layout endpoints (404 for a missing zone), `GET /v1/catalog/home?addressId=…|zoneId=…`, the zone picker on each row of ترتيب الشاشة الرئيسية ("كل المناطق" or the zones' names). With no zone known (no address, nothing picked, or the addresses failed to load) only the every-zone blocks show | API, dashboard, app | 🔍 built and green (2026-11-29); phone check waits for an APK |

The lucky wheel stays out (Phase 21).

## Dashboard updates (D0–D19)

[Owner, 2026-11-30] The owner's list "تحديثات لوحة التحكم" (Arabic, in three parts) and its English "Combined Release Notes". Both list the same items. The notes call most of them done, but in this codebase almost none were built (audit 2026-11-30): الرئيسية, التقارير and partner التقارير are still "قريباً", and no page exports to Excel. Stored today, so the reports can use it at once: order times (`order_events`, `taken_at`), the commission split on each order, the wallet and points movements, push tokens, coupon uses, ratings and complaints.

**Dropped by the owner (2026-11-30):**
- The ticket system and its two queues, and couriers opening tickets. The live chat and الشكاوى والاقتراحات stay as they are.
- The Operations Manager role and its permissions, which only served the tickets. The Admin stays the only dashboard role.

**Owner's answers (2026-11-30):**
- **Cancelling:**
  - The Admin cancels from الطلبات, picking who is responsible (customer / supplier / courier / operations) and a reason.
  - The customer cancels in the app only while قيد المراجعة, from a fixed reason list (plus "غير ذلك" with text).
  - The store must pick a reason when it rejects.
  - The pharmacy's 30-minute timeout is recorded with its own reason.
  - Wallet money, points and the code come back, as on a rejection.
  - "Late" means cancelled at قيد التجهيز or later.
- **الرئيسية:** الحالية = in progress now; المستلمة = delivered in the period.
- **Commission (حق التطبيق):** the most specific one wins: product, then category, then supplier, then the global percent. It is worked out per line and fixed on the order when placed.
- **Courier money:**
  - On a store with payout option 2, the app's share the courier keeps in cash at delivery is recorded as owed by him.
  - التصفير shows what the app owes him against the app money he holds. One tap records who pays whom the difference and zeroes both. It replaces "تم الصرف".
- **Rewards and penalties:**
  - For couriers and suppliers only.
  - Money moves: a courier's changes his earnings; a supplier's changes its statement.
  - Each has a regulation (لائحة), a required reason and optional notes.
- **Customers:**
  - "Active one week after sign-up" means opened the app from day 8 onwards. The app starts recording the days it is opened; there is no history before that.
  - Inactive means ordered before but not since a picked date (default 30 days ago).
  - "Top-up" means money the Admin added to a wallet. Refunds and invite rewards are not top-ups.
  - A "new customer" coupon is for customers with no delivered order yet.
- **Loyal customers:** fixed segment rules, shown on the page (D15).
- **Late order:** delivered later than the top of the store's promised delivery minutes.
- **Products:** up to 6 photos (the first is the main one), plus a dashboard photos page. Calories are optional.
- **Excel:** real .xlsx through `exceljs` on the web app. The install is approved when D0 starts.
- **Expenses:** the Admin makes the categories.
- **Partner reports (demo #22):** web and app.
- **Order:** money first.
- **Mobile:** one APK at the end (D19), not one per phase. Each phase stays 🔍 until that phone check.

**Shared across D0–D19 [Derived]:** periods are Cairo days. Money is counted from delivered orders unless a report says otherwise. Every new page is in Arabic RTL in the current dashboard look. Every customer table has the selection checkbox as its first column on the right. Deleted and disabled accounts are never counted as reachable.

| # | Phase | What it does | Touches | Status |
|---|---|---|---|---|
| D0 | Report foundation | The التقارير sidebar group gets one page per report as each arrives [Owner, 2026-11-30: D0 is the kit only; the "قريباً" page stays until D4 adds the first report]. Shared parts: the period picker (اليوم، أمس، آخر 7 أيام، آخر 30 يوم، الشهر ده، الشهر اللي فات، or two dates; it ends today by default), KPI cards, a table sorted by clicking a header with quick search and the selection checkbox first on the right, an "تصدير Excel" button (`exceljs`: Arabic headers, an RTL sheet, numbers as numbers), and loading, empty and error states. API: a Cairo-range query helper and a report guard (admin, or the partner's own store). Done: shared `report.ts` (presets, `periodProblem`, a year at most, none past today), API `modules/reports` (`reportPeriod`, `inPeriod`, `ReportScopeGuard` / `ReportArea` / `ReportStore`, error `REPORT_PERIOD`), web `features/reports` (`PeriodPicker`, `KpiCards`, `ReportTable`, `ReportBody`, `ExportButton`, `excel.ts`) | Dashboard, API, shared | ✅ (2026-11-30) |
| D1 | Data the reports need | **Cancelling:** `cancel_party`, `cancel_reason`, `cancel_note`, `cancelled_at` and `cancel_stage` on orders. Shared reason lists for the customer, the store's reject and the dashboard. The Admin's إلغاء الطلب on الطلبات (party, reason, note, confirm first). The customer's "إلغاء الطلب" in the app while قيد المراجعة. The store's reject asks for a reason (app and `/partner`). The pharmacy timeout records "انتهت مهلة الموافقة". Each is told by a notice. **App opens:** `app_opens` (customer, Cairo day; one row a day), sent by the app on launch and on coming back to the front. **Can be notified (🔔):** has a push token and has not turned notifications off. Done: shared `cancel.ts` (parties, the three reason lists, `cancelProblem`, `isLateCancel`), migration 0041 (the cancel columns with a backfill of older stopped orders, `app_opens`, three notices), `POST /v1/me/orders/:id/cancel`, `POST /v1/admin/orders/:id/cancel` (logged as `order.cancel`), the reject reason on `POST /v1/partner/orders/:id/reject`, `POST /v1/me/app-open`, `canNotify` on العملاء with a 🔔 column. [Derived] A reject from an app built before D1 sends no reason and is kept uncategorized (D8 counts these); after D19's APK is live, raising `minBuild` makes the reason required everywhere | API, app, partner, dashboard | 🔍 (2026-11-30; phone check in D19) |
| D2 | الرئيسية | KPI cards for the picked period: الطلبات الحالية (in progress now, by status, each opening الطلبات on that tab) and المستلمة (delivered); new sign-ups; customers whose first order was delivered in the period. Also orders, sales and the app's commission in the period [Derived]. Done: `GET /v1/admin/reports/home`; المستلمة, sales (the delivered orders' totals) and commission count by the time of delivery, الطلبات by when placed; `/orders?status=` opens that tab | Dashboard, API | ✅ (2026-11-30) |
| D3 | Flexible commission | `app_percent` on products and categories, beside the supplier's and the global one. Set from منتجات الموردين (product, category) and the store page (supplier); empty means "inherit", shown as "يتبع التصنيف ٪…". Each order line keeps its percent and app share; the order's `app_share` is their sum and still drives the payout options. Orders placed before this keep their numbers. Done: shared `commission.ts` (`resolvePercent`: product, category, a sub-category's main category, supplier, global; `linesPayout`: the store's own discounts spread over the lines by size, one percent everywhere gives exactly the old numbers), migration 0042, admin-only `GET /v1/admin/stores/:id/commissions` and `PUT /v1/admin/{products,categories}/:id/app-percent` (logged), a حق التطبيق column and button on منتجات الموردين (not on /partner). Pharmacy requests and ابعت أي حاجة have no lines and keep the supplier's or the global percent | API, shared, dashboard | ✅ (2026-11-30) |
| D4 | Revenue and partner reports | **تقرير الإيرادات:** how many suppliers sold; per supplier: orders, sales, the app's commission, the supplier's net, and its rewards and penalties (D5 adds them). Totals: what the app makes, what the suppliers make. Excel. **Partner التقارير** (demo #22), on the web and in the app: order counts, top items, peak hours, and the statement (sales, commission, net already received from couriers, rewards and penalties) | Dashboard, API, partner app | 🔍 (2026-11-30; phone check in D19). Done: `GET /v1/admin/reports/revenue` and `GET /v1/reports/store` (ReportArea: a partner's own store, the admin's `?storeId=`), money from orders delivered in the period (sales = items, no delivery fee), counts and busy hours by when placed. التقارير › تقرير الإيرادات (the قريباً page is gone), /partner/reports, and التقارير from حسابي in the partner app. Rewards and penalties join with D5 |
| D5 | Rewards, penalties and regulations | **اللوائح:** regulations (name, reward or penalty, for courier or supplier, default amount, active or suspended), with cards for active penalties, active rewards, suspended, never used and most used. **المكافآت والمخالفات:** list, details, and an add / edit screen (who, regulation, amount, required reason, optional notes, optional order and complaint). Search by phone, supplier, notes, regulation, record number and complaint number, and a working period filter. KPIs: totals by user type, the users with most penalties, the most used regulations. Today's courier fines move into it (each becomes a penalty with its reason); the courier still sees them in فواتيري. A supplier's record changes its statement (D4) | API, dashboard, app (driver) | 🔍 (2026-11-30; phone check in D19). Done: shared `regulation.ts` (`regulationProblem`, `recordProblem`, `recordSum`; a regulation's amount 0 means none), migrations 0043 (`regulations`, `reward_records`; each Phase 24 fine became a penalty under "خصم من الحساب" with its reason, order, admin and time) and 0044 (drops `driver_fines`), `GET/POST/PUT /v1/admin/regulations` (a used one keeps its kind and audience: 409 `REGULATION_USED`) and `GET/POST/PUT/DELETE /v1/admin/records` (422 `RECORD_WHO`, `REGULATION_SUSPENDED`; "#12" searches a complaint or an order code), each in سجل التغييرات. The courier is told (`driver_fine`, `driver_reward`), a store's partners too (`store_reward`, `store_penalty`). فواتيري adds rewards and takes off penalties (`list` keeps the penalties only, for app builds before D5); the old `/admin/drivers/:id/fines` endpoints are gone and المندوبين › الحساب lists his records with a link to them. تقرير الإيرادات and the store's statement gain rewards, penalties and the net after them (by when added), a supplier with only records gets a row. الشكاوى والاقتراحات shows each complaint's number. [Derived] Records count in the period they were added; the sidebar group sits after المندوبين |
| D6 | Courier settlement (التصفير) | At delivery on a payout-option-2 store, the app's share he keeps is recorded as owed by him. التصفير, per courier: what the app owes him (delivery earnings + speed points cash + rewards − penalties) against the app money he holds, the difference and who pays it. "تصفير" records it, zeroes both and lists past settlements. It replaces "تم الصرف" for speed points. The courier sees the same in فواتيري | API, dashboard, app (driver) | 🔍 (2026-11-30; phone check in D19). [Owner, 2026-11-30] On option 2 the app owes him nothing for the delivery (he has his money) and he owes the app its percentage; the first تصفير counts all his past orders. [Derived] Every option the same way, from the cash: per delivered order, what he kept (collected, less what he paid the store and the tip) against his earning; more is app money he holds, less (the wallet or points paid part) the app owes him. Done: shared `settlement.ts` (`cashGap`, `settlementBalance`, `settledNotice`), migration 0045 (`driver_settlements`; `orders.driver_settlement_id`, `reward_records.settlement_id`, `driver_payouts.settlement_id`, the `driver_settled` notice), `GET /v1/admin/drivers/settlements` and `POST /v1/admin/drivers/:id/settlements` (the balance the admin saw; 409 `SETTLEMENT_CHANGED`, `NOTHING_TO_SETTLE`; his row and the settled rows locked; logged as `driver.settle`); `/admin/drivers/:id/payouts` (تم الصرف) is gone, the points are paid with the تصفير. A settled record can't change (409 `RECORD_SETTLED`). Dashboard: المندوبين › التصفير and the التصفير part of الحساب with past settlements. App: فواتيري shows the balance, the records and past settlements; the حسابي tile shows the balance (red with a minus when he owes) |
| D7 | Expenses | المصاريف: categories (the Admin's list), and an expense with category, amount, date, optional zone, notes and optional receipt photo (add, edit, delete, each in سجل التغييرات). Reports: by category, by month, and the app's net (commission − expenses) for the period. Excel | API, dashboard | ✅ (2026-11-30). Done: shared `expense.ts` (`expenseProblem`: an amount over 0, a real day not after today; `expensesByMonth`, `monthLabel`), migration 0046 (`expense_categories` with unique names, `expenses` on a Cairo `day`), `GET/POST/PUT/DELETE /v1/admin/expense-categories` (409 `EXPENSE_CATEGORY_TAKEN`, `EXPENSE_CATEGORY_USED`) and `/v1/admin/expenses` (`?from=&to=&categoryId=`), each in سجل التغييرات, and `GET /v1/admin/reports/expenses` (by category with its share, by month, and the commission from orders delivered in the period less the expenses). Sidebar: المصاريف (المصاريف, أقسام المصاريف) and التقارير › تقرير المصاريف, with Excel on the list and on each table. [Derived] Expenses count by the day they were spent; a category with expenses is not deleted |
| D8 | Cancelled orders report | KPIs: count and rate, value, commission not earned, average time to cancellation, late cancellations, uncategorized ones. By responsible party, reason, stage and hour of day. Daily cancellations with a running total. The suppliers, customers and couriers with most cancellations. A row per order, automatic notes and suggestions [Derived: fixed rules, e.g. one supplier over a share of the rejects], Excel | Dashboard, API | ✅ (2026-11-30). Done: shared `cancel-report.ts` (`cancelsReport` counts everything from the stopped orders; `CANCEL_NOTE_RULES`, `hourLabel`), `GET /v1/admin/reports/cancellations` (admin only; the orders cancelled or rejected in the period by `cancelled_at`), التقارير › تقرير الطلبات الملغية with Excel on each table. [Derived] The rate is of the orders that ended in the period (stopped or delivered); late means stopped at قيد التجهيز or after; uncategorized means no reason kept; the top lists hold five; the rules: a rate of 15% or more, a supplier with 40% or more of the supplier-caused ones (3 or more), any without a reason, 30% or more late (3 or more), 3 or more for no courier (with their busiest hour), 3 or more pharmacy timeouts, a customer who cancelled 3 or more himself, a courier with 3 or more |
| D9 | Peak hours report | KPIs: the peak hour, the busiest day, average orders, how concentrated the peak is, and late and cancelled orders at peak against the rest of the day. A day × hour heat map, average orders per hour, delivery time and average order value at peak, the suppliers under pressure at peak (slower acceptance and preparing), a row per hour, automatic notes, Excel | Dashboard, API | ✅ (2026-11-30). Done: shared `peak-report.ts` (`peakReport`, `isLateDelivery`, `weekdaysIn`, `PEAK_NOTE_RULES`), `GET /v1/admin/reports/peak-hours` (admin only), التقارير › تقرير ساعات الذروة (cards, notes, a weekday × hour heat map, ساعة بساعة, the suppliers slower at peak; Excel on each table, the heat map too). The cancelled report's tables and notes moved into a shared `ReportSection` (`Section`, `Grid`, `ReportNotes`). [Derived] Orders count by when placed, in Cairo hours; the peak hour is the busiest; "at peak" means the 3 busiest hours and the concentration is their share; the busiest day is the weekday with the highest average; late is delivered after the store's minutes (now) from placing, or after the time a later delivery was set for, deliveries only; acceptance is placed → قيد التجهيز, preparing قيد التجهيز → تم التجهيز; a supplier is compared with 2 or more orders at peak and the rest; the rules: the busiest day, 40% or more at peak, late 10 points over the rest, cancelled 5 points over, delivery 25% slower, a supplier 10 minutes slower |
| D10 | Acceptance and preparing times | Per restaurant: the average time to accept (placed → قيد التجهيز) and to prepare (قيد التجهيز → تم التجهيز, the "تم التجهيز" button the store already has; this phase checks every flow passes through it). Per courier: the average time from an order being offered to him taking it. Fastest and slowest, the period picker, Excel | Dashboard, API | ✅ (2026-11-30). Done: checked that every flow passes through تم التجهيز (a store moves an accepted order only to تم التجهيز in every mode, and a courier goes out only from it; shared tests on `nextStatus` and `driverStep`). Shared `speed-report.ts` (`speedReport`, `SPEED_MIN_ORDERS`), `GET /v1/admin/reports/speed` (admin only), التقارير › تقرير سرعة القبول والتجهيز (cards, the fastest and slowest, a table per store and per courier with Excel). [Derived] Orders count by when placed; accepting runs to the store's answer (قيد التجهيز, or a pharmacy's price); the offer is the order reaching قيد التجهيز (تم التجهيز for ابعت أي حاجة); an order the admin gave a courier (🛵, `order.assign` in سجل التغييرات) is left out of his times; the fastest and slowest need 3 orders or more |
| D11 | Customer reports | العملاء غير النشطين (enabled accounts with an order before, none since the date). العملاء الذين لم يطلبوا (signed up in the period, no order). الأكثر طلباً (any period, sort by column). العملاء ومشترياتهم (pick a customer or search by phone; preset periods; their orders and what they bought). العملاء النشطين بعد أسبوع (signed up in the period, opened the app from day 8; and whether they ordered). Each customer row shows the 🔔 (can be notified). Excel on each | Dashboard, API | ✅ (2026-11-30). Done: shared `customer-report.ts` (`CUSTOMER_REPORT_TABS`, `activeFrom`, `defaultInactiveSince`, the report types), `GET /v1/admin/reports/customers/{inactive?since=,never-ordered,top,active-after-week,:id/purchases}` (admin only; 400 `REPORT_PERIOD` on a bad `since`, 404 for no live customer), التقارير › تقارير العملاء: one page, a tab per report; every customer table has the selection box first and the 🔔, and each table exports to Excel. [Derived] "Ordered" means placed an order however it ended; money is from delivered orders; deleted accounts are never listed, disabled ones are listed as موقوف with the 🔔 off (العملاء غير النشطين lists enabled accounts only); الأكثر طلباً counts orders placed in the period; العملاء ومشترياتهم finds the customer by name or phone and shows their orders placed in the period and what the delivered ones held; lists stop at 2,000 rows |
| D12 | Coupons | The coupons page rebuilt: summary cards, search and filters, each coupon's status (active, ended, used up, switched off) and a warning on incomplete ones, use against the maximum, linked customers, one-tap copy. Coupon audience: everyone, new customers (no delivered order yet) or specific customers. Specific customers are added by pasting phone numbers from Excel or WhatsApp (up to 2,000; unknown numbers listed). The add / edit page with a side summary. طلبات الكوبون: use and discount totals, search, Excel. The app enforces the audience at checkout | API, dashboard, app | 🔍 (2026-11-30; phone check in D19). Done: shared `coupon.ts` (`couponStatus`, `couponWarnings`, `parsePhones`, `couponSummary`, `COUPON_PHONES_MAX`) and in `offers.ts` `COUPON_AUDIENCES` with `couponProblem` checking the audience after the store (422 `COUPON_AUDIENCE`); migration 0047 (`coupons.audience`, `coupon_customers`); `GET|POST /v1/admin/coupons/:id/customers` (the pasted text; unknown and invalid numbers listed; 422 `COUPON_PHONES_MAX`), `DELETE /v1/admin/coupons/:id/customers/:userId` (logged as `coupon.link` / `coupon.unlink`), `GET /v1/admin/coupons/:id/orders`; the admin's coupons carry their linked customers, total discount, status and warnings. Dashboard: الكوبونات والقسائم rebuilt (cards, search, status and audience filters, copy, uses against the maximum, warnings), `/marketing/coupons/new` and `/[id]` (the form with a start date, the audience, the pasted numbers and a side summary; the linked customers with the 🔔 and remove), `/[id]/orders` (طلبات الكوبون with Excel). App: the COUPON_AUDIENCE message at checkout. [Derived] Statuses: متوقف, لسه ما بدأش, منتهي, مستنفد, نشط (in that order); warnings: no end date, a percentage with no cap, a list with nobody on it; a new customers' code shows in قسائمي to a customer with no delivered order and to a guest, a listed one only to its customers, and a store's badge shows codes for everyone only; uses and the discount count orders that still stand |
| D13 | Unified send window | One window opened from the customer reports (D11, D14, D15) with the selected rows, or the whole report: the title and text (with an optional {الاسم}), an optional coupon (picking one links the customers to it and puts its code in the notice). Before sending, how many will get it, who is left out and why (no push, disabled, deleted, already sent today). A large audience needs one more confirmation, and the same send twice is refused. Coupon reminders use it: the coupon's linked customers who have not used it, the text can be edited, one reminder per coupon per day, and the last reminder's time and count show beside the coupon | API, dashboard | ✅ (2026-11-30). Done: shared `outreach.ts` (`outreachSkip`, `outreachText` filling `{الاسم}` with the first name and adding the code line, `outreachProblem`, `OUTREACH_LARGE` 500, `OUTREACH_MAX` 5,000, `REMINDER_TEXT`), migration 0048 (`outreach_sends` with a unique per-day `dedupe_key`, `outreach_recipients`), `POST /v1/admin/outreach/preview` and `POST /v1/admin/outreach` (`userIds`, or `reminderOf` a coupon; 409 `OUTREACH_DUPLICATE`, `REMINDER_TODAY`; 422 `OUTREACH_CONFIRM`, `OUTREACH_EMPTY`, `OUTREACH_COUPON`), logged as `outreach.send` / `coupon.remind`; the admin's coupons carry `lastReminder`. Dashboard: the send window (title, text with إضافة {الاسم}, an optional coupon; التالي shows how many get it, the counts and the list of who is left out and why, and the notice as the first customer sees it; over 500 asks تأكيد الإرسال), "إرسال إشعار" on each customer table of تقارير العملاء (the picked rows, or the whole table), and تذكير on الكوبونات والقسائم with آخر تذكير under the audience. [Derived] Each customer gets a push and a الإشعارات entry (kind campaign); left out: deleted (and ids that are not customers), disabled, no push (no phone registered or notifications off), already sent one from the window today (Cairo); the same text and coupon to the same customers in a day is refused, a coupon gets one reminder a day whatever its text; a coupon must be active; picking one links the reached customers when it is for specific customers, and its code goes on its own line; a reminder goes to the linked customers with no use on an order that still stands, for active codes for specific customers |
| D14 | Customer activity | For the period: who opened the app, who ordered and who did not, and how many orders each placed. A customer who ordered in the period stays in it even after opening the app again later. A customer's details with a suggested action [Derived: fixed rules, e.g. opened without ordering → a coupon] and links to their completed and cancelled orders. The send window, Excel | Dashboard, API | ✅ (2026-11-30). Done: shared `activity-report.ts` (`activityAction` with `ACTIVITY_RULES`, `activityKpis`, `activityShown`, `ACTIVITY_FILTERS`), `GET /v1/admin/reports/customers/activity` (admin only), and `GET /v1/admin/orders?customerId=` for one customer's orders. Dashboard: تقارير العملاء › نشاط العملاء (cards, a filter الكل / طلبوا / فتحوا ومطلبوش, a table with the suggested action, the selection box, إرسال إشعار and Excel; a customer's name opens their details with the action, links to الطلبات المكتملة and الملغية and إرسال إشعار); الطلبات takes `?customer=` and says طلبات عميل واحد with a link back to كل العملاء. [Derived] In the period means opened the app on one of its days (Cairo) or placed an order in it; ordered is placing one however it ended, so a customer who ordered stays with those who ordered; the rules, first match: opened without ordering → a coupon; nothing delivered → call them; 2 or more cancelled or rejected → check why; 3 or more delivered → thanks or a loyalty offer; otherwise an offer to order again; the conversion is of those who opened; deleted accounts are left out; lists stop at 2,000 rows |
| D15 | Loyal customers per supplier | Pick a supplier and a period. Segments, from fixed rules shown on the page: جديد (first order with the supplier in the last 30 days), متكرر (3+ delivered orders), VIP (top 10% by spend with 5+ orders), متعثر (a cancelled or complained-about order, or a rating of 2 or less), متسرب (ordered before, nothing in 60 days). Each customer's rating and complaints. The send window, Excel | Dashboard, API | ✅ (2026-11-30). Done: shared `loyalty-report.ts` (`loyaltySegments`, `LOYALTY_RULES`, the thresholds), `GET /v1/admin/reports/loyal-customers?storeId=&from=&to=` (admin only; 400 without a supplier or for a bad period, 404 for no store), التقارير › العملاء الأوفياء لكل مورد (the supplier and period, the rules on the page, a card per segment, a segment filter, a table with each customer's segments, rating, ratings and complaints, the selection box, إرسال إشعار and Excel); the customer columns moved to `components/customer-columns.tsx`. [Derived] The list is the customers who placed an order with the supplier in the period, and the lapsed ones; orders, spend, cancellations, ratings and complaints count orders placed in the period (spend from delivered ones); the last 30 and 60 days end on the period's last day; VIP is the top 10% of the customers who spent (at least one, ties at the line in); متعثر counts cancelled or rejected orders, complaints (not suggestions) about them, and 2 stars or fewer; a customer may be in several segments; most spent first; deleted accounts are left out; lists stop at 2,000 rows |
| D16 | Courier statistics | The period picker. Eight KPIs: delivered orders, couriers, delivery value and the app's commission, average delivery fee per order, average time, orders per courier per day, how concentrated the work is, the slowest couriers. Top couriers (most orders, fastest, slowest). Zones compared, couriers grouped by daily orders. A table with sort and quick search; times coloured by speed (theme tokens). The average delivery time is from taking the order to تم التوصيل | Dashboard, API | ✅ (2026-11-30). Done: shared `courier-report.ts` (`courierReport`, `speedBand`, `DAILY_BUCKETS`, the thresholds), `GET /v1/admin/reports/couriers` (admin only), التقارير › إحصائيات المندوبين (the eight cards, الأكثر طلبات / الأسرع / الأبطأ, المناطق, the couriers by orders per day, and كل المندوبين with sort, quick search, Excel, his time in the theme's green or red and a السرعة column so colour is never alone). [Derived] An order counts in the period of its تم التوصيل (Cairo), only orders a courier delivered; delivery value is the fees, the app's commission is the fees less the couriers' earnings (shown under it, one card); orders per courier per day is over the days each delivered; the concentration is the share of orders by the busiest 20% of couriers (at least one); the fastest and slowest need 3 orders or more, top lists hold five; سريع is 10% or more under the overall average time, بطيء 10% or more over; the zone is the store's (ابعت أي حاجة: its pickup zone); the daily groups are under 3, 3–5, 6–9 and 10 or more |
| D17 | Points and wallets | **Points:** who can redeem now (balance at or over the minimum), each balance in cash, Excel for the whole list and for one customer's history. The points settings page rebuilt, with value checks and a preview of the rule ("طلب بـ 200 ج.م يكسب …") before saving. **Wallets:** a wallets page (balances, search, sort), the top customers by top-ups (Admin additions), and the audit log of every movement (customer, kind, reason, amount, order, who did it, when) with filters and Excel | Dashboard, API | ✅ (2026-11-30). Done: shared `money-report.ts` (`pointsDraftProblems`, `pointsPreview`, `canRedeem`, the reason and kind labels, the report types); `GET /v1/admin/points/redeemable`, `GET /v1/admin/customers/:id/points` (404 for no live customer), `GET /v1/admin/wallets`, `GET /v1/admin/wallets/movements?kind=&reason=` (admin only); `PATCH /v1/admin/settings/points` now refuses a point worth what earns it or more (400). Dashboard: العملاء › نقاط العملاء (cards, the rule, the list with each balance in cash, إرسال إشعار, Excel for the list and سجل نقاط per customer), المحافظ (the total, the balances with search and sort, أكثر العملاء شحناً in the period, Excel) and حركة المحافظ (the period, النوع and السبب filters, بواسطة the admin or التطبيق, Excel); الإعدادات › النقاط rebuilt (each value checked as typed with its message under it, the rule in words, a warning over 10% back, and حفظ asks once more with the new rule). [Derived] Can redeem means a balance at or over the minimum and above 0; a top-up is an admin addition, counted in the period it was made; movements count by when made; a point must be worth less than what earns it; the warning is over 10% of the order back in points; deleted accounts are left out; lists stop at 2,000 rows |
| D18 | Products | Optional calories on a product (dashboard, `/partner`, partner app), shown on the product sheet. Up to 6 photos per product (add, order, delete; the first is the main one), swiped on the product sheet. صور المنتجات: a grid of every product's photos, filtered by store and "بدون صورة", with replace | API, dashboard, partner, app | 🔍 (2026-11-30; phone check in D19). Done: shared `PRODUCT_IMAGES_MAX` (6), `CALORIES_MAX` (10,000), `imagesAfter`, `parseCalories`; migration 0049 (`products.images` JSON, `products.calories`; every product with a photo keeps it as its first); products carry `images` and `calories`, `image` stays the first photo for app builds before D18 (sending only `image` changes the main one and keeps the rest); `GET /v1/admin/product-images?storeId=&missing=true` and `POST /v1/partner/uploads` (/partner's photos had no route of their own). Dashboard and /partner: the product dialog's صور المنتج (up to 6, قدّم / أخّر / حذف, إضافة صورة; the first is الرئيسية) and السعرات الحرارية (اختياري); المنتجات والكتالوج › صور المنتجات (a grid of every product's photos, المورد and بدون صورة بس filters, استبدال on each photo and إضافة صورة up to six). Partner app: the price sheet also takes the calories (احفظ). App: the product sheet swipes its photos with dots and shows "450 سعر حراري". [Derived] Calories are a whole number from 0 to 10,000, empty for none; the partner app edits calories with the price (adding products stays on /partner), and photos are managed on the dashboard and /partner |
| D19 | Final APK and phone check | One Android build with every app change in D1–D18 (cancel and reasons, app opens, partner reports, rewards and settlement in the driver app, the coupon audience, calories and photos) for the WhatsApp group. The phone check moves every D phase from 🔍 to ✅. `latestBuild` stays as the owner decides | App | ⬜ |

## Store review (S1–S7)

[Owner, 2026-12-02] Both stores review the first builds from 2026-12-03 and they must pass on the first try. The findings, the console answers and the sources are in `docs/store-readiness.md` (R1–R13 there). Each phase follows the rules above (tests where they matter, green, one commit); a store-console phase has no code.

**Owner's answers (2026-12-02):** Apple: an individual account. Play: a personal account made before 2023-11-13 (no closed-test rule). The public pages live on `wassal.team`. The business name is وصّل / Wassal; the support email is `applamha3@gmail.com`, beside the admin's contact numbers (الإعدادات › أرقام التواصل).

| # | Phase | What it does | Touches | Status |
|---|---|---|---|---|
| S1 | Permissions and the privacy manifest (R4, R5, R6, R8) | Real photo, camera and location texts in Arabic and English; no "Always" location, microphone, motion or Face ID; `android.blockedPermissions` for `RECORD_AUDIO` and the old storage pair; `ios.privacyManifests` from the libraries' own manifests; introspect checked after. The driver's location gate (R6): kept, and now used [Owner, 2026-12-02]: the app sends its spot with `GET /v1/driver/offers` (`x-driver-location`), each offer shows "على بعد … كم منك" and the nearest come first; never stored (contract §10). Done: `app.config.ts` `PERMISSION_TEXTS` (ar base, `locales.en`), the expo-location, expo-image-picker and expo-secure-store options, `android.blockedPermissions` (`RECORD_AUDIO`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`, `ACCESS_BACKGROUND_LOCATION`; `READ_EXTERNAL_STORAGE` kept for gallery picks on Android 12 and older), `ios.privacyManifests` (the libraries' union); introspect shows only location while in use, photos and camera | App config, driver home, API | 🔍 built and green (2026-12-02); phone check with the store builds |
| S2 | Public pages on `wassal.team` (R1, R2) | سياسة الخصوصية، الشروط والأحكام، الدعم، حذف الحساب, in Arabic and English, served by the dashboard app for the `wassal.team` host; the support page shows the admin's contact numbers live and the support email; the delete page explains the in-app path and takes a request by email. nginx and the certificate gain `wassal.team`; the owner points its A record at the server in hPanel. Done: the owner's A record (2026-12-02); web `features/site` and the `(site)` routes `/privacy`, `/terms`, `/support` (the numbers read on the server per visit), `/delete-account`, each Arabic then English; `GET /v1/support/phones` open to anyone (its own controller); account deletion also removes the push tokens and the inbox, as the policy says; `deploy/certificate.sh` (setup and every deploy: adds `wassal.team` and `www` to the one certificate before the site uses them); nginx serves only the four pages on `wassal.team` (`/` → `/support`, `www` → the bare name); the deploy's live check reads `/privacy`, `/support` and the `www` redirect. [Derived] A request by email is answered and done within 7 days | Web, API, deploy, DNS | 🔍 built and green (2026-12-02); live after the next deploy |
| S3 | In-app links (R1) | حسابي gets الدعم، سياسة الخصوصية and الشروط والأحكام for every role; the sign-up terms line links both pages. Done: shared `site.ts` (`SITE_URL`, `SITE_PATHS`, `siteUrl`; the dashboard's page list uses the same paths), app `core/site.ts` (`openSitePage`, the in-app browser); حسابي › التطبيق for every role: سياسة الخصوصية and الشروط والأحكام, plus الدعم والتواصل (the support page) for drivers, partners and admins, since customers have المساعدة; the phone step's line "بالمتابعة إنت موافق على الشروط والأحكام وسياسة الخصوصية" with both as links | App, shared | 🔍 built and green (2026-12-02); phone check with the store builds |
| S4 | Reporting reviews (R7) | "إبلاغ" on each review on the store page (a reason); the dashboard lists reported reviews and can hide one (hidden from everyone, logged). Done: shared `REVIEW_REPORT_REASONS` (مسيء، بيانات شخصية، إعلان، مش حقيقي، سبب تاني) and the labels; migration 0051 (`review_reports`, one per customer and review; `ratings.hidden_at`; `rating` in the log's targets); `POST /v1/catalog/reviews/:id/report` (signed-in customers; a second report changes the reason; 404 for a hidden review or a switched-off store); `GET /v1/admin/ratings?reported=true` with each rating's reports and `hidden`; `PATCH /v1/admin/ratings/:id` (`rating.hide` / `rating.show` in سجل التغييرات). App: "إبلاغ" under each review for signed-in customers, the reasons right under it, "ابعت البلاغ". Dashboard: الشكاوى والاقتراحات › التقييمات shows البلاغات, في صفحة المحل (ظاهر / مخفي), إخفاء / إظهار and "المُبلَّغ عنها بس". [Derived] A hidden review leaves the store page and the partner's آراء العملاء; its stars still count in the bars and the average (they are not anyone's words). Blocking an abusive customer is the existing block on العملاء | API, app, dashboard, shared | 🔍 built and green (2026-12-02); phone check with the store builds |
| S5 | Pharmacy on an individual Apple account (R3) | [Owner, 2026-12-02] Submit as it is: the individual account keeps the pharmacy, and the review notes say licensed pharmacies sell and price the medicine while Wassal only delivers. If Apple rejects under 5.1.1(ix), move to an Organization account (D-U-N-S) then. [Owner, 2026-12-02, after a second review] The same on Google Play, whose Play Console requirements also want health apps from organization accounts (its Health declaration lists pharmacy services): kept as an accepted risk, with S8 f | Review notes (S6) | ✅ decided, no code |
| S6 | Review prep (R10, R11, R12) | Review accounts for customer, driver and partner with data in them; one store of each kind open around the clock in a zone during review; no Tawsilty name or pictures anywhere; the review notes; the console answers (store-readiness §4) | Data, consoles | ⏸ out for now [Owner, 2026-12-02: the builds are not being submitted yet; the owner says when] |
| S8 | A second review's findings (owner, 2026-12-02: all in one phase; store-readiness R14–R20) | **a. Private photos:** prescriptions, complaint and support-chat photos (`/uploads/requests/`) only through the API to the customer, that order's pharmacy and admins; no public caching; orphaned uploads deleted. **b. Full deletion:** a deleted account's review text is blanked (its stars stay); a retention table on the privacy and delete pages, kept by the server [Owner, 2026-12-02: order records 5 years; prescription and order-problem photos 90 days after the order ends; support chats, complaints and suggestions 2 years; crash reports 90 days; search words 30 days]; admins can delete a driver or partner account, not only disable it. **c. Marketing opt-in:** a separate "offers" switch, off until the customer turns it on; الإشعارات التفاعلية and coupon reminders go only to those who did. **d. Driver location:** the spot is sent only while on shift. **e. Privacy policy:** Apple Maps on iPhone; search words (30 days, not linked to an account), wallet and rewards activity, reviews and reports, crash reports linked to an account. **f. Pharmacy:** a "روشتة" request needs its photo (text alone stays for "صورة المنتج"); the pharmacy confirms it checked the prescription before pricing. **g. Moderation:** a customer can block a reviewer (that customer's reviews disappear for them); a word filter before a review or a store reply is published. **Done:** a: shared `private-files.ts`; the API signs `/uploads/requests/` paths into links `/v1/files/requests/<name>?exp=&sig=` (HMAC from the access-token secret, valid to the end of the next hour) in orders, chat messages and admin tickets, serves them at `GET /v1/files/requests/:name` (`Cache-Control: private`, 404 for a bad or expired link), and takes a signed link back as the stored path (a forged one is refused); nginx and development answer 404 for `/uploads/requests/`. b: deletion blanks the account's review text; shared `retention.ts` and the hourly sweep: prescription photos 90 days after an ended order, complaint photos 90 days, support chats, complaints and suggestions 2 years, orders anonymized after 5 years, unattached uploads after a day; `DELETE /v1/admin/drivers/:id` and `/v1/admin/partners/:id` (logged `driver.delete` / `partner.delete`; حذف الحساب on المندوبين and a store's partner accounts); the privacy and delete pages list the periods. c: `users.offers_opt_in` (off), `offersEnabled` on `/v1/me`, "العروض والخصومات" in إعدادات الإشعارات (customers), campaigns and the send window (new skip `no_offers`) only to those who opted in. d: the offers request sends the spot only while the shift runs and he is not blocked, and waits for the shift. e: the policy names Apple Maps on iPhone and lists search words, wallet and rewards, reviews and reports, crash reports. f: a "روشتة" needs its photo; `prescriptionChecked` on the pharmacy's قبول (422 `PRESCRIPTION_CHECK`), the "راجعت الروشتة" checkbox in the partner app and `/partner`. g: shared `moderation.ts` (whole-word insults, Arabic spellings evened out; 422 `TEXT_NOT_ALLOWED` on a review or a reply); `POST /v1/catalog/reviews/:id/block` and `review_blocks`; "حظر" in the report form. Migration 0052 | API, app, dashboard, deploy, web, shared | 🔍 built and green (2026-12-02); phone check with the store builds |
| S7 | Builds and upload (R9, R13) | The AAB and the signed iOS build from main with `https://api.wassal.team/v1`; `aps-environment` production; Xcode 26; the version policy at or below the build; Play App bundle explorer and any ITMS e-mail handled before sending for review | CI, consoles | ⬜ |

## Live tracking (T1–T5)

[Owner, 2026-12-14] The client wants live tracking after all (it was out of scope since 2026-11-25). Contract §8.8 "Live tracking", §10, §11, §12, §13, §15.2. Each phase: TDD where it matters, green, one commit, commit only (no push or deploy unless the owner says so).

**Owner's answers (2026-12-14):** background tracking (screen locked) yes; the customer sees him only while جارية التوصيل; the admins' map yes, as its own phase; the last known spot saved (memory first, written after a quiet time); free estimate only (straight line, 20 km/h); no photo, vehicle, plate or driver chat; no whole-shift tracking, with a note on the admins' map. `expo-task-manager` may be installed at T3.

**Old builds:** build 159 is live on Google Play. Every change only adds (a new endpoint, a new socket event, new columns); `minBuild` stays as it is.

| # | Phase | What it does | Touches | Status |
|---|---|---|---|---|
| T1 | Docs and store paperwork | The contract (§8.8, §10, §11, §12, §13, §15.2, change log), this section, and `docs/store-readiness.md` §7: what the stores must be told now that location runs in the background | docs | ✅ 2026-12-14 |
| T2 | API: the spot in, live out | `POST /v1/driver/position` (`lat`, `lng`; driver only; answered and dropped when he has no order on the way; at most one every 5 s kept); the latest spot per driver in memory, never in the logs; a socket event to the customer of each order he has on the way (`orderId`, `lat`, `lng`, `at`), and an end event when it is delivered or cancelled; the customer's order answer carries the last spot while جارية التوصيل; the last known spot on `drivers` (migration: `last_lat`, `last_lng`, `last_seen_at`) written after 2 minutes quiet, at a delivery's end, at the shift's end, on shutdown, and at most every 5 minutes while moving. Unit tests for the rules; e2e for the flow and the forbidden cases (another customer, not a driver, no order on the way, a bad spot) | api, shared | ✅ 2026-12-14 (migration 0055) |
| T3 | Driver app: sending in the background | `expo-task-manager` and expo-location's background updates with Android's foreground-service notification and iOS's location background mode and blue pill; starts at "خارج للتوصيل" (or on opening the app with an order on the way), stops when none is left, at sign-out, at the shift's end; the permission texts name the delivery; `app.config.ts` gains the foreground-service location permission and the iOS background mode, still no "Always" | mobile | ✅ 2026-12-14 |
| T4 | Customer app: the map | The order view while جارية التوصيل as in contract §8.8: the map with three markers and the dashed line, the sheet with "● مباشر", distance, "حوالي … دقيقة", the five steps, then the existing details; the stale state after 60 s; the home card's "في الطريق · حوالي … دقيقة". Tests for the estimate, the stale rule and what shows when (shared); the screen itself is UI work, checked in the browser (owner's testing rule) | mobile, shared | ✅ 2026-12-14 |
| T5 | Dashboard: the drivers' live map | المندوبين › الخريطة: live drivers on a delivery, the others grey at their last known spot with "آخر ظهور", "لا يوجد موقع" for the rest, and the fixed note (contract §11). An admin-only endpoint (`GET /v1/admin/drivers/map`) and the admins' room (`drivers.spot`) | web, api | ✅ 2026-12-14 (the map draws on the live site only: the Maps key is restricted to it) |

After T5: a new build by the owner's build rule (an APK to test first, the AAB after the owner confirms, the IPA once it can be signed), then the store forms from `docs/store-readiness.md` §7.

## Rework from the capture 2026-11-26

The phone showed that some guesses were wrong. The contract now follows Tawsilty; the code still has to change. Each item reopens its phase's phone check.

**Done (2026-11-26):**
- Several carts, one per store (contract §8.6). Migration 0020 makes a cart unique per customer and store. `GET /me/carts` lists them, `DELETE /me/carts` empties them all, and `GET /me/carts/:storeId` and `POST /me/carts/:storeId/validate` work on one store's cart. The quote takes `cartId`. The replace dialog, `CART_STORE_CONFLICT` and `replaceCartId` are gone. The السلة tab is "سلاتي", and a store's cart opens at `/cart/<storeId>`. "اطلب تاني" fills that store's cart beside the others.
- Items from a closed store go in the cart; "تابع للدفع" says "عذراً الخدمة مغلقة الآن".
- The first item of a store's cart shows the dark toast "تمت الاضافة الى السلة".
- "قد تعجبك أيضًا" lists the store's first ten products, those already in the cart too, each with its "+".
- Tapping a count badge does nothing; it still takes the tap, so the product behind it does not open.
- A store closed by its hours shows "يفتح الساعة 11:00 ص" on its cover (`opensAt` on every store the apps read, null while open or closed by the switch); "مغلق" sits on its logo.
- Closed stores' pictures are greyscale on Android. [Derived] React Native has no greyscale filter on iOS, so iOS keeps the dark shade.
- An unknown code reads "الكود الذى أدخلته غير صحيح"; code errors show in the dark toast.
- The empty المنفقة tab reads "استبدل نقاطك بخصومات على طلباتك".
- "مشاركة التطبيق" under التطبيق opens the phone's share sheet. [Open] Tawsilty's shared text is not captured; ours reads "جرّب تطبيق توصيلة لطلب الأكل والبقالة والأدوية." until the app's store links exist (§15.1 #8).

Kept on purpose (owner or client decisions): no رسوم الخدمة (§8.7, also on pharmacy requests), the language row (§7, client).
