# Relicz99 store

Static website for GitHub Pages. Orders go to WhatsApp (+91 70570 59903). There is no cart, checkout or server.

## Change jerseys, prices or stock

1. Edit `data/products.json`. Put new photos in `jersey imags/`. For the studio look, also save a cut-out with a transparent background as `jersey imags/cutouts/<slug>.webp`. Without one, the photo shows with its own background.
2. Run `npm install` once, then `npm run build` after each change. This needs Node 20 or newer.
3. Run `npm start` and open the address it prints to check the site.
4. Commit everything, including the generated pages, and push to `main`.

Don't edit `index.html` or the pages in `jerseys/`, `football/`, `cricket/`, `formula-1/` and `help/` by hand. The build overwrites them.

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
| `soldOut` | `true` marks the jersey sold out and swaps ordering for a restock question. |
| `soldOutSizes` | List such as `["S", "XL"]`. Those sizes can't be picked. A size filter appears once any stock is marked. |

### Store settings: `data/store.json`

- `siteUrl`: change this if you move to your own domain, then rebuild. Page links, the sitemap and WhatsApp messages use it.
- `policies.delivery`, `policies.returns`, `policies.payment`: empty now. Text added here replaces the "ask us on WhatsApp" wording.
- `sizeChart`: empty now. Example: `{"columns": ["Size", "Chest (cm)", "Length (cm)"], "rows": [["S", "…", "…"]]}`.
- `hero` (five jerseys), `versionPhoto`, `categories[].cover`: product ids used for the big homepage photos. `categories[].banner` is the jersey at the top of a listing page.

## Code

- `tools/images.mjs` makes web-sized photos. It puts each cut-out on one 4:5 canvas at one scale with one shadow. Originals are never changed, and the zoom view shows them.
- `css/style.css` starts with the colour, type and spacing values. Use those instead of one-off numbers.
- `tools/build.mjs` writes the pages, sitemap and search index.
- `js/shared.js` holds the order form, the WhatsApp message and search. The build and the browser both use it.
- `js/script.js` runs on every page and `js/listing.js` runs on listing pages.
- The font is Archivo, under the SIL Open Font License (`assets/fonts/OFL.txt`).
