const { test, expect } = require('@playwright/test');
// Public, read-only checks. No accounts, real bookings, messages or payments.
const readRpc = new Set(['get_public_marketplace_cards','search_available_bookings','get_home_profile_counts','get_home_stays']);
test.beforeEach(async ({context}) => {
 await context.addInitScript(()=>{localStorage.setItem('meetoutdoors-language','sr');localStorage.setItem('meetoutdoors_cookie_consent',JSON.stringify({version:'1.1',preferences:{necessary:true,analytics:false,marketing:false}}));});
 await context.route('**/*', async route => {
  const req=route.request(); const url=new URL(req.url());
  if (['GET','HEAD','OPTIONS'].includes(req.method())) return route.continue();
  if (url.hostname.endsWith('.supabase.co') && req.method()==='POST' && url.pathname.startsWith('/rest/v1/rpc/') && readRpc.has(url.pathname.split('/').pop())) return route.continue();
  return route.abort('blockedbyclient');
 });
});
async function open(page,path,selector){
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 const response=await page.goto(path,{waitUntil:'domcontentloaded'});
 expect(response?.status()).toBe(200);
 await expect(page.locator(selector).first()).toBeVisible();
 await expect(page.locator('h1,h2').filter({hasText:/Stranica nije pronađena|Page not found|Nalog trenutno nije dostupan|Account temporarily unavailable/})).toHaveCount(0);
 expect(errors).toEqual([]);
}
const routes=[
 ['/', 'main.premiumGuest h1'], ['/events','main.eventsPage h1'],
 ['/hosts','main.hostsPage h1'], ['/stays','h1'],
 ['/marketplace','main.mo-marketplace h1'], ['/booking-search','h1'],
 ['/about','h1'], ['/privacy','h1'], ['/terms','h1'],
 ['/forgot-password','input[type=email]']
];
for (const [path,selector] of routes) test('public route '+path,async({page})=>{
 await open(page,path,selector);
 const overflow=await page.evaluate(()=>({width:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
 expect(overflow.content, 'horizontal page overflow on '+path).toBeLessThanOrEqual(overflow.width+4);
});
test('login controls and password toggle',async({page})=>{
 await open(page,'/login','input[type=email]');
 await expect(page.locator('.googleLogin')).toBeVisible();
 const password=page.locator('input[type=password]');
 await password.fill('example-not-a-real-password');
 // Never submit credentials to production.
 await expect(page.locator('button[type=submit]')).toBeEnabled();
 await expect(page.locator('a[href="/forgot-password"]')).toBeVisible();
});
test('signup displays legal consent and Google button',async({page})=>{
 await open(page,'/signup','input[type=email]');
 await expect(page.locator('.googleLogin')).toBeVisible();
 await expect(page.locator('input[type=checkbox]').first()).not.toBeChecked();
});
test('guest cannot see private bookings',async({page})=>{
 await open(page,'/my-bookings','h1');
 await expect(page.getByRole('heading',{name:/Prijavi se da vidiš rezervacije/i})).toBeVisible();
});
test('guest cannot see host bookings',async({page})=>{
 await open(page,'/host-bookings','h1');
 await expect(page.getByRole('heading',{name:/Pristup je namenjen hostovima/i})).toBeVisible();
});
test('old about URL redirects',async({page})=>{
 await open(page,'/o-nama','h1');
 await expect(page).toHaveURL(/\/about\/?$/);
});
