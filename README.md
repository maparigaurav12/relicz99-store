# Relicz99 store

Static website for GitHub Pages. Orders go to WhatsApp (+91 70570 59903). There is a bag, but no online payment. The bag, saved jerseys and codes live in each visitor's own browser. Sign-in, profiles, orders and reviews are built but switched off until you follow [Turn on sign-in](#turn-on-sign-in). They need the small server in `server/`.

## Change jerseys, prices or stock

1. Edit `data/products.json`. Put new photos in `jersey imags/`. For the studio look, also save a cut-out with a transparent background as `jersey imags/cutouts/<slug>.webp`. Without one, the photo shows with its own background.
2. Run `npm install` once, then `npm run build` after each change. This needs Node 20 or newer.
3. Run `npm start` and open the address it prints to check the site.
4. Commit everything, including the generated pages, and push to `main`.

Don't edit `index.html` or the pages in `jerseys/`, `football/`, `cricket/`, `formula-1/`, `account/` and `help/` by hand. The build overwrites them.

### Product fields

| Field | What it does |
| --- | --- |
| `id` | Unique number. Higher numbers count as newer in the "Newest added" sort. |
| `slug` | Page address, such as `arsenal-away-26-27`. Don't change it after publishing, or shared links break. |
| `name`, `team`, `category` | Required. The category must exist in `data/store.json`. |
| `season`, `kit`, `colour` | Optional. `season` goes in the WhatsApp message. `kit` and `colour` are filters. Cricket uses `kit` for the format: Test, T20 or ODI. A season filter appears once there is more than one season. The team filter gets its own search box from six teams up; it also understands the names in `teamAliases`. |
| `version` | Optional. Uses `version` from `data/store.json` (Player Version) when missing. Shown on cards and pages, and sent in the WhatsApp message. Use `Fan Version` for a fan jersey, or `""` to show no version. |
| `price` | Optional. Uses `defaultPrice` from `data/store.json` when missing. |
| `compareAtPrice` | Optional original price. Shows a strike-through and the discount. |
| `images` | List of photos. The first is the main one; the second appears on hover. |
| `look` | What the shirt looks like. Used on the page and in Google results. |
| `description`, `material` | Optional extra details. |
| `soldOut` | `true` marks the jersey sold out and swaps ordering for a "Notify me when available" request on WhatsApp. |
| `soldOutSizes` | List such as `["S", "XL"]`. Those sizes can't be picked. A size filter appears once any stock is marked. |
| `stockStatus` | Optional: `in_stock`, `low_stock` or `out_of_stock` for the whole jersey. Leave it out if you don't know. No label is shown then. |
| `stockBySize` | Optional, per size: `{"S": "out_of_stock", "M": "low_stock"}`. Only use `low_stock` when it's true. |

### Store settings: `data/store.json`

- `siteUrl`: change this if you move to your own domain, then rebuild. Page links, the sitemap and WhatsApp messages use it.
- `policies.delivery`, `policies.returns`, `policies.payment`: empty now. Text added here replaces the "ask us on WhatsApp" wording.
- `sizeChart`: empty now. Example: `{"columns": ["Size", "Chest (cm)", "Length (cm)"], "rows": [["S", "…", "…"]]}`.
- `hero` (five jerseys), `versionPhoto`, `categories[].cover`: product ids used for the big homepage photos. `categories[].banner` is the jersey at the top of a listing page.

### Promo and creator codes: `data/coupons.json`

The three examples (`WELCOME5`, `DOUBLE100`, `CREATOR10`) are switched off, so the live store offers no discount. To start one, check its values, set `enabled` to `true`, then rebuild and publish.

| Field | What it does |
| --- | --- |
| `code` | 2 to 24 capital letters, numbers, `-` or `_`. Shoppers can type it in any case. |
| `type`, `value` | `"percent"` with 5 for 5% off, or `"fixed"` with 100 for ₹100 off. |
| `minCartValue` | Smallest total, counting only the jerseys the code covers. |
| `categories`, `productIds` | Limit the code, such as `["Football"]` or `[7, 12]`. |
| `startsAt`, `expiresAt` | Dates such as `"2027-01-31"`, counted in Indian time. The code works through the whole of the last day. |
| `firstOrderOnly`, `singleUsePerCustomer`, `maxUses` | **The website can't check these.** The shopper sees that you'll confirm it, and you check it on WhatsApp. |
| `stackable` | `true` lets the code be used with other stackable codes. Off when missing. |
| `creatorCode` | `true`, or the creator's name. Adds a Creator Code line to the order. With `value` 0, the code only credits the creator. |
| `enabled` | `true` or `false`. |

Switched-on codes are published in `assets/coupons.json`, where anyone can read them. A shopper can also edit the WhatsApp message, so check the discount before you confirm an order.

### Links that credit someone

- `?ref=ASHA10` adds a Referral Code line to that visitor's orders for 30 days. It doesn't take anything off the price.
- `?creator=GOALGOA` does the same with a Creator Code line.
- `?code=WELCOME5` puts a switched-on code in the visitor's bag.

They work on any page. The website doesn't count visits or orders from them.

### Live catalogue from EXEQRA: `exeqra` in `data/store.json`

`baseUrl` must be set: the shop reads its catalogue from EXEQRA, so without it search, the bag, saved jerseys and the jersey lists can’t load.

| Field | What it does |
| --- | --- |
| `baseUrl` | The EXEQRA server, such as `https://api.example.com`. Must be `https`. Read only from this file, never from the page address. |
| `viewToken` | Sent as `x-exeqra-view-token`. **Anyone can read it in the published page.** Leave it empty and use public views. If the views need a token, put a proxy in front that adds it. |
| `views` | The public view names. |

- The server must allow requests from this site's address (CORS): methods `POST` and `OPTIONS`, headers `Content-Type`, `If-None-Match` and `x-exeqra-view-token`, with `ETag` exposed.
- The shop reads its jerseys only from EXEQRA: names, descriptions, prices, sizes, stock, photos, categories and collections. There is no local catalogue file in the browser. `data/products.json` is only used by the build, to make the static pages that search engines and link previews see, and to know which jerseys have a page.
- A jersey only in EXEQRA appears in lists with a WhatsApp link, but has no page until you add it to `data/products.json` and rebuild. A jersey missing from EXEQRA is no longer shown once the page loads.
- `collections/?slug=…` shows a running collection.
- If EXEQRA is slow or down, jersey lists show a "couldn’t load" message with a Try again button, and search, bag and saved jerseys say they couldn’t load. Nothing falls back to an older copy. Search engines and link previews always see the built pages, so keep `data/products.json` up to date.

### Account page

`account/` explains the wallet and referral rewards as "opening soon" and shows what the visitor's own browser has saved. With sign-in on, it also has sign-in, My profile and My orders, and jersey pages get "Write a review". Wallet balances, referral payouts and reminders aren't built.

## Turn on sign-in

While `auth.apiBaseUrl` or `auth.firebase.apiKey` in `data/store.json` is empty, the site loads nothing from Firebase and calls no server.

1. **Firebase console.** Create a project and add a web app. Under Authentication, open Sign-in method and turn on Google, Email/Password with "Email link (passwordless sign-in)", and Phone.
   - In Authentication, Settings, Authorized domains, add `maparigaurav12.github.io` (and your own domain if you move).
   - Phone codes need the paid Blaze plan. In Settings, SMS region policy, allow India: new projects allow no countries.
   - The free Spark plan sends only 5 sign-in emails a day. Blaze raises that to 25,000.
2. **EXEQRA.** Create the collections listed in `server/README.md`. Keep `users` and `orders` private: never attach a public view to them.
3. **Server.** Host `server/` at an https address and give it the settings in `server/.env.example`. See `server/README.md`.
4. **Site.** Fill in `auth` in `data/store.json`, then run `npm run build` and publish:

   ```json
   "auth": {
     "provider": "firebase",
     "apiBaseUrl": "https://api.example.com",
     "firebase": { "apiKey": "…", "authDomain": "your-project.firebaseapp.com", "projectId": "your-project", "appId": "…" }
   }
   ```

   `apiBaseUrl` has no `/api` at the end. These four Firebase values are meant to be public. The EXEQRA token is not: it belongs only in the server's settings.

## Code

- `tools/images.mjs` makes web-sized photos. It puts each cut-out on one 4:5 canvas at one scale with one shadow. Originals are never changed, and the zoom view shows them.
- `css/style.css` starts with the colour, type and spacing values. Use those instead of one-off numbers.
- `tools/build.mjs` writes the pages, sitemap and search index.
- `js/shared.js` holds the order form, the WhatsApp messages and search. The build and the browser both use it.
- `js/script.js` runs on every page, `js/listing.js` on listing pages and `js/account.js` on the account page.
- `js/cart.js` is the bag, `js/wishlist.js` saved and recently viewed jerseys, `js/coupons.js` the discount rules, `js/attribution.js` the referral and creator links, and `js/ui.js` browser storage and shared helpers.
- `js/exeqra.js` asks EXEQRA's public views and turns the answers into the shop's shapes, `js/live.js` puts them on the page, and `js/collection.js` runs the collection page.
- `js/auth.js` handles Firebase and calls to our server, `js/member.js` runs sign-in, My profile and My orders, and `js/review.js` the review form. They load only when sign-in is on.
- `server/` is the server for signed-in shoppers. Test it with `cd server && npm test`.
- The font is Archivo, under the SIL Open Font License (`assets/fonts/OFL.txt`).
