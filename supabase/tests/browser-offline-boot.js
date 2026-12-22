const { chromium } = require('playwright'); const B = 'http://localhost:3300';
(async () => {
  const br = await chromium.launch(); const c = await br.newContext(); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/'); await p.fill('input[placeholder="Email"]', 'ann@example.org'); await p.fill('input[placeholder^="Password"]', 'password123'); await p.click('button:has-text("Sign in")'); await p.waitForSelector('.shell');
  await p.waitForTimeout(4000); // let the service worker and caches settle
  await c.setOffline(true); await p.reload(); await p.waitForTimeout(3000);
  console.log('offline boot shell:', await p.locator('.shell').count(), '| login shown:', await p.locator('input[placeholder="Email"]').count());
  await p.click('text=Sunday').catch(() => {}); await p.waitForTimeout(800);
  console.log('service opens offline:', await p.locator('.item', { hasText: 'Sermon' }).count());
  await p.click('.seg >> text=Scripture').catch(() => {}); await p.fill('input[placeholder^="Look up"]', 'John 3:16').catch(() => {}); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
  console.log('scripture offline:', JSON.stringify((await p.locator('.vprev').first().innerText().catch(() => 'none')).slice(0, 50)));
  console.log(errs); await br.close();
})();
