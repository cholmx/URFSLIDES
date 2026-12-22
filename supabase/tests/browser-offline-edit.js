const { chromium } = require('playwright'); const B = 'http://localhost:3300';
(async () => {
  const br = await chromium.launch(); const c = await br.newContext(); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/'); await p.fill('input[placeholder="Email"]', 'ann@example.org'); await p.fill('input[placeholder^="Password"]', 'password123'); await p.click('button:has-text("Sign in")'); await p.waitForSelector('.shell');
  await p.waitForTimeout(3500); await p.click('text=Sunday'); await p.waitForTimeout(800);
  await c.setOffline(true); await p.waitForTimeout(800);
  await p.locator('.item', { hasText: 'Sermon' }).first().click(); await p.click('button.btn.small:has-text("Scripture")'); await p.locator('dialog input[type=text]').first().fill('Psalm 23:1'); await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Add to service' }).click(); await p.waitForTimeout(2500);
  console.log('slides offline:', await p.locator('.slide').count(), '| status:', JSON.stringify((await p.locator('#status, .status, .savestate').allInnerTexts()).join('|').slice(0, 80)));
  await c.setOffline(false); await p.waitForTimeout(9000);
  const v = await (await fetch(B + '/rest/v1/rpc/x').catch(() => null)); void v;
  await p.reload(); await p.waitForSelector('.shell'); await p.waitForTimeout(1500); await p.click('text=Sunday'); await p.waitForTimeout(800); await p.locator('.item', { hasText: 'Sermon' }).first().click();
  console.log('slides after reconnect+reload:', await p.locator('.slide').count());
  console.log(errs); await br.close();
})();
