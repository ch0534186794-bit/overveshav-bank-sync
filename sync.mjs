// Pulls your own bank and credit-card transactions with israeli-bank-scrapers and sends them to
// עובר ושב. Runs in your own GitHub account; your bank passwords stay in your repository's secrets
// and are never sent to עובר ושב. Only the transactions are sent, with your personal sync key.
import { createScraper } from "israeli-bank-scrapers";

const site = process.env.OVERVESHAV_URL || "https://overveshav.com";
const key = process.env.OVERVESHAV_KEY;
const daysBack = Number(process.env.DAYS_BACK || 45);

if (!key) {
  console.error("Missing OVERVESHAV_KEY secret (the personal key from the settings page).");
  process.exit(1);
}

let accounts;
try {
  accounts = JSON.parse(process.env.BANK_ACCOUNTS || "[]");
} catch {
  console.error("BANK_ACCOUNTS is not valid JSON. Check the example in the instructions.");
  process.exit(1);
}
if (!Array.isArray(accounts) || accounts.length === 0) {
  console.error("BANK_ACCOUNTS is empty. Add at least one bank or card.");
  process.exit(1);
}

const startDate = new Date(Date.now() - daysBack * 86_400_000);
const results = [];
let failed = 0;

for (const account of accounts) {
  const companyId = account.companyId;
  try {
    const scraper = createScraper({
      companyId,
      startDate,
      combineInstallments: false,
      showBrowser: false,
      // GitHub's Linux machines need these for Chrome to start.
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
      defaultTimeout: 60_000,
    });
    const result = await scraper.scrape(account.credentials);
    if (!result.success) {
      // Never print the credentials, only what went wrong.
      console.error(`${companyId}: failed (${result.errorType})`);
      failed++;
      continue;
    }
    for (const acc of result.accounts ?? []) {
      // Only the last 4 digits of the account number are sent.
      results.push({ companyId, accountNumber: String(acc.accountNumber ?? "").slice(-4), txns: acc.txns });
    }
    const count = (result.accounts ?? []).reduce((sum, acc) => sum + acc.txns.length, 0);
    console.log(`${companyId}: ${count} transactions`);
  } catch (error) {
    console.error(`${companyId}: failed (${error instanceof Error ? error.message.split("\n")[0] : "error"})`);
    failed++;
  }
}

if (results.length) {
  const response = await fetch(`${site}/api/bank-sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ accounts: results }),
  });
  const body = await response.text();
  if (!response.ok) {
    console.error(`עובר ושב answered ${response.status}: ${body.slice(0, 200)}`);
    process.exit(1);
  }
  console.log(`עובר ושב: ${body}`);
}

if (failed) process.exitCode = 1;
