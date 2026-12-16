const {test,expect}=require('@playwright/test');
const readRpc=new Set(['get_public_marketplace_cards','search_available_bookings']);
test.beforeEach(async({context})=>{
 await context.addInitScript(()=>{if(!localStorage.getItem('meetoutdoors-language'))localStorage.setItem('meetoutdoors-language','sr')});
 await context.route('**/*',async route=>{
  const req=route.request(), url=new URL(req.url());
  if(['GET','HEAD','OPTIONS'].includes(req.method()))return route.continue();
  if(url.hostname.endsWith('.supabase.co')&&req.method()==='POST'&&url.pathname.startsWith('/rest/v1/rpc/')&&readRpc.has(url.pathname.split('/').pop()))return route.continue();
  return route.abort('blockedbyclient');
 });
});
async function open(page,path,selector){
 const r=await page.goto(path,{waitUntil:'domcontentloaded'});expect(r.status()).toBe(200);
 await expect(page.locator(selector).first()).toBeVisible();
 const reject=page.getByRole('button',{name:'Odbij neobavezne',exact:true});
 if(await reject.isVisible())await reject.click();
}
test('login password visibility and navigation',async({page})=>{
 await open(page,'/login','.moLogin form');
 await page.locator('input[type=password]').fill('QA-only-password');
 await page.locator('.eyeButton').click();
 await expect(page.locator('input[autocomplete=current-password]')).toHaveAttribute('type','text');
 await page.locator('.eyeButton').click();
 await expect(page.locator('input[autocomplete=current-password]')).toHaveAttribute('type','password');
 await page.locator('a[href="/forgot-password"]').click();
 await expect(page).toHaveURL(/\/forgot-password$/);
});
test('login bad credentials and retry using mocked response',async({page})=>{
 let calls=0;
 await page.route('**/auth/v1/token?*',async r=>{
  if(r.request().method()!=='POST')return r.fallback();
  calls++;await r.fulfill({status:400,json:{code:'invalid_credentials',msg:'Invalid login credentials',error_description:'Invalid login credentials'},headers:{'access-control-allow-origin':'*'}});
 });
 await open(page,'/login','.moLogin form');
 await page.locator('input[type=email]').fill('qa@example.invalid');
 await page.locator('input[type=password]').fill('QA-only-password');
 await page.locator('.moLogin button[type=submit]').click();
 await expect(page.getByRole('alert')).toContainText(/nisu ispravni/i);
 await expect(page.locator('.moLogin button[type=submit]')).toBeEnabled();
 expect(calls).toBe(1);
});
test('booking search recovers from simulated service outage',async({page})=>{
 let calls=0;
 await page.route('**/rest/v1/rpc/search_available_bookings',async r=>{
  if(r.request().method()!=='POST')return r.fallback();
  calls++;await r.fulfill(calls===1?{status:503,json:{message:'QA service unavailable'},headers:{'access-control-allow-origin':'*'}}:{status:200,json:{items:[],next_cursor:null},headers:{'access-control-allow-origin':'*'}});
 });
 await open(page,'/booking-search','.mo-bs-form');
 await page.locator('.mo-bs-primary').click();
 await expect(page.locator('.mo-bs-error')).toBeVisible();
 await expect(page.locator('.mo-bs-primary')).toBeEnabled();
 await page.locator('.mo-bs-primary').click();
 await expect(page.locator('.mo-bs-empty')).toBeVisible();
 await expect(page.locator('.mo-bs-error')).toHaveCount(0);
 expect(calls).toBe(2);
});
for(const [category,label] of [['accommodation','Smeštaj'],['adventure','Avanture'],['service','Usluge'],['rental','Oprema']]){
 test('live read-only availability search '+category,async({page})=>{
  await open(page,'/booking-search','.mo-bs-form');
  await page.locator('.mo-bs-tabs').getByRole('button',{name:label,exact:true}).click();
  await expect(page.locator('.mo-bs-tabs').getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-pressed','true');
  const pending=page.waitForResponse(r=>r.url().includes('/rpc/search_available_bookings')&&r.request().method()==='POST');
  await page.locator('.mo-bs-primary').click();
  const r=await pending;expect(r.ok()).toBeTruthy();
  expect(r.request().postDataJSON().p_category).toBe(category);
  const data=await r.json();expect(Array.isArray(data.items)).toBeTruthy();
  await expect(page.locator('.mo-bs-results-head')).toBeVisible();
 });
}
test('login language persists across reload',async({page})=>{
 await open(page,'/login','.moLogin form');
 const select=page.locator('.moLogin select[aria-label=Language]');
 await select.selectOption('en');
 await expect(page.locator('.moLogin h1')).toHaveText('Nature is waiting for you.');
 await select.selectOption('de');
 await expect(page.locator('.moLogin h1')).toHaveText('Die Natur wartet auf dich.');
 await expect(page.locator('html')).toHaveAttribute('lang','de');
 expect(await page.evaluate(()=>localStorage.getItem('meetoutdoors-language'))).toBe('de');
 await page.reload({waitUntil:'domcontentloaded'});
 await expect(page.locator('.moLogin h1')).toHaveText('Die Natur wartet auf dich.');
});
test('cookie rejection persists and disables optional consent',async({page})=>{
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('.premiumGuest h1')).toBeVisible();
 await page.getByRole('button',{name:'Odbij neobavezne',exact:true}).click();
 await expect(page.locator('.cookiePanel')).toHaveCount(0);
 const consent=await page.evaluate(()=>JSON.parse(localStorage.getItem('meetoutdoors_cookie_consent')));
 expect(consent).not.toBeNull();
 expect(consent.preferences).toEqual({necessary:true,analytics:false,marketing:false});
 await page.reload({waitUntil:'domcontentloaded'});
 await expect(page.locator('.premiumGuest h1')).toBeVisible();
 await expect(page.locator('.cookiePanel')).toHaveCount(0);
});
test('invalid route offers recovery home',async({page})=>{
 await open(page,'/qa-nonexistent-route','.cookiePanel, main h1');
 await expect(page.getByRole('heading',{name:'Stranica nije pronađena'})).toBeVisible();
 await page.locator('main a[href="/"]').click();
 await expect(page.locator('.premiumGuest h1')).toBeVisible();
});
test('home cold-navigation measurement',async({page},testInfo)=>{
 await page.addInitScript(()=>{
  window.__qaPaint={lcp:0,cls:0};
  try{new PerformanceObserver(list=>{for(const e of list.getEntries())window.__qaPaint.lcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});
  new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__qaPaint.cls+=e.value;}).observe({type:'layout-shift',buffered:true});}catch{}
 });
 await open(page,'/','.premiumGuest h1');
 await page.waitForLoadState('load');
 await page.waitForTimeout(1000);
 const metrics=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return {ttfb_ms:Math.round(n.responseStart),dom_content_loaded_ms:Math.round(n.domContentLoadedEventEnd),load_ms:Math.round(n.loadEventEnd),lcp_ms:Math.round(window.__qaPaint.lcp),layout_shift_total:window.__qaPaint.cls,js_transferred_bytes:performance.getEntriesByType('resource').filter(r=>r.name.includes('.js')).reduce((s,r)=>s+r.transferSize,0)}});
 console.log('QA_METRICS '+testInfo.project.name+' '+JSON.stringify(metrics));
 await testInfo.attach('navigation-metrics',{body:JSON.stringify(metrics,null,2),contentType:'application/json'});
 expect(metrics.dom_content_loaded_ms).toBeGreaterThan(0);
});

test('signup requires consent and translates both account types',async({page})=>{
 await open(page,'/signup','.moSignup form');
 const select=page.locator('.moSignup select[aria-label=Language]');
 const form=page.locator('.moSignup form');
 const submit=form.locator('button[type=submit]');
 const alert=page.locator('.moSignup [role=alert]');
 await select.selectOption('en');
 await expect(page.locator('.moSignup h2')).toHaveText('Create your account.');
 await form.locator('input[type=email]').fill('qa@example.invalid');
 await form.locator('input[type=password]').fill('QA-only-password');
 let payloads=[];
 await page.route('**/auth/v1/signup*',async r=>{
  if(r.request().method()!=='POST')return r.fallback();
  payloads.push(r.request().postDataJSON());
  await r.fulfill({status:400,json:{code:'validation_failed',msg:'QA intercepted signup'},headers:{'access-control-allow-origin':'*'}});
 });
 // An ordinary account must accept the legal documents first.
 await submit.click();
 await expect(alert).toContainText('Accept the Terms of Use');
 expect(payloads).toHaveLength(0);
 await page.locator('.moSignup .legal input').check({force:true});
 await submit.click();
 await expect.poll(()=>payloads.length).toBe(1);
 expect(payloads[0].data.role).toBe('user');
 await expect(submit).toBeEnabled();
 // Switching account types resets consent. Both host-specific validations apply.
 await page.locator('.roleSwitch button').nth(1).click();
 await expect(page.locator('.moSignup h1')).toHaveText('Share your passion.');
 await expect(page.locator('.moSignup .legal input')).not.toBeChecked();
 await submit.click();
 await expect(alert).toContainText('Choose your type of business.');
 expect(payloads).toHaveLength(1);
 const hostType=page.getByRole('combobox',{name:'Host type',exact:true});
 const type=await hostType.locator('option').nth(1).getAttribute('value');
 expect(type).toBeTruthy();
 await hostType.selectOption(type);
 await submit.click();
 await expect(alert).toContainText('Accept the Terms of Use');
 expect(payloads).toHaveLength(1);
 await select.selectOption('de');
 await expect(page.locator('.moSignup h1')).toHaveText('Teile deine Leidenschaft.');
 await expect(page.locator('.moSignup .legal input')).not.toBeChecked();
 await page.locator('.moSignup .legal input').check({force:true});
 await submit.click();
 await expect.poll(()=>payloads.length).toBe(2);
 expect(payloads[1].data.role).toBe('host');
 expect(payloads[1].data.host_signup_type).toBe(type);
 await expect(submit).toBeEnabled();
});
test('cookie choices can be changed after initial rejection',async({page})=>{
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'Odbij neobavezne',exact:true}).click();
 await expect(page.locator('.cookiePanel')).toHaveCount(0);
 await page.locator('.homeCookieSettings').click();
 await expect(page.locator('.cookiePanel')).toBeVisible();
 const analytics=page.getByRole('switch',{name:'Analitički kolačići'});
 await expect(analytics).toHaveAttribute('aria-checked','false');
 await analytics.click();
 await page.getByRole('button',{name:'Sačuvaj izbor',exact:true}).click();
 await expect(page.locator('.cookiePanel')).toHaveCount(0);
 const prefs=await page.evaluate(()=>JSON.parse(localStorage.getItem('meetoutdoors_cookie_consent')).preferences);
 expect(prefs).toEqual({necessary:true,analytics:true,marketing:false});
});
