# Negarin Artist Android app

This is the independent Android-only native client. It is not the Next.js mobile web preview and does not include an iOS target.

## Local preview

Set the API origin to a reachable environment before starting Metro:

```sh
export EXPO_PUBLIC_API_BASE_URL="https://<your-api-origin>"
pnpm --filter @negarin/mobile start
```

The app restores an existing session from Android secure storage. The public OTP request/verify contracts and native sign-in form exist. The delivery adapter is deliberately unavailable, so end-user sign-in remains disabled until an approved provider and operational configuration are supplied.

## Validation

```sh
pnpm install --frozen-lockfile
pnpm --filter @negarin/mobile typecheck
pnpm --filter @negarin/mobile test
pnpm --filter @negarin/mobile build
```

The build command exports the Android JavaScript bundle. It does not create an APK/AAB.

A native Android Gradle build requires the owner-confirmed `NEGARIN_ANDROID_APPLICATION_ID`. Signing, distribution, and release are separate approval gates.

## Current live reads

- `GET /api/v1/identity/grants`
- `GET /api/v1/identity/context`
- `POST /api/v1/identity/context/select`
- `POST /api/v1/identity/session/revoke`
- `GET /api/v1/artist/products`
- `GET /api/v1/artist/orders?page=1&pageSize=20`
- `GET /api/v1/artist/orders/:id`
- `POST /api/v1/artist/orders/:id/preparation`
- `POST /api/v1/artist/orders/:id/shipment`

Order detail displays the API-pinned shipping address and status history. Preparation commands may advance only one server-defined state at a time. A shipment report is an artist statement with `carrierVerified: false`; it is not proof of carrier acceptance or customer delivery.

All business state and authorization remain owned by the NestJS API. The app displays no sample product/order data and does not calculate payment, settlement, shipment verification, or delivery outcomes.

## Native Artist product management

The Android product tab now opens an owned-product editor (Figma 840:155) and a create-draft action.
Commands use the existing NestJS API and do not introduce a second product model:

- `POST /api/v1/artist/products` creates an Artist-owned draft with an exact Toman decimal-string price.
- `GET /api/v1/artist/products/:id` re-reads authoritative product state.
- `PATCH /api/v1/artist/products/:id` updates only changed fields and sends the current product version.
- `PATCH /api/v1/artist/products/:id/inventory` uses the independent inventory revision.
- `POST /api/v1/artist/products/:id/submit` requests human review; it does not grant approval.
- `POST /api/v1/artist/products/:id/publish` is offered only for an approved product and still requires backend authorization.

The client keeps content locked during review and after publication, while the Artist retains the
backend-permitted authority to change the price. Price inputs normalize Persian/Arabic numerals
and validated thousands separators without floating-point calculations. Native inventory starts
only after an owned draft exists, and the independent inventory version is preserved.

Every acknowledged mutation is followed by a fresh product GET. Conflicts and uncertain acknowledgements
require reconciliation; if the GET fails, further commands are disabled. An uncertain *create*
is never automatically replayed, preventing accidental duplicate products.

Native image gallery uses Expo ImagePicker ~58.0.10 to select one actual image at a time, previews only private server-owned WebP images through 300-second signed reads, and uploads canonical JPEG base64 to the existing product-image endpoint. The client enforces the 5 MiB/8-image bounds, disables camera/microphone permissions, recovers Android pending picker results, and reconciles upload/gallery mutations with an authoritative product GET. Removing an image from the active gallery does not delete its immutable media record.
Full fidelity checks against Figma, Android emulator/device QA, and native APK/AAB generation are not
claimed in this slice. The app remains Android-only.

CI installs the FFmpeg/ffprobe 8.1 release line through the static setup action used by the repository's story-video normalization tests; this avoids relying on a mutable Ubuntu apt mirror during every run.

## Customer Android discovery build

Set `EXPO_PUBLIC_APP_ROLE=customer` for the native customer catalog (Figma 703:5) and product details (566:5). The independent preview application ID is `ir.negarin.customer.preview`; the unchanged Negarin logo uses the navy background. The customer APK workflow performs a clean native build. Browsing uses public backend catalog/image endpoints without a token, with real search, categories, availability, sorting and pagination. No demo products are inserted. Prices remain decimal strings.

The customer catalog is read-only. Native account now supports the existing OTP form, session restoration, explicit customer-grant selection, profile reads/versioned display-name changes, and server-side logout. Native cart now supports revision-checked add/change/remove with authoritative readback; orders support read-only paginated lists and snapshot details. Native address book supports account-scoped reads and revision-checked create, edit, delete and default selection. Native checkout address selection and read-only review are connected. Native reservation and recovery are connected through the existing order API and durable command journal. Published stories, public artist profiles and artist product lists are connected; native story video playback is connected; following, unsupported navigation and payment remain disabled. Product imagery comes from the API, not design samples. Full screenshot parity and physical-device QA are not claimed. The installed web fonts are converted from WOFF/WOFF2 into native TTF assets; licenses are bundled. API origin remains build-time configuration.

## Customer account boundary

Figma account 603:5 and account information 624:5 are adapted to the existing profile contract: display name is editable; phone is read-only; email and legal-company fields are not exposed without a supported backend contract. Profile updates use the current revision and require fresh server readback before success. Any failed or uncertain write requires an explicit reload before another edit. Customer context discovery never promotes an artist grant or creates a customer grant. Logout removes local credentials only after server revocation succeeds. OTP delivery remains unavailable by default; this change does not activate SMS or demo authentication. Full native visual/device QA remains pending.

## Native customer cart and order tracking

Cart (Figma 572:5) uses existing customer role/session authorization. Product details lead to a pending selection in the cart; after sign-in the user explicitly confirms adding it. No mutation runs automatically after login or remount. Writes are serialized, use the current cart revision, verify a fresh server read and block further writes after failures until explicit refresh. Quantity is bounded to 1–100 and unavailable products remain visible with removal controls. Prices and totals are validated as decimal strings.

Orders (596:5, 600:5) are read-only in this slice: server pagination, pinned item/address/amount snapshots, independent artist preparation, artist-reported shipment, customer receipt and issue/refund-review distinctions. No corporate-request timeline, invented order number, shipment price, carrier verification, payment, refund execution or delivered-state inference is added. Order reservation, cancellation and receipt/issue mutations remain follow-up work. Full screenshot parity and phone QA remain unverified.

## Native customer address book

Epic E4 / issue #9: account-scoped address management is the next prerequisite to checkout. The native app uses the existing GET/POST/PUT/DELETE customer-addresses API, CustomerAccess and the six fields in the established Customer address form. Commands bind to the current book version and verify the full acknowledged state and independent GET. Uncertain writes are not replayed; the form is cleared and a fresh list must be inspected. Default promotion remains server-owned. Localized phone/postal digits are normalized, postal leading zeros are preserved, and all values stay within server limits. No local persistence of address data, shipping verification, checkout, payment or order mutation is introduced. Device QA and Figma visual acceptance remain pending.

## Native checkout review (read-only)

Customer cart continues to shipping-address selection only when the server cart is eligible and has a positive contract-valid subtotal. The customer explicitly selects an owned address; managing addresses returns to a fresh checkout. Before showing review, the app independently re-reads both cart and address book and rejects any changes to revisions, lines, prices, stock or selected address. It uses exact decimal strings and displays only the product subtotal, not a fabricated shipping quote. No POST order, stock reservation, payment, or simulated receipt is performed. Native reservation requires a separate reviewed idempotency/recovery implementation. Six contract tests added. Native UI is an adaptation; Figma visual and device acceptance remain outstanding.

## Native reservation recovery foundation (not yet enabled in UI)

The account-scoped reservation journal uses existing Android SecureStore and an API-origin/customer-user-ID scoped key. It persists only the exact existing checkout command before dispatch, verifies the write, never stores a bearer token or address text, and blocks replacing a pending or corrupted command. Server-generated cryptographic keys avoid relying on an unavailable native crypto dependency. Explicit recovery checks the server without a new order POST; explicit dispatch/retry reuses the same persisted command and key. A successful order POST must also be bound to the exact persisted command by a second key/payload recovery lookup; the acknowledgement and recovered immutable snapshots must agree. A found order is reconciled against an independent detail GET before clearing; only the backend's revision-fenced obsolete result can otherwise clear a journal. Unresolved or failed responses remain pending. A same-process account lock serializes journal actions. Logout/navigation do not clear pending state. Android app data deletion/uninstall or storage loss is not covered; server cart revision/idempotency and order history remain authoritative. UI integration, recovery entry even with an empty cart, handling obsolete/unknown results, native QA and Figma acceptance remain follow-up gates; reservation button remains disabled. No payment or shipping policy changed.

## Native reservation UI

Connects the authenticated checkout review to explicit two-step prepare and dispatch through the durable reservation journal. Mount, navigation and relaunch only inspect the journal; no automatic order POST or retry. A separate recovery-only cart entry is available even with an empty/unavailable cart, and the checkout entry prioritizes pending commands before reading the cart or address book. No pending record means no dispatch controls in recovery-only mode. Unresolved/failed attempts retain the exact persisted command; users may explicitly check or resend only that command. Obsolete results return to cart for a new review. Verified receipts display the actual server order/payment state, identifier, merchandise subtotal and server expiry, with order history navigation. No real payment, shipping quote or new pricing policy. The app does not promise persistence after uninstall/device data loss. Native device and Figma QA remain pending.

## Native unpaid reservation cancellation

Customer order details expose a two-step explicit cancellation only for an unpaid reserved order. Before POST the adapter reads the exact owned order, checks immutable snapshots, payment state and the original confirmed revision. A reservation already released by the server is displayed without another POST. The existing version-bound cancel endpoint atomically releases inventory; a racing server expiry is shown as expiry, not cancellation. A terminal acknowledgement and independent detail read must agree before confirmation; failed or uncertain responses require a fresh GET, never automatic retry. A same-process order lock blocks simultaneous local cancellation. No placed-order cancellation, refund, payment, stock edit or new business policy is introduced. Device QA and Figma acceptance remain outstanding.

## Native customer shipment outcomes

Authenticated paid/placed order details now expose explicit receipt confirmation and initial issue reporting per Artist-reported shipment. Receipt and issue are independent from carrier verification, quality acceptance, payments, settlement or refund execution. The existing shipment customerVersion binds each mutation, not the order/preparation version. An open issue or refund-review resolution blocks receipt; a closed customer-follow-up issue permits receipt. After receipt, nonreceipt is unavailable; damaged, wrong and missing items remain reportable if no prior issue exists. Descriptions are trimmed and validated against the server's 1–2000 character and control-character rules. The adapter verifies the exact pre-read shipment, mutation acknowledgement, immutable dispatch and outcome identity, then an independent order-detail read before reporting success. No automatic replay; uncertain results require refresh. Nine adapter tests cover eligibility, command identity, normalization, stale/concurrent/aborted and ambiguous results. Device QA and Figma acceptance remain outstanding.

## Native customer favorites

Authenticated saved-products list is reachable from the account and public product detail. No guest/local fallback or automatic save on login. Explicit save/remove uses the existing account-scoped favorites API, maximum 100 items and confirmed revision. A pre-read and independent readback validate membership and savedAt identities while allowing public product prices and stock to change independently. Hidden products disclose no metadata and remain removable. Uncertain replies require refresh, with no automatic replay. Eight adapter tests. Real device and Figma QA remain outstanding.

## Native public stories and artist discovery

The stories tab reads published text narratives and public artist identity from existing unauthenticated catalog APIs, with bounded pagination and explicit unavailable/empty/error states. Story detail reads the exact story, validates signed image metadata and expiry using the existing image-read parser, and links only the related product actually projected by the backend. Artist detail reads the exact public profile and paginated product/story lists. No bearer token, sample content, private artist details, follower counts or verification badges are added. Native video playback is explicitly not supported in this slice: the app has no native video dependency and video IDs are displayed only as availability metadata. Nine adapter tests. Physical device QA and Figma acceptance remain outstanding.

## Native public story video playback

The existing story detail now supports an explicit foreground-only playback action using Expo Video. The dependency is resolved against the installed Expo SDK 58 bundledNativeModules compatibility manifest (~58.0.13); pnpm resolved 58.0.14 and generated the lockfile in an isolated CI run. Frozen install and the scoped Expo Video compatibility check passed (run 48597175280). The broader Expo check reported pre-existing recommendations for Expo, Expo Font, SecureStore and React Native upgrades; those are not silently changed in this slice.

The player requests only the current public story/video ID, without a bearer token. It validates normalized MP4 dimensions, duration, size, identity, HTTPS URL and 300-second expiry. The local lease starts before the request, so network delay does not extend it. No autoplay, background playback, picture-in-picture or persistent media cache is requested. Closing, leaving the view, backgrounding, player failure and lease expiry discard the playback view; an explicit new request is needed to continue. Previously issued storage URLs remain subject to the backend's existing expiry policy; this does not implement immediate storage URL revocation. Seven adapter tests cover invalid metadata, URL safety, delayed expiry, absent media and abort. Exact-head security/CI/APK builds, physical playback QA and Figma acceptance remain required.

## Native artist public storefront

Artist workspace now exposes the existing owned public-profile GET/PUT and explicit publication POST. The four editable fields are displayName, biography, craft and city; no private profile, growth, finance or identity settings are mixed in. Initial blank drafts are valid reads; text writes require all four normalized fields and existing backend limits. Saving changed text unpublishes the storefront; explicit separate confirmation is required for publish/unpublish. Unpublishing the profile hides the public artist store and associated stories under existing backend visibility rules; it does not change independent product publication. Commands bind to the authenticated artist ID, confirmed version and exact previous text, validate the acknowledgement and independently re-read before confirming success. Conflicts and ambiguous writes clear the editable snapshot and require explicit refresh; no automatic replay. Nine adapter tests. Native device and Figma QA remain outstanding.

## Remaining Android scope (inventory at PR #105 baseline)

Customer: catalog, account, addresses, cart, reservation/recovery, cancellation, orders, receipt/issues, favorites, public stories/artist profiles and video are code-connected on the stacked draft branches. Home/discovery composition and full Figma/device acceptance are not complete; following lacks an existing API contract; real OTP delivery and payment remain separately gated. Artist: dashboard, product management, inventory, gallery, orders, preparation/shipment, storefront editing, story text authoring and story-image management are connected in the stacked draft branches. Story-video authoring, related-product linking, service request intake/tracking, finance and growth read views remain to be implemented against existing contracts. No new business policies or production acceptance are implied by this inventory.

## Native artist story authoring

The Artist workspace now reads the owned story list and storefront status, edits title/body, creates a draft and explicitly publishes/unpublishes saved revisions. All text edits return the story to draft; existing image, video and related-product identities are preserved. Published story state and storefront publication remain independent. The app checks the active artist context, validates the exact previous snapshot, and verifies acknowledgement against an independent owned-list read. The new authenticated GET /api/v1/artist/stories/new-id returns a cryptographic UUID without creating content. For create, the UUID alone is persisted in SecureStore, scoped to API origin and verified Artist user ID, before version-zero PUT. Lost responses are reconciled on refresh; unresolved attempts can explicitly reuse only that UUID. Draft text is not persisted; the artist may re-enter it, and server state wins if the original command already committed. No automatic replay, local sample content or new publication policy. Recovery assumes intact secure storage; uninstall/data loss is not covered. Eleven mobile adapter tests and one HTTP test added. Video management and related-product selection remain next; device/Figma QA is pending.

## Native artist story images

The native Artist story editor now uploads one current image per story from the device gallery, previews it through the owner-only signed-read route, replaces it, and detaches it. Client input is restricted to JPEG/PNG/WebP image-picker assets and the existing 5 MiB base64 request limit; the server fully decodes, strips metadata and normalizes to private immutable WebP. The server-issued read URL is held in memory only, expires after the existing five-minute lease and is cleared when the app backgrounds. Upload and detach bind to the exact story version, verify the owner-scoped pre-read, validate the acknowledgement and independently read back the owned story. Ambiguous writes are reconciled by reading server state; no automatic replay. Media mutation increments the story revision and returns it to draft; re-publication remains a separate explicit action. Detaching removes the active image reference, not its retained historical object. Unsaved text blocks media mutation. Video authoring and related-product selection remain subsequent work; device/Figma QA is pending.

## Native artist story video management

The existing owned-story video POST/DELETE and private video-read endpoints are connected to the Artist story editor. Explicit selection and separate confirmation precede upload; only local picker file URIs are accepted. Input is bounded to 5 MiB before base64 reading, the declared/actual size and decoded length are checked, and available picker duration is checked against the existing 60-second limit. The server remains authoritative for media format, dimensions, duration, quotas and MP4 normalization. Expo FileSystem 58.0.13 was already in the locked Expo SDK dependency graph and is now referenced directly; no new resolved package or unrelated SDK upgrade is introduced. Mutations use verified owner, exact previous revision/snapshot and independent readback; video replacement/detach returns the story to draft, preserves unrelated fields and does not erase historical media. Unknown results require a fresh read and are never automatically replayed. The same foreground-only player now accepts an explicit owner-only lease loader; no public fallback, autoplay, persistent cache request, background playback or PiP. Seven added domain tests. Picker process-death recovery is intentionally not replayed; actual-device file selection/playback and Figma QA remain required. Linked-product selection remains next.

## Native artist story related products

The existing Artist-only GET /api/v1/artist/stories/eligible-products and PUT /api/v1/artist/stories/:id/product endpoints now connect to the Android story editor. Selection uses paginated authoritative published, nonarchived products of the active Artist, including out-of-stock products as allowed by the existing contract. Price and availability are display-only, exact server values. Before linking, the client re-reads the exact owned story snapshot and the chosen eligibility page; changed eligibility or displayed metadata requires fresh selection. Detach can clear an existing link even if that product is no longer eligible. Both mutations require explicit confirmation and exact story revision, preserve text and media, and return the story to draft. Acknowledgement and independent owned-story readback are verified; ambiguous results require refresh, never automatic replay. Server remains authoritative for eligibility and publication. Seven domain tests added. Native story text, image, video and related-product editing are now code-connected; device QA, Figma acceptance and full CI remain required. No pricing, payment or publication-policy change.

## Native artist service catalog and tracking

The Artist services tab now reads the active service catalog and the Artist's own paginated requests, using the existing authenticated catalog/list/detail endpoints and independently validating the selected request identity. Assignment state, execution state, partner-proposed schedule (UTC), progress and submission reports, staff review, and historical submitted-file metadata are displayed independently. Strict allowlisted response validation rejects staff-only/internal fields, invalid page shapes, inconsistent state and unsubmitted file metadata. Execution history permits revision gaps caused by hidden draft uploads; submitted file history is retained. Historical requests may have no catalog ID. Nine domain tests added. This is a read-only slice: no new request creation, payment, support-credit consumption, partner choice, scheduling or review command; no fabricated catalog entries. Request intake requires a separate durable idempotency/recovery design and actual file retrieval requires the existing private signed-read contract. Actual-device and Figma QA remain pending.

## Native artist service intake

The active catalog now supports explicit preparation and submission of Artist requests. Two additive authenticated nonmutating endpoints issue a cryptographic UUID (GET /api/v1/artist/service-requests/request-key) and recover the exact original command (POST /api/v1/artist/service-requests/recovery). Recovery is creator/account scoped, checks the immutable original event and returns unresolved or found; changed commands conflict. The existing POST create remains authoritative and idempotent. Before preparation, catalog detail is independently re-read. The exact description/service ID/key command is stored in SecureStore under verified origin and Artist identity, read back before dispatch and never automatically replayed. Recovery before dispatch and after acknowledgement binds the result to the original key, then independently verifies request detail before clearing the journal. If the command is unresolved, only explicit resubmission of that exact command is available. There is intentionally no unsafe abandon or new-key fallback; a deactivated service with no committed request may require operational resolution. SecureStore failure blocks submission; uninstall/data loss and actual-device capacity remain unverified. No commercial rules, payment, partner selection, credit consumption or Growth effect. Eight mobile tests and one HTTP/DB test added. Private deliverable file content reads, device/Figma QA remain subsequent work.

## Native private service deliverable preview

The Artist request detail now supports explicit in-app preview of submitted current and historical image/webp and normalized UTF8 text files using the existing Artist-only GET /api/v1/artist/service-assignments/:id/files/:fileId contract. Independently re-read the owned request and verify assignment, submitted-event lineage and every immutable file metadata field before using the five-minute signed URL. Require HTTPS outside explicit development, no URL credentials/fragments, no authorization header or cookies sent to storage, no redirect, and no-store request. Stream into an exact bounded buffer (5 MiB WebP / 1 MiB text), check response status, content type, declared/actual size, UTF8 round-trip and forbidden control characters or WebP signature. Content is rendered in-app, not exported, shared or intentionally persisted; cancel and clear preview on close, background, expiry and unmount. SHA-256 metadata is matched to the authoritative request; downloaded content SHA-256 is not independently recomputed in this slice. Native image decoder/cache behavior, real private storage and actual-device lifecycle QA remain unverified. No new backend endpoint, payment, credit or approval action. Nine domain tests added. Finance and Growth read views remain subsequent work.

## Native Artist domestic finance statements

The Artist dashboard links to read-only domestic finance positions through the existing authenticated GET /api/v1/artist/finance/orders and /:orderId endpoints. The screen displays exact Toman amounts, order line snapshots, approved refunds separately from recorded execution, remaining merchandise (null when inconsistent), zero commission, unknown shipping allocation, receipt status, settlement review status and authoritative holds. Page totals cover the current page only and are checked with BigInt arithmetic against its rows. The client validates the existing server projection without introducing a settlement formula or synthesizing values. Role/account and detail identity checks, strict field allowlists and abort-aware reads protect scope; no customer or staff private fields are displayed. No wallet, bank balance, payment initiation, refund execution, payout command, entitlement or new financial policy. The zero recorded execution fields are not evidence of external bank activity. Nine domain tests added; full CI, device and Figma QA pending. Growth read view remains subsequent work.

## Native Artist Growth center

The dashboard now links to the read-only Growth registry via GET /api/v1/artist/growth/levels. The active Artist identity is verified before reading. The native wire validator accepts exactly the existing ordered four-level taxonomy and purchasable=false, rejecting extra fields or altered labels/ordinals. The server remains the source of displayed values; the local expected vocabulary is validation only, not a fallback. No new dependency or backend contract. No personal level, score, threshold, progression, recommendation, history, purchase or mutation is synthesized. The UI explicitly explains why personal status is unavailable: GrowthRecord, transition ownership and promotion/demotion criteria remain outside the approved backend contract. Seven domain tests added. Exact-head CI, review, device and Figma QA pending. Native Artist functional binding to these currently available domains is implemented in the stacked draft branches; this is not full product completion, visual acceptance or release approval.
