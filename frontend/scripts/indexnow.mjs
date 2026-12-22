/**
 * Tells Bing, Yandex and other IndexNow search engines (which also feed Copilot
 * and ChatGPT search) which pages changed. Google doesn't use IndexNow; it reads
 * the sitemap.
 *
 *   node scripts/indexnow.mjs              pages changed in the last 3 days
 *   node scripts/indexnow.mjs --all        every page in the sitemap
 *   node scripts/indexnow.mjs --dry-run    only print them
 *
 * With WAIT_FOR_COMMIT set, it first waits until that version is live.
 * The key isn't a secret: search engines read it from public/<key>.txt to check
 * that the request comes from the owner of the site.
 */
const SITE = (process.env.SITE_URL || "https://all-in-one-converter.devprithwiraj.in").replace(/\/$/, "");
const KEY = "ec75819c5ca18af69eb01525c9baaea8";
const DAYS = 3;
const flags = new Set(process.argv.slice(2));

async function get(path) {
  // A free server can need a minute to wake up.
  const res = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.text();
}

const commit = process.env.WAIT_FOR_COMMIT;
if (commit) {
  const deadline = Date.now() + 25 * 60_000;
  for (;;) {
    const live = await get("/healthz").then((t) => JSON.parse(t).commit, () => null);
    if (live === commit) break;
    if (Date.now() > deadline) {
      console.log(`Version ${commit.slice(0, 7)} isn't live yet. Run this workflow again after the deployment.`);
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 30_000));
  }
}

const since = Date.now() - DAYS * 86_400_000;
const urls = [...(await get("/sitemap.xml")).matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)]
  .filter(([, , changed]) => flags.has("--all") || (changed && Date.parse(changed) >= since))
  .map(([, url]) => url);

console.log(`${urls.length} page(s) to submit for ${SITE}`);
if (flags.has("--dry-run")) console.log(urls.join("\n"));
else if (urls.length) {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: urls }),
  });
  console.log(`IndexNow answered ${res.status} ${res.statusText}`);
  // 200 and 202 both mean "received" (202: the key is still being checked).
  if (!res.ok) process.exit(1);
}
