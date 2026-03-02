import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { readFileSync, writeFileSync, readdirSync } from "fs";
import { join } from "path";

// ─── Config ───────────────────────────────────────────────────────────────────

const OUTPUT_DIR = "output";
const COMBINED_FILE = join(OUTPUT_DIR, "combined-sorted.csv");

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  // Find all batch CSV files
  const files = readdirSync(OUTPUT_DIR)
    .filter((f) => f.startsWith("batch-") && f.endsWith(".csv"))
    .sort(); // alphabetical = batch-001, batch-002, etc.

  if (files.length === 0) {
    console.error("No batch CSV files found in output/. Run scraper.js first.");
    process.exit(1);
  }

  console.log(`Found ${files.length} batch file(s). Combining...`);

  // Parse and concatenate all rows
  const allRows = [];
  for (const file of files) {
    const raw = readFileSync(join(OUTPUT_DIR, file), "utf8");
    const rows = parse(raw, { columns: true, skip_empty_lines: true });
    allRows.push(...rows);
    console.log(`  ${file}: ${rows.length} rows`);
  }

  console.log(`Total rows: ${allRows.length}`);

  // Sort by category (asc), then title (asc) — keeps InDesign data merge grouped
  allRows.sort((a, b) => {
    const catA = (a.category || "Uncategorized").toLowerCase();
    const catB = (b.category || "Uncategorized").toLowerCase();
    if (catA < catB) return -1;
    if (catA > catB) return 1;

    const titleA = (a.title || "").toLowerCase();
    const titleB = (b.title || "").toLowerCase();
    if (titleA < titleB) return -1;
    if (titleA > titleB) return 1;
    return 0;
  });

  // Write combined CSV
  const csv = stringify(allRows, {
    header: true,
    columns: ["id", "title", "category", "description", "url", "error"],
  });
  writeFileSync(COMBINED_FILE, csv, "utf8");

  // Print category summary
  const categoryCounts = allRows.reduce((acc, row) => {
    const cat = row.category || "Uncategorized";
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});

  console.log("\nCategory breakdown:");
  Object.entries(categoryCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([cat, count]) => console.log(`  ${cat}: ${count}`));

  console.log(`\nSaved → ${COMBINED_FILE}`);
}

main();
