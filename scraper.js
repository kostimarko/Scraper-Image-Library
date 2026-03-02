import puppeteer from "puppeteer";
import * as cheerio from "cheerio";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";
import "dotenv/config";

// ─── Config ───────────────────────────────────────────────────────────────────

const BASE_URL = process.env.BASE_URL;
const LOGIN_URL = process.env.LOGIN_URL;
const USERNAME = process.env.USERNAME;
const PASSWORD = process.env.PASSWORD;

const COOKIE_SELECTOR = process.env.COOKIE_SELECTOR || "button#accept-cookies";
const TITLE_SELECTOR = process.env.TITLE_SELECTOR || "h1";
const CATEGORY_SELECTOR = process.env.CATEGORY_SELECTOR || "div.category";
const DESCRIPTION_SELECTOR = process.env.DESCRIPTION_SELECTOR || "div.description";

const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || "100", 10);
const DELAY_MS = parseInt(process.env.DELAY_MS || "2000", 10);

const INPUT_CSV = join("input", "image-ids.csv");
const OUTPUT_DIR = "output";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function batchNumber(n) {
  return String(n).padStart(3, "0");
}

function extractCategory($, el) {
  // First: check for a data-category attribute anywhere on the element or its children
  const withDataAttr = $(el).find("[data-category]").first();
  if (withDataAttr.length) {
    return withDataAttr.attr("data-category").trim();
  }

  // Second: check the element itself for the attribute
  if ($(el).attr("data-category")) {
    return $(el).attr("data-category").trim();
  }

  // Third: fall back to text content of the category selector
  const categoryEl = $(CATEGORY_SELECTOR).first();
  if (categoryEl.length) {
    const text = categoryEl.text().trim();
    if (text) return text;
  }

  return "Uncategorized";
}

function extractMetadata(html) {
  const $ = cheerio.load(html);

  const title = $(TITLE_SELECTOR).first().text().trim() || "";

  // Category: data-category attr → configured selector text → "Uncategorized"
  let category = "Uncategorized";
  const root = $.root();
  category = extractCategory($, root);

  const description = $(DESCRIPTION_SELECTOR).first().text().trim() || "";

  return { title, category, description };
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

async function authenticate(page) {
  console.log("Navigating to site...");
  await page.goto(BASE_URL, { waitUntil: "networkidle2" });

  // Accept cookie banner if present
  try {
    await page.waitForSelector(COOKIE_SELECTOR, { timeout: 5000 });
    await page.click(COOKIE_SELECTOR);
    console.log("Cookie banner accepted.");
    await sleep(1000);
  } catch {
    console.log("No cookie banner found, continuing...");
  }

  // Navigate to login
  console.log("Logging in...");
  await page.goto(LOGIN_URL, { waitUntil: "networkidle2" });

  // Fill credentials — selectors are common patterns; adjust if needed
  await page.waitForSelector('input[type="text"], input[name="username"], input[name="email"]');
  const usernameField = await page.$('input[name="username"]') ||
    await page.$('input[name="email"]') ||
    await page.$('input[type="text"]');
  const passwordField = await page.$('input[type="password"]');

  if (!usernameField || !passwordField) {
    throw new Error("Could not find login form fields. Check the LOGIN_URL and selector assumptions.");
  }

  await usernameField.type(USERNAME);
  await passwordField.type(PASSWORD);
  await passwordField.press("Enter");

  await page.waitForNavigation({ waitUntil: "networkidle2" });
  console.log("Logged in. Current URL:", page.url());
}

// ─── Scraper ──────────────────────────────────────────────────────────────────

async function scrapeBatch(page, ids, batchIndex) {
  const rows = [];

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const url = `${BASE_URL}/images/${id}.jpg`;

    try {
      await page.goto(url, { waitUntil: "networkidle2", timeout: 30000 });
      const html = await page.content();
      const { title, category, description } = extractMetadata(html);

      rows.push({ id, title, category, description, url });

      const globalIndex = batchIndex * BATCH_SIZE + i + 1;
      if (globalIndex % 10 === 0) {
        console.log(`  [${globalIndex}] ${id} → ${category} / ${title}`);
      }
    } catch (err) {
      console.error(`  ERROR on ${id}: ${err.message}`);
      rows.push({ id, title: "", category: "", description: "", url, error: err.message });
    }

    // Rate-limit delay (skip after last item in batch)
    if (i < ids.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  return rows;
}

function writeBatchCSV(rows, batchIndex) {
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const filename = join(OUTPUT_DIR, `batch-${batchNumber(batchIndex + 1)}.csv`);
  const csv = stringify(rows, {
    header: true,
    columns: ["id", "title", "category", "description", "url", "error"],
  });
  writeFileSync(filename, csv, "utf8");
  console.log(`Saved ${rows.length} rows → ${filename}`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  // Load image IDs
  const raw = readFileSync(INPUT_CSV, "utf8");
  const records = parse(raw, { columns: true, skip_empty_lines: true });
  const ids = records.map((r) => r.id.trim()).filter(Boolean);
  console.log(`Loaded ${ids.length} image IDs from ${INPUT_CSV}`);

  // Split into batches
  const batches = [];
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    batches.push(ids.slice(i, i + BATCH_SIZE));
  }
  console.log(`Processing ${batches.length} batches of up to ${BATCH_SIZE}`);

  const browser = await puppeteer.launch({ headless: false });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  try {
    await authenticate(page);

    for (let b = 0; b < batches.length; b++) {
      console.log(`\nBatch ${b + 1} / ${batches.length} (${batches[b].length} images)`);
      const rows = await scrapeBatch(page, batches[b], b);
      writeBatchCSV(rows, b);
    }

    console.log("\nDone. All batches saved to output/");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
