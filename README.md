# MC Scraper — Image Library

Scrapes image metadata (title, category, description) from a login-protected web portal and outputs a sorted CSV ready for InDesign's data merge. Built to turn a 6,000-image portal with no search into a browsable PDF catalog.

## How it works

1. **`scraper.js`** — Opens a real browser with Puppeteer, accepts the cookie banner, logs in, then visits each image's detail page (`/images/[ID].jpg`). Cheerio parses the HTML to extract metadata. Results are saved in batches of 100 so a crash mid-run doesn't lose everything.

2. **`combine.js`** — Merges all the batch CSVs into one file sorted by category, then title. InDesign's data merge populates in CSV order, so sorting here means the final PDF has all "People" images together, all "Restaurants" together, etc.

## Setup

**1. Install dependencies**
```bash
npm install
```

**2. Configure environment**
```bash
cp .env.example .env
```

Open `.env` and fill in your site URL, credentials, and CSS selectors. The selectors need to match the actual HTML of your target site — inspect a few detail pages to find the right ones.

```env
BASE_URL=https://example.com
LOGIN_URL=https://example.com/login
USERNAME=your_username
PASSWORD=your_password

COOKIE_SELECTOR=button#accept-cookies
TITLE_SELECTOR=h1.image-title
CATEGORY_SELECTOR=div.category
DESCRIPTION_SELECTOR=div.description

BATCH_SIZE=100
DELAY_MS=2000
```

**3. Add your image IDs**

Replace `input/image-ids.csv` with your real list. The only required column is `id`:

```csv
id
fhdyskein87
abcxyz123
mnopqr456
```

## Usage

**Run the scraper**
```bash
npm run scrape
```

A browser window opens so you can watch it work. Progress is logged every 10 images. Batch CSVs are written to `output/` as it goes — if the run crashes, you only lose the current batch of 100.

**Combine and sort**
```bash
npm run combine
```

Reads all `output/batch-*.csv` files, merges them, sorts by category → title, and writes `output/combined-sorted.csv`. Also prints a category breakdown to the console.

## Output

| File | Description |
|---|---|
| `output/batch-001.csv` … | Raw scraped data, one file per 100 images |
| `output/combined-sorted.csv` | All rows merged and sorted by category |

Each row contains: `id`, `title`, `category`, `description`, `url`, `error`.

## Category extraction logic

Some portals are inconsistent with how they store category data. The scraper checks in order:

1. `data-category` attribute on any element
2. Text content of `CATEGORY_SELECTOR`
3. Falls back to `"Uncategorized"`

## Tips

- **Test first.** Run on 20 IDs before the full set to verify your selectors are right. A 6-hour run with the wrong selector wastes a lot of time.
- **Tune `DELAY_MS`.** 2000ms keeps you under the radar on most sites. Lower it only if you're sure there's no rate limiting.
- **Headless mode.** Set `headless: true` in `scraper.js` once auth is working reliably, to speed up the run.
- **InDesign data merge.** The combined CSV maps directly to InDesign's data merge fields. Add an invisible linked box over each image thumbnail in your template and point it to the `url` field for clickable download links.
