# Wassal (وصّل) project contract

Wassal delivers store orders and parcels in Egypt. One mobile app serves four roles. The web dashboard serves admins and store partners. **Tawsela** is the repository and package name.

Use this document to decide what a feature must do. It describes the current workspace. Store releases and production deployments can lag behind it.

**Product** · [Module map](#11-module-map) · [Access](#2-users-and-roles) · [Customer flows](#8-customer) · [Checkout](#87-checkout-and-payment) · [Order states](#88-orders) · [Partners](#9-partner) · [Drivers](#10-driver) · [Dashboard](#11-admin-dashboard)

**Reference** · [Engineering](#3-repository) · [Builds](#51-identity-and-builds) · [Design](#6-brand-and-design) · [Privacy](#12-data-and-privacy) · [API](#13-api-and-reliability) · [Reports](#14-reports-and-app-versions) · [Scope](#15-scope) · [Decisions](#151-decision-index) · [Original contract](#16-reference-material)

## 1. Product

Customers can order from restaurants, markets and pharmacies, collect from participating stores, or send an item between two places. A pharmacy can also quote a request before preparing it. Dessert shops can appear as pinned stores. The `courier` store type supports Send Anything.

**Keeping this contract current**

- Update the relevant rule before or alongside a feature, API, data or tooling change. Replace superseded wording in place. Record what changed and why in Git.
- If code conflicts with an agreed rule, fix the code or explicitly revise the rule with the owner. Use Tawsilty as a flow reference and Lamha for mobile design. Agreed Wassal rules take precedence.
- Keep release history in Git and implementation plans in [phases.md](phases.md). Keep the existing feature section numbers when revising rules referenced by source and tests.

### 1.1 Module map

These are the original module IDs used in tests and [phase notes](phases.md). A phase name such as “A1 staff permissions” belongs to a later work plan and is separate from the module IDs.

| Area | Module IDs in order | Rules |
| --- | --- | --- |
| Customer C1–C6 | Sign-in, home, store lists, search, menu, addresses | §§8.1–8.5, 8.9, 8.13 |
| Customer C7–C12 | Cart, checkout, orders, ratings, tickets, notifications | §§8.6–8.8, 8.14 |
| Customer C13–C19 | Wallet, points, invites, offers, lucky wheel (excluded), pharmacy, Send Anything | §§8.10–8.12, 8.15–8.17 |
| Customer C20–C22 | Favourites, profile, help and chat | §8.14 |
| Partner P1–P6 | Sign-in, orders, products, notifications, account, reports | §§2, 9 |
| Driver D1–D8 | Sign-in, shifts, offers, delivery, history, deductions, notifications, account | §§2, 10 |
| Mobile admin M1–M3 | Sign-in, accounts, support | §11.2 |
| Shared S1–S4 | App shell, language, live events, push | §§6–7, 13 |
| Partner web W1–W5 | Sign-in, orders, products, store, reports | §11.1 |
| Admin A1–A5 | Overview, orders, customers, complaints, balance adjustments | §§8.15–8.16, 11 |
| Admin A6–A9 | Stores, drivers, shifts, penalties | §§9–11 |
| Admin A10–A12 | Store products, inactive products, home content and cuisines | §§8.2–8.5, 11 |
| Admin A13–A18 | Campaigns, banners, offers, wheel (excluded), invites, reports | §§8.10, 8.17, 11, 14 |
| Admin A19–A25 | Zones and fees, hours, points, app content, admins, chats, FAQs | §§8.9, 8.14, 11 |

## 2. Users and roles

Each account has one role. The API enforces access even when a client hides the action.

| Role | Entry | Scope |
| --- | --- | --- |
| Customer | Mobile signup or sign-in | Own addresses, carts, orders, rewards and support |
| Partner | Mobile or web at `/partner/orders` | One assigned store. Several accounts can share a store |
| Driver | Mobile | Own shifts, available offers, assigned orders, earnings and support |
| Admin | Web or mobile | Granted actions only. Mobile covers partner and driver accounts, support and profile |

Admins create staff accounts, issue a generated password shown once, reset credentials and enable or disable access. Staff have no public signup or self-service password reset. The [account creation utility](../apps/api/src/core/db/create-account.ts) also supports initial setup and store review accounts.

**Admin permissions.** One protected owner always has all permissions. New admins start without grants. Each key includes its prerequisites. Changes apply on the next request. The dashboard cannot change the owner, disable the last enabled admin, reset or disable oneself, or remove one's own permission-management access. Resetting or disabling another admin requires all of that admin's keys. See the [permission catalogue](../packages/shared/src/permissions.ts).

The web dashboard has one `/sign-in` page. Customers and drivers cannot enter. An admin without overview access lands on the first permitted page. Permission changes record the previous and new keys. An admin cannot bypass `stores.commissions` by submitting a commission or payout change through the store form.

## 3. Repository

| Location | Responsibility |
| --- | --- |
| [apps/mobile](../apps/mobile) | Expo Router and React Native. Portrait phones. Web preview on 3001 |
| [apps/web](../apps/web) | Next.js dashboard and public policy, support and account-deletion pages. Port 3000 |
| [apps/api](../apps/api) | NestJS API, scheduled work and live events. Port 4000 |
| [packages/shared](../packages/shared/src) | Shared types, labels, calculations, validation and report definitions |
| [apps/demo](../apps/demo) | Approved Lamha design reference with simulated data. Port 3002 |

## 4. Architecture

Use strict TypeScript, Node 22+, the [pinned pnpm version](../package.json) and Turborepo. Build shared code before its consumers. Keep client routes in `src/app`, feature logic in `src/features`, and API domains in [src/modules](../apps/api/src/modules). Use `core` for infrastructure.

MySQL stores durable state. Apply schema changes through [Drizzle migrations](../packages/db/drizzle). Keep `innodb_flush_log_at_trx_commit=1` unless the owner explicitly changes the durability requirement.

## 5. Working rules

- Use the root `.env` and a separate `.env.test` for local tests. Keep credentials, keys, private captures and client exports out of Git. Put fixed rules in [shared code](../packages/shared/src/constants.ts).
- Test business logic first. Cover state transitions, money, access boundaries and retries. Run database tests against the isolated test database. Check UI changes visually in the affected languages and roles.
- Work on `main`. Commit, push and deploy only as requested. Use a short imperative commit subject and explain the reason in the body. Before pushing, ensure build, lint, typecheck and tests pass.

**Test databases are disposable.** The [full check](../README.md) runs unit and end-to-end suites. API, web and mobile end-to-end suites rebuild separate databases and can drop every table. Verify all three targets in the test environment before running them. The default names are `tawsela_test`, `tawsela_web_test` and `tawsela_mobile_test`. A name ending in `_test` alone does not establish that the data is disposable.

### 5.1 Identity and builds

[Mobile configuration](../apps/mobile/app.config.ts) owns the Arabic display name **وصّل**, internal name **Wassal**, scheme `wassal`, and published Android package and iOS bundle ID **`com.bittech.wassal`**. Preserve that ID.

[Manual workflows](../.github/workflows) produce a signed Android APK for testing, a signed AAB for Google Play and an unsigned iOS archive for subsequent signing. CI derives the build number from the commit count. Use `build<N>` for test builds. For store releases, raise `VERSION`, build from main and tag `v<version>-build<N>`. Keep native projects generated and signing material private. Check [store readiness](store-readiness.md) and §14 before changing supported builds.

| Build | Inputs and checks |
| --- | --- |
| [APK](../.github/workflows/android-apk.yml) | Explicit API URL, then repository variable, then the Android emulator's local API. Check the selected target before handing out a build |
| [AAB](../.github/workflows/android-aab.yml) | Main branch, production HTTPS URL ending in `/v1`, release upload key. Keep a secure backup outside Git |
| [iOS](../.github/workflows/ios-archive.yml) | API URL ending in `/v1`. Both the archive and IPA require signing before distribution |

**Maps and push checks.** Restrict the Android Maps key by package and signing certificate. Google Play can sign delivered installations with a different certificate from the upload key. Verify a Play-installed build as well as the APK. Restrict the iOS key by bundle ID and the dashboard key by allowed site. A missing Maps key can leave an Android placeholder or an Apple Maps fallback on iOS. Android builds without Firebase configuration can compile without working push. Verify both features on devices. See [store readiness](store-readiness.md), sections 6–7.

## 6. Brand and design

Use the [Wassal logo](brand/logo.png) on white, the [mobile theme](../apps/mobile/src/core/theme.ts) and the existing shared components. Mobile uses Noto Sans Arabic, orange actions, white receipts, highlighted totals and status stamps. The dashboard keeps its own Arabic layout.

Give each screen loading, empty, failure and retry states where applicable. Respect reduced motion. Target a cold start under three seconds on a mid-range Android phone and 60 fps scrolling.

### 6.1 Colours

Use theme tokens. Primary orange `#D04702` marks actions, green `#05A437` marks completion or free delivery, red `#C01B21` marks errors or cancellation, and lime `#CFFF00` highlights totals. Use white sheets over `#F5F5F5` with dark text. Pair colour with a label, icon or status stamp.

The app has light, dark and automatic modes, chosen in the account under المظهر and kept on the phone. Everyone starts on light; automatic follows the phone. Both colour sets live in the mobile theme, and a change applies at once with no restart. Dark uses a warm brown-black page (`#16110D`), brown cards (`#241B16`) with a thin edge, cream text and the same orange buttons. Screens take colours from `theme-mode.ts`, never a fixed value. The logo keeps its white tile and the opening screen stays white. The dashboard is light only.

### 6.2 Type

Use Noto Sans Arabic for Arabic, Latin and digits, with weights 400–700. The mobile reference uses 14-point body text, 16-point card titles, 17-point top bars, 18-point section titles and 19-point sheet titles.

### 6.3 Components and navigation

Receipts use dotted leaders between labels and amounts, dashed section breaks and a highlighted total. Mark original prices with a strike-through. At quantity one, show a bin when decrementing removes the item. Label closed stores and show their next opening when known. Keep confirm dialogs keyboard-accessible and give empty states an explanation and a useful next action.

| Role | Mobile tabs in reading order |
| --- | --- |
| Customer | الرئيسية · السلة · طلباتي · حسابي |
| Partner | الرئيسية · طلباتى · منتجات · حسابي |
| Driver | الشغل · الطلبات الحالية · أرباحي · حسابي |
| Admin | الحسابات · الدعم · حسابي |

## 7. Language and formats

Mobile defaults to Arabic RTL and offers English LTR from Account. Mirror navigation and directional icons, localize errors and plural forms, and preserve admin-entered content. Accept Arabic and Latin digits for phone numbers and codes. Display EGP with Latin digits and two decimals, for example `285.00 ج.م`. Store instants in UTC and use `Africa/Cairo` for business days, schedules and reports.

## 8. Customer

### 8.1 Sign-up and sign-in

- Guests choose a service zone, browse the catalogue and build local carts priced by the API. Checkout, favourites, personal data, pharmacy requests and Send Anything require sign-in. Merge guest lines into the customer's carts after sign-in, explain unavailable items and retain failed transfers for retry.
- All roles start with an Egyptian mobile number. Existing accounts use a password. New customers verify their email, enter their name and a password of at least eight characters, and may supply an invite code.
- Email codes have four digits, a five-minute lifetime, five attempts and a 59-second resend delay. Customer password recovery uses the registered email. Changing a phone uses that email. Changing email verifies the new address and alerts the old one.
- One account per real inbox (item 18): emails compare by `users.email_key`, the address in lower case, and for gmail.com and googlemail.com without dots, without anything after `+`, and as gmail.com. Sign-up, email change and Google linking use it (`EMAIL_TAKEN`). Older accounts that already share an inbox are kept as they are.
- Show Google or Apple sign-in only when configured, with Apple on iOS. Verify provider tokens server-side. Link eligible verified customer identities only. New users still complete registration.

The phone lookup is rate-limited because it discloses whether a number is registered. Count code attempts atomically. Bind a reset ticket to one account and session version, use it once, and invalidate old reset codes on email change. Notify the old address when an email changes. Only auto-link Google by verified email for Gmail or Workspace accounts. Refuse staff-email matches. Keep unfinished social signups separate from later phone signups.

### 8.2 Home

Keep the delivery location, search and newest active order above configurable content. Admins order, hide and zone-limit tiles, banners, offer shortcuts, store sections, product rails, restaurant lists, cart shortcuts, balances and invitations. Omit empty blocks and guest-ineligible content. Without a known zone, show only unrestricted blocks.

The location opens saved addresses or the map. The order strip opens the newest unfinished order. Tiles open a vertical or a pinned store. A coloured section can list up to 30 stores in admin order. A product rail can use one store's products or hand-picked products from several stores, each added to its own cart. Empty custom headings fall back to translated app copy.

### 8.3 Store lists

Filter by zone, cuisine, rating, pickup, offers and fast delivery (30 minutes or less). Restaurant lists put open stores first and preserve the selected sort within each group. Nearest uses straight-line distance from the chosen address. Unrated stores fail a rating floor. The restaurant list can surface up to four recently used restaurants from delivered orders.

Offer default, nearest, highest-rated and newest sorting. Use rating floors of 3, 3.5, 4 or 4.5. Keep stores without coordinates last for distance sorting. Hide the restaurant reorder strip during search or filtering. Distinguish “no stores in this area” from “no matches” so customers can change location or clear filters.

### 8.4 Store page

Show hours, busy or closed state, minimum, delivery estimate, fee, fulfilment provider, offers and reviews. Support list and grid menus with one level of subcategories. Unavailable items remain visible but cannot be added. Exclude them from search and suggestions. Store links use `wassal://store/<id>`.

A daily closing time earlier than opening crosses midnight. Equal times mean all day. A manual closure takes precedence. Restaurant menus use category tabs and rows. Market-style menus use a category grid and optional subcategories. Store information identifies who delivers. Written reviews appear newest first, 20 at a time, alongside the star distribution.

### 8.5 Product choices

Enforce required groups and selection limits. Include option prices, removed ingredients and an optional 120-character line note. Merge only equivalent configurations with the same normalized note. Preserve these details through fulfilment and reorder.

For a required group with no selection, identify the missing group and leave the cart unchanged. Reordering choices or changing only whitespace in a note must not create a distinct line. A different note does. The customer, store and assigned driver see the note under its item.

### 8.6 Cart

Keep one cart per customer per store. Adding elsewhere leaves existing carts intact. Customers can change quantities, remove lines, clear carts, add a 200-character order note and choose pickup where enabled. Show minimum-order progress before free-delivery progress. A closed store can accept cart additions. Checkout requires an open store, available items and the minimum order.

### 8.7 Checkout and payment

The [orders service](../apps/api/src/modules/orders/orders.service.ts) quotes the bill and recalculates it when placing the order. A changed total, wallet contribution or points spend requires review (`409 CHECKOUT_TOTAL_CHANGED`). Retry the same placement with its original request ID to avoid a second order.

1. For delivery, confirm the address and map pin in the store's zone. Pickup has no delivery charge. Choose now or an available half-hour slot at least 30 minutes ahead. An overnight opening can extend past midnight.
2. Charge the global base fee through the base distance, then each started extra kilometre at the configured rate. Use straight-line distance, including for store delivery. Apply eligible free delivery against the items subtotal.
   - A store on the [distance table](../packages/shared/src/delivery-tiers.ts) charges its row's customer fee, less the row's app-funded discount, plus its service fee. Rows start where the previous one ends. Nearer than the first row uses the first, farther than the last uses the last. An empty table falls back to the rule. Free delivery waives the fee, never the service fee. Orders keep a copy of the row. Parcel requests and pickup never use it.
3. Subtract the coupon, then eligible wallet funds, then whole points. Collect the balance in cash. There is no payment-method fee.
4. A platform delivery can include an optional whole-EGP cash tip up to 500. The driver keeps it all. Exclude it from discounts, rewards, commission and wallet or points payments.

**Cash due = items + net delivery fee + service fee − coupon − wallet − points value + tip.**

**Worked bill.** At EGP 20 for the first 2 km and EGP 10 per started extra kilometre, a 2.3 km delivery costs EGP 30. With EGP 205 of items, a 20 coupon, 50 from the wallet, 10 in points value and a 5 tip, the order total before wallet and points is EGP 215. The driver collects **EGP 160**, including the tip. A driver's personal fee rule changes earnings only.

**Store settlement.** Resolve [commission](../packages/shared/src/commission.ts) per line from product, category, parent category, store, then global settings. Zero overrides inheritance. Add back app-funded product savings and deduct applicable store-funded coupon and delivery discounts from the settlement base. Allocate the base proportionally and round the combined share once. Save the amounts on the order.

| Payout rule | Driver hands the store | Platform share |
| --- | --- | --- |
| `fee_only` | Full settlement base | Zero |
| `app_share` | Base less commission | Commission retained for the platform |
| `nothing` | Zero | Platform settles the store's net amount later |

For a settlement base of EGP 205 and a 10% commission, the driver hands over EGP 205, 184.50 or 0 respectively. Under the third rule the platform still owes the store EGP 184.50. Both the store's “استلم من المندوب” and the driver's “ادفع نقداً للبائع” must show the same handover amount.

### 8.8 Orders

| Current state | Allowed next step |
| --- | --- |
| `pending_review` | Store accepts into `preparing`, quotes a pharmacy request or rejects with a reason. Customer may cancel with a reason |
| `awaiting_approval` | Customer approves into `preparing`, declines, or lets the quote expire. Pharmacy may reject |
| `preparing` | Store marks the order `ready`. A platform driver who recorded arrival may also start delivery without it |
| `ready` | Assigned driver or self-delivering store starts delivery. For pickup the store confirms collection directly as `delivered` |
| `out_for_delivery` | Driver or self-delivering store confirms delivery |
| `delivered`, `rejected`, `cancelled` | Final. Keep details and history |

An authorized admin can cancel any unfinished order. Save the stage, responsible party, reason and applicable note. With `orders.status` an admin can set [any status](../packages/shared/src/order-control.ts) in either direction. The jump runs the same effects as the normal flow: delivery grants points and the invite reward, while a stop refunds the wallet, points and coupon. Going back reverses them in one transaction. If a reversal is impossible, the change is refused with nothing changed: `409 POINTS_SPENT`, `INVITE_REWARD_SPENT`, `DRIVER_SETTLED`, `WALLET_SPENT` or `COUPON_USED_UP`. A stop through this route records operations as responsible. Cancellation or rejection restores wallet funds, points and coupon use. A complaint alone never refunds money.

With `orders.update` an admin can [edit](../packages/shared/src/order-edit.ts) a live order:
- What can change: lines (kept lines keep their price, added products are priced today), address and spot, delivery fee, a discount, tip, note and delivery time. The store stays the same.
- Moving the spot prices the delivery again, using the distance table when the store uses it. An admin's own fee replaces the computed fee, and no free delivery applies on top of it.
- The coupon is applied again by its own terms, even under its minimum.
- The admin's discount is paid by the app, so the store's payout does not change.
- Every money figure is recalculated, including the shares and the driver's pay.
- If the new total is lower than what was already paid, the excess goes back: points as points first, then wallet money, with the newest invite money first.
- A preview runs the same edit and saves nothing.
- The customer and the driver are told the new total. The store's phones ring when the items change.
- Refusals: `409 ORDER_EDIT_CLOSED` for an order that is over; `422 ORDER_EDIT_DISCOUNT`, `ORDER_EDIT_PRODUCT`, `ORDER_EDIT_LINES` or `ORDER_EDIT_ADDRESS`.

**Live tracking.** Show a platform driver's location only to the relevant customer during delivery and authorized admins. Estimate arrival from straight-line distance at 20 km/h, rounding up to at least one minute. Hide the estimate after 60 seconds without a fresh position. Show order details after delivery. See §10 for collection and storage.

**Driver chat.** The customer and the order's current platform driver can message each other from acceptance until the order ends. A message carries up to 1,000 characters, up to three photos or a [ready message](../packages/shared/src/order-chat.ts). The thread then stays read-only. A reassigned driver loses access and the new one sees the history. The other side receives one push per unread burst. Order details show each side's unread count. The app screens ship with the next store build.

**After delivery.** Prompt once for a store rating. Use problem reasons for 1–3 stars and positive suggestions for 4–5. Customers can report written reviews. Admins can reply, moderate or hide text. Hidden reviews still count toward the average. Reordering a finished product order restores available lines to the cart and flags omissions.

A low rating requires at least one problem tag. Written feedback is optional up to 500 characters. Filter inappropriate text in reviews and replies. Reporting the same review again updates that customer's reason. An order problem may reference only lines of that order.

### 8.9 Addresses

Use Google Maps for store locations, zone polygons and address pins. Save addresses only inside enabled zones. Require a contact number and landmark. The first address becomes default. Deleting the default promotes the newest remaining address. Remember the selected address per account. Its zone takes precedence over the device's browsing zone.

Reject outlines with fewer than three distinct corners, repeated corners, crossing edges or zero area. Disable a retired zone to preserve references. An address in a disabled zone returns no matching stores. If addresses fail to load, offer retry without exposing another zone's results. The map requires zoom level 16 to confirm. A late location fix must preserve a manually moved pin.

### 8.10 Offers and coupons

Separate product discounts, vouchers and free delivery. Validate code dates, store and customer eligibility, minimum spend, usage limits, discount cap and funding party on the server. A new-customer code requires no previous delivered order. A free-delivery threshold of zero covers every eligible order.

### 8.11 Pharmacy

Ordinary catalogue purchases use standard checkout. A [pharmacy request](../packages/shared/src/pharmacy.ts) goes to one open pharmacy for delivery, with no minimum. A prescription requires a photo and the pharmacy's confirmation that it checked it. A product request accepts text, a photo or both.

Initially show the delivery fee only. Regular wallet funds can cover that fee. No coupon, points redemption or free-delivery threshold applies. The pharmacy quotes a positive price and the customer has **30 minutes from pricing** to approve it. Only approval starts preparation and platform dispatch. Collect the medicine price in cash. Decline or timeout cancels the order. A cancelled or rejected request can be sent to another pharmacy.

### 8.12 Send Anything (ابعت أي حاجة)

Collect pickup and drop-off zones, written directions, item type and size. Use the same configured price in either direction, including same-zone trips. Add EGP 0, 10 or 25 for small, medium or large. A missing price disables the pair.

Require an open platform courier store. Place the request directly in `ready` and offer it immediately. The sender pays cash at pickup. No wallet, points, coupon or tip applies to this form. Keep the places and price as agreed at placement.

Keep the two written directions separate, 3–200 characters each. Show the pickup, destination, item type, size and collection instruction on the driver offer and active order. Without a destination pin there is no distance-based arrival estimate.

### 8.13 Search

Match store and product names across all stores, restaurants or other stores. Scope suggestions and results to the selected zone. Keep six recent searches locally. Weekly trends use successful all-store searches without account identifiers.

### 8.14 Account and support

Account provides profile, addresses, favourites, language, notifications, help, terms, privacy, sign-out and customer account deletion. Push delivery and sound are separate settings. Keep marketing consent **off by default**. Disabling push preserves the in-app inbox.

- **Tickets** cover suggestions, general complaints and order problems. A problem needs a description and may include affected lines from that order and up to three photos. Staff follow up and resolve it through §11.
- **Chat** supports customers, partners and drivers. A thread can carry text, up to three private photos and a relevant order. New messages reopen a closed conversation. Notify the team once per unread burst. Keep customer and partner threads separate from the driver inbox.
- Publish contact numbers and FAQs. Do not promise a response time the service cannot guarantee.

**Messages and pushes.** One thread per account. Allow up to 1,000 characters per message, load 50 at a time and mark received replies read on opening. An attached order belongs to the sender's authorized orders. A support reply opens chat directly. Send routine status notifications for customer order changes, incoming store orders, driver offers, ready orders and skip warnings or suspensions. Use Expo push. Respect sound preferences and fall back to a registered Android channel on older builds.

### 8.15 Wallet

Show additions and deductions with their reasons. Apply eligible invite credit first, soonest expiry first, then ordinary funds. Admin adjustments require a reason and cannot overdraw the balance. Customers cannot top up externally.

### 8.16 Points

Configure earning rate, redemption value and minimum balance separately. Award points on delivery for the item amount after coupon and points deductions. Wallet payments qualify. Delivery and tips earn nothing. Whole points can cover the remaining bill including delivery. Customer points do not expire.

For example, with EGP 10 earning one point and a point worth EGP 0.10, 100 points cover EGP 10. On EGP 205 of items with a 20 coupon and 10 paid in points, EGP 175 earns **17 points** on delivery. The example rates are configurable. Admin adjustments require a reason and cannot make a balance negative.

### 8.17 Invitations

A valid signup code credits the friend. Reward the inviter on the friend's first delivery within the qualifying period, subject to the monthly EGP cap. Invite credits apply only to restaurant and market orders. Respect each credit's per-order limit and configured expiry. See [invite rules](../packages/shared/src/invite.ts).

The [default settings](../packages/shared/src/invite.ts) give the friend EGP 25 at signup. A first delivery within 30 days earns the inviter EGP 300, limited to EGP 30 spent per order and EGP 1,000 earned per calendar month. Both credits default to a 30-day lifetime. Admins can change the amounts and windows or turn expiry off. Show current settings when presenting the offer.

Invite rules (item 18). With `invites.settings` the admin picks when each side is paid: both at signup; the friend at signup and the inviter after the friend's first delivery (the default); or both after that delivery. The inviter's amount is fixed, or a percent of the first order's items total (not with both paid at signup). It is paid as wallet credit or as whole points at the points value, and the monthly cap stays in EGP. The friend's credit is always wallet credit. A minimum items total can be set for each side's credit (0 means any order). A per-order limit of 0 means no limit. Each invite keeps a copy of the rules at signup, so a change applies only to friends who sign up later. Moving the friend's only delivered order back takes back what that delivery paid (`409 INVITE_REWARD_SPENT` once spent). Optional app texts (card title, subtitle, share message) replace the generated ones when not empty; the home card and `GET /me/invite` carry them, and the new fields are additive for older builds.

### 8.18 مساعد وصّل (AI assistant, item 1)

A floating button on home opens a chat with مساعد وصّل, built like capellastore's "Ask Capella" [Owner, 2026-12-15 and 2026-12-19]. It recommends stores, dishes and offers, opens their pages from cards under its reply, and answers about the customer's orders. It never adds to the cart or orders. It talks only about food, stores and orders on Wassal, in friendly Egyptian Arabic or English (the language of the latest message), with wording that fits anyone and the masculine form where one is unavoidable. It never recommends a medicine or a dose.

- **Signed-in customers only.** One chat per app session: the app keeps it and sends the last 10 turns with each question; the server keeps no chat text, only each customer's count of questions per Cairo day. 50 a day by default (`bot_settings`), 10 a minute at most. A failed answer is not counted.
- **The AI** is any OpenAI-style chat completions provider set by `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`, `AI_THINKING` and `AI_TIMEOUT_MS`; without them the bot is off. Wassal shares capella's Xiaomi MiMo account (`mimo-v2.6-flash`, thinking off). The key lives only in the server's env file.
- **Tools** are read-only and see only the stores that deliver to the chosen address or zone: `search` (stores and dishes), `store` (hours, fees, offers, the codes this customer can use there, the menu up to 60 dishes), `offers`, `favorites`, `my_orders` (the last 5) and `order_status` (status, items, captain and the dashboard's arrival time, in Cairo time; without an id, the newest order not yet over). Orders are only the customer's own. A card is made only from a store or dish a tool returned in that question, with its live data. A reply that sends the customer to support shows "كلّم الدعم", which opens the support chat (§8.14).
- One question has 55 seconds; the last 25 are kept for the answer. Bot searches stay out of the weekly trends (§8.13).
- **App** (E3): a round button at the bottom corner of home (over the cart bar when it shows) opens `/bot`; a guest is asked to sign in. The chat starts with a greeting and three starter questions, asks with `Accept: application/x-ndjson` and shows each step while it waits ("بدوّر على بيتزا…"), then the reply with its store and dish cards (a dish opens its store on that dish), "كلّم الدعم" when the reply sends the customer to support, and the follow-ups as chips over the box. A failed answer can be asked again; the daily limit and the bot being off say so instead. The chat stays while the app is open (leaving the screen keeps it, "محادثة جديدة" clears it) and is gone when the app closes or another account signs in. It sends the chosen address, or the zone picked without one, and the app's language.
- **Dashboard** (الإعدادات › مساعد وصّل, E2): the on/off switch (off answers every customer `503 BOT_OFF` at once), the daily questions per customer (1–500), whether the server has the AI settings, and today's questions and customers (Cairo day). Seeing it needs `bot.read`, changing it `bot.settings`; each change goes in سجل التغييرات (`settings.bot`).

### 8.19 وصّلها (the game, item 3)

A daily route puzzle [Owner, 2026-12-19: the client approved the demo]. The player draws one line from the store, through the numbered stops in order, to the customer's door, filling every street. Everyone gets the same map on a Cairo day ([rules](../packages/shared/src/game.ts)): small maps at the start of the week, bigger ones at the end. A solved day stamps the week's receipt (Saturday to Friday, Cairo).

- **Stamps.** Only today's map counts; a missed day stays empty. The app sends the drawn route and the server checks it before it stamps (`400 GAME_PATH`, `409 GAME_DAY_OVER`). Solving again keeps the first time.
- **The bag.** Enough stamps in the week (5 by default) open one surprise bag a week. When the admin turns on «يحتاج طلب», the bag also needs an order delivered that week. The bag gives one prize from the admin's list, each with its chance: whole points into نقاطي (§8.16) or ج.م into the wallet as ordinary money (§8.15), with the line «كيس المفاجأة من وصّلها». Two taps give one prize (`409 GAME_BAG_TAKEN`; too early `409 GAME_BAG_LOCKED`).
- **Signed-in customers only.** A guest sees the card and is asked to sign in. The game sits on a home card and a row in Account; both hide while it is off (`503 GAME_OFF` for solving and the bag).
- **App** (G3): a card on home under the invite card (under the tiles when the admin hid that card) shows today's state, and a row in حسابي opens `/game`. The screen draws the day's map with a finger (a stop out of order is refused with "لسه بدري على المحطة…"; touching a drawn street goes back to it), with رجوع, من الأول and ساعدني (two more streets of our route) and a clock from the first step. The door after every street sends the route; «وصلت!» shows the time and a share message with the customer's invite code. فاتورة الأسبوع shows the seven days, the stamps and what is left; when the bag is ready the customer picks one of three bags and sees the prize. The map's colours are the demo's in light and dark. A guest sees the card only while the game is on (`GET /game`) and is asked to sign in.
- **Dashboard** (الإعدادات › وصّلها): on/off (off by default, since prizes are money), stamps for the bag (1–7), «يحتاج طلب», the prizes (1–6; points 1–10,000 or 1–500 ج.م, chance 1–100), and this week's players, stamps, bags and prizes paid. Seeing it needs `game.read`, changing it `game.settings`; each change goes in سجل التغييرات (`settings.game`).

## 9. Partner

Partners receive live orders for their store, see the items, notes, schedule, payment breakdown and amount to collect from the driver, and perform the store steps in §8.8. Pickup and store delivery never dispatch a platform driver.

The incoming-order alert includes customer notes, quantities, payment method and amount. Show the scheduled time and distinguish prepaid orders from cash still due. Once a driver is assigned, show the driver's name. When the driver leaves before the store marks the order `ready`, push "المندوب خرج بالطلب" to the store; a late `ready` is refused. Keep order history filterable by status and count delivered orders separately.

Partners manage hours, current availability, product prices and stock. Busy mode adds 5–120 minutes to the displayed estimate until cleared. Log partner price changes. Partners can read reviews and view their own reports. Only admins reply to reviews or change store type, layout, zone, pickup policy, delivery provider, minimum and commission settings.

## 10. Driver

**Shifts.** Use the global weekly schedule unless a driver has an override. Allow one non-overlapping range per day, including overnight shifts. The following [defaults](../packages/shared/src/driver.ts) are configurable.

| Rule | Default |
| --- | --- |
| Start window | 30 minutes before through 15 minutes after scheduled start. Later starts require an admin |
| Extension | 60 minutes, up to three times |
| Unclaimed offer | Show again after 60 seconds |
| Consecutive refusals | Warn at two, suspend for 15 minutes at three |

**Store delivery.** Orders of a store set to deliver itself never reach drivers. Switching a store to its own delivery removes its unclaimed orders from drivers' phones at once, and switching back offers them again. An order a driver already took stays with that driver until it ends.

**Dispatch.** Offer eligible platform orders to all available on-shift drivers together. First acceptance wins. Drivers can carry multiple orders. An explicit skip removes that offer for the driver. A refusal is a skip, a whole countdown on the driver's screen with no answer (once per order, never while they carry one, and the offer stays open to them), or giving back an accepted order before leaving the store with it. Delivery or a suspension resets the streak. The acceptance rate is accepted over accepted plus refused; admin assignments count in neither, and only an admin moves them. Shift end stops new offers unless extended. Drivers record arrival, start delivery and confirm handover. They can message the customer about their current order (§8.8). Starting delivery needs arrival but not the store's `ready`. The speed and peak reports then end preparation at departure.

Dispatch begins at store acceptance, customer approval for a pharmacy quote, or placement for Send Anything. Authorized admins can assign an eligible order manually, including a hand-over while it is out for delivery. The new driver must be on shift (`409 DRIVER_OFF_SHIFT`). The new driver gets a ringing push, and the previous driver is told and their tracking ends. Earnings are recalculated for the new driver. The driver offer separates cash to pay the store from cash to collect. On the active order, show item photos, quantities, directions and customer contact actions. Remove access to the customer's phone when the delivery ends.

**Red zones.** The driver's home is a map with hexagons where the last hour's platform deliveries come from, placed by store and darker with more orders. `GET /driver/heat` never says how many orders or whose. The map shows the driver's own position only on shift and not suspended.

**Location has two purposes.**

| Use | Collection and visibility |
| --- | --- |
| Sort offers | Use a foreground fix to rank nearest pickups first. Unknown distances follow in oldest-first order. Discard the fix after the response |
| Track delivery | Start in the foreground for an order out for delivery. Continue while backgrounded or locked with while-in-use permission. Stop after the last active delivery or sign-out |

Send [tracking updates](../packages/shared/src/tracking.ts) every 10 seconds or after 50 metres, at least five seconds apart. Keep live positions in memory. Overwrite one last-known position per driver after two quiet minutes, at five-minute intervals while moving, and at delivery end, shift end or shutdown. Never log coordinates or keep a route history. Label historical positions with their timestamp on the admin map.

Use a foreground location fix at most one minute old for offer sorting. A missing fix leaves the offers without distances. During delivery, keep the platform's visible location indicator or Android notification. With no live position, show the known endpoints only. A delayed fetch must never move a marker back to an older timestamp. On the admin map distinguish live drivers, last-known positions and drivers never located.

**Earnings and settlement.** Fix driver earnings at assignment. A distance-table order pays its row's captain amount. Otherwise use the driver's own distance rule when present, or the original delivery fee before discounts. Tips belong to the driver. Speed points use minutes from acceptance to delivery per straight-line kilometre and the fastest qualifying configured level. Show trips by delivery day, tips, rewards and penalties.

For [settlement](../packages/shared/src/settlement.ts), compare cash kept after paying the store, excluding tips, with earned delivery fees. Offset platform cash and penalties against uncovered fees, speed-point value and rewards. Record who pays the difference and close only the settled entries.

For example, a driver who collects EGP 235 excluding tips, hands the store EGP 184.50 and earns EGP 30 holds EGP 20.50 for the platform. If the customer instead pays EGP 50 from the wallet, the driver collects EGP 185 and the platform owes the driver EGP 29.50 before other adjustments.

Keep the driver's daily receipt and seven-day earnings chart distinct from settlement. Count completed trips on their delivery day. Let drivers inspect each deduction's amount, reason, date and related order, and file a complaint from order history.

**Driver documents (item 14).** Each driver can have four private photos: both sides of the national ID and of the driving licence. They are kept for the records and are not required to work. `drivers.documents.read` lists them (`GET /admin/drivers/:id/documents`) as short signed links, never a public path. `drivers.documents.manage` uploads or replaces one (`PUT …/documents/:kind`, the old file deleted) or deletes it (`DELETE …/documents/:kind`), audited. The driver list shows "مستندات ناقصة" while any is missing. They are deleted, files and all, with the driver account. The private-photo sweep keeps photos still used by documents and by order chat messages.

## 11. Admin dashboard

The [dashboard navigation](../apps/web/src/features/nav/admin-nav.ts) follows permission keys. Hide inaccessible pages and actions. Apply the same scope to reports, live events, pushes and alerts.

| Area | Responsibilities |
| --- | --- |
| Operations | Overview, order timeline, driver assignment, cancellation, driver accounts, schedules, map and settlement |
| Customers | Accounts, wallet and points movements, ratings, complaints, suggestions and chats |
| Stores and catalogue | Partners, menus, choices, inactive items, images, cuisines, hours, zones and commissions |
| Home and marketing | Layout, banners, sections, rails, copy, offers, invitations and consent-based outreach |
| Finance | Expenses and categories, store statements, driver and store rewards or penalties with a regulation and reason |
| Settings | Delivery rules, parcel prices, points, contact details, FAQs, alert thresholds, admin permissions, audit and crash reports |

**Store setup.** Creating a store also creates its first partner account. Require a zone. Configure its map location, its written address (shown to drivers on every offer and order, or the zone without one), layout, opening hours, cover, delivery settings and minimum. Restrict cuisines to restaurants. Keep categories in menu order and prevent deletion of a category with products or children. Preserve unchanged choice IDs so existing carts remain valid.

**Store file (item 16).** With `stores.export` the store page downloads the whole store from `GET /admin/stores/:id/snapshot`, built into a file in the browser. The [file](../packages/shared/src/store-file.ts) is either an Excel workbook or one CSV. The workbook has right-to-left sheets with Arabic headers: store (field, value and allowed codes), cuisines, categories, products (one column per photo), choices (one row per option beside its group) and ingredients. The CSV is UTF-8 with a BOM; a sheet column names each row's sheet, followed by the same columns. Categories and products carry their id as their number, and parents, categories and products are referenced by that number. Yes/no fields read نعم/لا, codes stay codes, empty means none. CSV text that Excel could run as a formula gets a leading apostrophe.

With `stores.import` (it also needs store edit, commissions and product add, edit and delete) the same page uploads such a file. The browser reads it and lists any cell it cannot read by sheet and row. `POST /admin/stores/:id/import/preview` checks the rules (a required zone, HH:MM hours, busy 5–120, one level of sub-categories, every reference to a row of the file, choice limits). It also checks that numbers belong to this store and that the zone and cuisines exist by name. It returns the additions, changes and deletions by name, any problems, and a hash. `POST /admin/stores/:id/import` with that hash saves it all in one transaction, or answers `409 STORE_FILE_CHANGED` if the store changed since the preview, or `422 STORE_FILE_INVALID` with the problems. A row without a number is new; a store row the file leaves out is deleted. Unchanged choices keep their IDs. A new image link is fetched by the API from a public address only (an image, at most the upload limit) and saved through the upload pipeline; a link that fails names its row and nothing is saved. The upload is audited as `store.import`.

**Copy a partner (item 17).** With `stores.copy` the store page's "نسخ الشريك" calls `POST /admin/stores/:id/copy` with the new store's name and a partner's name and phone. In one save it creates a hidden store with all of the source's settings, cuisines, categories (sub-categories kept), products, discounts, choices and photos (the same paths), plus its own codes switched off with new unique codes (the original plus three characters). It then creates one partner account with a generated password shown once. Orders, ratings, money, chats, favourites, other partner accounts, home placements and coupon customer lists are not copied. A phone that has an account is refused (`409 PHONE_TAKEN`) with nothing created. Audited as `store.copy`.

**Audit.** Record the actor, time, action and target for sensitive changes. Preserve names as they were at the time. Include before and after values for permission and partner price changes. Never store generated passwords in the audit trail.

**Order list.** Each row shows its code and flags, the actions, its age, the requested time, who delivers, the zone, when it was placed, the customer and the store (call, map, support chat, details), the captain, the handover, the money and the status. Notes, wallet, points and cancellation columns appear only when a row has them. The zone follows the address the admin moved the order to, for drivers too; outside every zone it is empty. Every order has a printable receipt (فاتورة), open to `orders.read`; its items and its bill are read together when it opens.

**Arrival.** The order list shows the expected arrival and flags late orders. Before departure the estimate is the store's promise or later. On the way it uses the driver's live position when known.

**Order edit.** With `orders.update`, a live order's row has "تعديل". The dialog edits lines (quantity, note, remove, add a store product with its choices), address and spot, delivery fee (keep, manual or recomputed), the app-paid discount, tip, time and note. It shows the money before and after from the server's preview, and saves only after a confirmation that names the new total and what goes back. That role may read the store's products for the picker.

**Distance table.** `pricing.tiers.read` shows it, `pricing.tiers.manage` saves the whole table and `pricing.tiers.stores` switches stores, one by one in the store form or all at once.

**Order chat.** `orders.chat.read`, which requires `orders.read`, shows the driver–customer thread of an app-delivered order read-only. Viewing it marks nothing read.

**Ticket ownership.** `open → taken → done`. Taking a ticket requires `tickets.take`. Repeating one's own claim is safe. Another claim returns `409 TICKET_TAKEN`. Any admin with `tickets.done` can close a taken ticket. Closing an unclaimed ticket returns `409 TICKET_NOT_TAKEN`. The legacy status update claims first when closing. Reopening restores the original handler.

**Ticket report.** With `reports.tickets`, filter tickets sent in the selected period by handler, type and status. Show counts, averages, below/within/above-band percentages and sortable details, ten per page. Selecting a band filters the table. Open a row to view and act on the ticket. For [legacy closed tickets](../packages/db/drizzle/0059_tickets_take.sql), show the closer as handler and exclude missing times from averages and percentages. Editing [performance bands](../packages/shared/src/ticket-report.ts) requires `reports.tickets.bands` and an audit entry. Use whole minutes with the lower bound below the upper bound.

| Measure | Interval | Default (min) | Maximum (min) |
| --- | --- | --- | --- |
| Acceptance | Sent to taken | 1–5 | 60 |
| Resolution | Taken to closed | 3–15 | 120 |
| Total | Sent to closed | 5–20 | 180 |

**Alerts.** Keep read marks per admin. Notify once for new orders, unread chat bursts, tickets and order problems. Default delays are five minutes for store acceptance and ten minutes from preparation for a missing driver. Both are configurable from 1 to 240 minutes. Respect browser sound consent and mute settings.

The bell requires `notifications.read` plus permission for the event's orders, tickets or chat audience. Link each alert to its record. Mark the initiating admin's own cancellation read without ringing. Include rejection, cancellation and expired pharmacy approval. Raise each late-store or missing-driver warning once per order. A chat burst produces one alert until read.

**Marketing.** Only contact opted-in customers. The [report outreach window](../packages/shared/src/outreach.ts) excludes disabled, deleted, unreachable and already-contacted customers that Cairo day. Preview recipients and exclusions. Require extra confirmation above 500 recipients. An [interactive campaign](../packages/shared/src/campaign-audience.ts) (`campaigns.send`) goes to:
- everyone;
- a zone;
- up to 500 picked customers;
- customers with a delivered order from a store;
- inactive customers: ordered before, but placed nothing in the last N days (up to 365);
- the top customers, by delivered orders or by amount spent, between two Cairo days (up to 1,000).

The page shows the recipient count before sending. A campaign or a report send can open a store, or a product of that store, when tapped (`422 CAMPAIGN_PRODUCT` for a product of another store). The campaign key can read the stores, a store's products and the customers, for picking.

### 11.1 Partner web area

After `/sign-in`, route partners to their store's orders. Support printing, menu and category editing, images, store settings, reports and account access. Ring repeatedly for unseen incoming orders until acknowledged, opened or answered.

### 11.2 Mobile admin

Offer partner and driver lookup, account creation, credential reset, enable or disable, and authorized support inboxes. Separate read and reply permissions for each chat audience. Closing or reopening requires status access.

When adding a partner, select the existing store first. Show the generated password once with copy and share actions. Confirm reset and enable or disable changes. Support inbox counts represent threads waiting for the team. Customer and partner conversations share one inbox, drivers use the other.

## 12. Data and privacy

[Module schemas](../packages/db/src/schema/index.ts) define storage. Preserve order snapshots, status events and financial movements independently of later catalogue or account changes. Restrict contact details to operational need. Use short-lived signed links for prescription, complaint and chat photos. Keep credentials and signed link secrets out of logs and audit records.

Customer deletion requires the password. Revoke sessions, remove personal profile data, carts, addresses, favourites, login codes, push tokens and notifications, clear review text and release login identifiers. Historical order amounts remain. Admins handle staff deletion. Resolve a driver's outstanding orders first.

| Data | [Retention policy](../packages/shared/src/retention.ts) |
| --- | --- |
| Unattached private uploads | 24 hours |
| Search terms and dashboard alerts | 30 days |
| Crash reports, ended-order request photos and complaint photos | 90 days |
| Support messages and tickets | 2 years |
| Order address, coordinates, phone, order note, request and parcel directions | Clear after 5 years. Keep amounts |

The [hourly cleanup](../apps/api/src/modules/maintenance/retention.service.ts) also removes expired sessions and old codes. A shared photo stays while another record needs it. Keep public privacy and deletion notices aligned with these rules.

**Files and diagnostics.** Public catalogue images and avatars use separate storage from private uploads. Accept JPEG, PNG and WebP up to 8 MB for catalogue uploads. Normalize orientation, remove camera metadata and save JPEG at up to 1,600 pixels on the longest side. Never expose private request photos through the public uploads route. Crash reports contain diagnostic context such as build, platform and failure details. Exclude location, contacts and advertising identifiers.

## 13. API and reliability

- REST uses `/v1`. See [API setup](../apps/api/src/app.setup.ts) for validation and Swagger at `/docs`. Socket.IO carries scoped order, location, chat and alert events. Persist business changes before notifications.
- Check roles, ownership and admin permissions on the server. Deny unannotated admin routes by default. Return `403 NO_PERMISSION` for missing grants. Restrict changes to commission settings even inside general store edits.
- Rate-limit authentication and codes. Keep mobile credentials in secure storage. Web uses an in-memory access token and an HttpOnly refresh cookie. Rotate refresh tokens. Allow a 30-second retry while the replacement remains unused. Reset, disable, deletion or detected reuse invalidates existing sessions.
- Keep checkout reads and writes in one transaction. Serialize competing assignments and balance changes. Return conflicts for stale writes. Recover from a connection failure without discarding a valid stored session.
- Cache shared catalogue responses per process for 30 seconds by default. Compute customer-specific fees and voucher eligibility per request. Always revalidate at checkout.

### 13.1 Session and API reference

Access tokens last 15 minutes and refresh tokens 30 days. The dashboard requests cookie sessions with `X-Session: cookie`. Restrict the refresh cookie to `/v1/auth` with HttpOnly, SameSite Strict and Secure in production. Keep the dashboard and API on the same site and allow the dashboard origin explicitly. Clear cached account data on sign-out and ignore late responses from the prior session.

The following routes are relative to `/v1`. Consult each controller for request bodies and permission checks.

| Workflow | Routes and compatibility |
| --- | --- |
| [Authentication](../apps/api/src/modules/auth/auth.controller.ts) | `POST /auth/phone` checks the number. `GET /auth/providers` controls provider visibility |
| Checkout | `POST /me/checkout/quote` previews the bill. `POST /me/orders` places it. `POST /me/send` places a parcel request |
| [Support](../apps/api/src/modules/chat/chat.controller.ts) | `/me/support/chat` and `/admin/support/chats` serve threads. `support:message` updates the participant and `support:chat` updates authorized inboxes |
| [Order control](../apps/api/src/modules/orders/orders.controller.ts) | `POST /admin/orders/:id/status` sets any status. `GET /admin/orders/:id/drivers` lists on-shift drivers by distance and load. `POST /admin/orders/:id/driver` assigns one. `GET /admin/orders/:id/edit`, `POST /admin/orders/:id/preview` and `PATCH /admin/orders/:id` edit an order |
| [Distance table](../apps/api/src/modules/settings/settings.controller.ts) | `GET` and `PUT /admin/settings/delivery-tiers` read and replace the table. A bad row returns `400 DELIVERY_TIERS` naming it. `POST /admin/settings/delivery-tiers/stores` switches every store. Quotes and orders add `serviceFee` |
| [Order chat](../apps/api/src/modules/order-chat/order-chat.controller.ts) | `/me/orders/:id/chat` and `/driver/orders/:id/chat` read and post, with `/read` to mark the other side's messages read. Writing outside the open window returns `409 ORDER_CHAT_CLOSED`. `GET /admin/orders/:id/chat` is read-only. Live event `order:chat` reaches both participants |
| [Tickets](../apps/api/src/modules/support/support.controller.ts) | `POST /admin/tickets/:id/take` and `POST /admin/tickets/:id/done` record actions. Keep `PATCH /admin/tickets/:id` for older clients |
| [Ticket metrics](../apps/api/src/modules/reports/ticket-report.ts) | `GET /admin/reports/tickets?from=&to=` returns overview, bands, compliance and rows. `PUT /admin/reports/tickets/bands` audits changes |
| [مساعد وصّل](../apps/api/src/modules/bot/bot.controller.ts) | `POST /me/bot` with `messages`, `addressId` or `zoneId` and `lang` answers with `reply`, `stores`, `products`, `followUps` and `support`. With `Accept: application/x-ndjson` it streams `progress` lines, then `answer` or `error`. Refusals: `400 BOT_MESSAGES`, `503 BOT_OFF`, `429 BOT_DAILY_LIMIT` (with `limit`); `502 BOT_FAILED` is not counted |
| [مساعد وصّل settings](../apps/api/src/modules/bot/admin-bot.controller.ts) | `GET /admin/bot/settings` (`bot.read`) returns `enabled`, `dailyLimit`, `ready` and `today` (`questions`, `customers`); `PATCH` (`bot.settings`) takes `enabled` and/or `dailyLimit` (1–500) and is audited as `settings.bot` |
| [وصّلها](../apps/api/src/modules/game/game.controller.ts) | `GET /me/game` returns `enabled`, `today`, `map` (`size`, `stops`, `solution`; null while off) and `week` (`start`, `stamps`, `stampsNeeded`, `needsOrder`, `ordered`, `bag`). `POST /me/game/solve` takes `day`, `path` and `seconds` and stamps today (`400 GAME_PATH`, `409 GAME_DAY_OVER`). `POST /me/game/bag` returns `prize` and `game` (`409 GAME_BAG_LOCKED`, `409 GAME_BAG_TAKEN`). Off: `503 GAME_OFF`. `GET /game` (public) returns `enabled` for a guest's card |
| [وصّلها settings](../apps/api/src/modules/game/admin-game.controller.ts) | `GET /admin/game/settings` (`game.read`) returns `enabled`, `stampsNeeded`, `needsOrder`, `prizes` and `week` (`start`, `players`, `stamps`, `bags`, `points`, `wallet`); `PATCH` (`game.settings`) takes any of the four and is audited as `settings.game` |
| [Alerts](../apps/api/src/modules/alerts/alerts.controller.ts) | `GET /admin/alerts` pages newest first. `POST /admin/alerts/:id/read` and `POST /admin/alerts/read-all` affect only the caller. Live event `admin:alert` |

### 13.2 Operational safeguards

- A checkout transaction must use its own database connection for address and zone reads. A second connection per checkout previously exhausted the pool under concurrency. Keep the single-connection API test case.
- Share in-flight catalogue reads across identical requests. Separate zone, search and filter keys. A catalogue edit can take one cache interval to appear. Tests can disable caching with `CATALOG_CACHE_SECONDS=0`.
- [Nginx limits](../deploy/nginx-limits.sh) allow 8,192 connections per worker for live sockets. The [site configuration](../deploy/nginx-tawsela.conf) allows 300 API requests per second per address with a burst of 600, and 30 uploads per second with a burst of 60. Mobile carriers share addresses. Keep the tighter application limits on authentication and codes.
- Keep production database credentials and signing keys outside source control. Serialize deployments and retain the pre-migration backup until health checks pass.

## 14. Reports and app versions

[Reports](../apps/api/src/modules/reports) use inclusive Cairo dates, normally the last 30 days, up to 366 days. Choose the event that answers the question.

| Question | Count by |
| --- | --- |
| How many accounts were created? | Customer `users.created_at`. State whether disabled, deleted and review accounts are included. Admin-created customers can also appear |
| When was demand highest? | Placement time, including orders that later failed |
| What was delivered or earned? | Delivery time for revenue and courier trips. Use the recorded movement date for expenses and wallet activity |
| What was cancelled or rejected? | Time the order stopped. The rate uses orders that ended in the period |
| Who used each app build? | Latest recorded signed-in platform and build for each eligible account |

**Platform counts cannot establish downloads or the original signup device.** A signed-in call with valid `X-App-Platform` and `X-App-Build` updates the account when either changes, otherwise at most once every six hours. The versions report covers non-deleted customers, partners and drivers seen in the last 30 days. Guests and admins are excluded.

Use [customer activity](../packages/shared/src/activity-report.ts) for opens and orders. “Ordered” includes any placement regardless of outcome. In [customer reports](../packages/shared/src/customer-report.ts), “active after a week” requires an app open from day eight onward, counting signup as day one. Disabled customers can appear in reports but cannot receive outreach.

**Release gate.** The [version policy](../apps/api/src/modules/app-version/app-version.policy.ts) sets minimum and latest builds per platform. Below minimum, return `426 UPGRADE_REQUIRED` except for [health, version policy and crash reports](../apps/api/src/modules/app-version/app-version.middleware.ts). Older supported builds get a dismissible update prompt. Requests without a build remain compatible. Check the affected account count and store availability before raising the minimum. Never require a build users cannot obtain.

Check policy on launch and when returning to the foreground. A mandatory update takes precedence over the offline screen. Show the optional prompt once per newer build. Release the build first, update `latestBuild` in the API and deploy the policy. Keep `minBuild` at or below `latestBuild`. A policy change requires a deployment.

## 15. Scope

Wassal excludes SMS verification, card and external e-wallet payments, customer wallet top-ups, service fees, the lucky wheel, ride-hailing and dedicated tablet or desktop mobile layouts. Tracking excludes paid road routing, whole-shift monitoring, customer-to-driver chat and customer-facing driver photos, plates or vehicle details.

Themed product rails inside market pages and extra home-rail navigation remain open decisions. Keep them separate from the configurable home rails already supported.

### 15.1 Decision index

Older code and tests cite these original decision numbers. The linked sections contain the current rules.

| Decision | Current rule |
| --- | --- |
| #1 Verification | [Email codes and account recovery](#81-sign-up-and-sign-in) |
| #2 Payments, #3 delivery fees, #11 store payouts | [Cash, balances, distance and settlement](#87-checkout-and-payment) |
| #4 Customer points | [Independent earning and redemption rates](#816-points) |
| #5 Driver rules | [Weekly schedules, offer windows and consecutive skips](#10-driver) |
| #6 Hosting | [Production safeguards](#132-operational-safeguards) |
| #7 Push | [Expo notifications and marketing consent](#814-account-and-support) |
| #8 Identity | [Published app identifiers and build process](#51-identity-and-builds) |
| #9 Reference gaps | [Reference material](#16-reference-material) |
| #10 Lucky wheel | [Excluded scope](#15-scope) |

## 16. Reference material

- Use [phases.md](phases.md) for the original implementation sequence and owner decisions, [store-readiness.md](store-readiness.md) for review and release checks, and [the demo](../apps/demo) for the approved visual direction.
- The private Tawsilty captures are indexed locally in `.impeccable/phone/INDEX.md`. Lamha references live in `.impeccable/lamha/`. Consult only relevant captures. Keep them and the client chat export out of Git.
- For the earlier contract and dated change log through driver chat, run `git show 484c8f2:docs/project-contract.md`. That snapshot predates ticket ownership and reporting (§11) and includes retired flows. Use the current sections above for implementation.
