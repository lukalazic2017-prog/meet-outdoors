const {test,expect}=require('@playwright/test');
const readRpc=new Set(['get_public_marketplace_cards','search_available_bookings','get_home_profile_counts','get_home_stays']);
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
 await select.selectOption('en');
 await expect(page.locator('.moSignup h2')).toHaveText('Create your account.');
 await page.locator('.roleSwitch button').nth(1).click();
 await expect(page.locator('.moSignup h1')).toHaveText('Share your passion.');
 await page.locator('.moSignup input[type=email]').fill('qa@example.invalid');
 await page.locator('.moSignup input[type=password]').fill('QA-only-password');
 let writes=0;await page.route('**/auth/v1/signup',async r=>{writes++;await r.abort('blockedbyclient')});
 await page.locator('.moSignup button[type=submit]').click();
 await expect(page.locator('.moSignup [role=alert]')).toContainText('Choose your type of business.');
 expect(writes).toBe(0);
 await page.getByRole('combobox',{name:'Host type',exact:true}).selectOption('guide');
 await page.locator('.moSignup button[type=submit]').click();
 await expect(page.locator('.moSignup [role=alert]')).toContainText('Accept the Terms of Use');
 expect(writes).toBe(0);
 await select.selectOption('de');
 await expect(page.locator('.moSignup h1')).toHaveText('Teile deine Leidenschaft.');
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

test('guest home stay card links directly to the listing',async({page})=>{
 await page.route('**/rest/v1/rpc/get_home_stays',async r=>{
  if(r.request().method()!=='POST')return r.fallback();
  await r.fulfill({status:200,json:{count:1,items:[{id:999999999,title:'QA test smeštaj',type:'Apartman',location:'QA lokacija',price_on_request:true,max_guests:2}]},headers:{'access-control-allow-origin':'*'}});
 });
 await open(page,'/','.premiumGuest h1');
 const card=page.locator('.homePackageCard').filter({hasText:'QA test smeštaj'});
 await expect(card).toBeVisible();
 await expect(card).toHaveAttribute('href','/accommodation/999999999');
 await card.click();
 await expect(page).toHaveURL(/\/accommodation\/999999999$/);
});
test('home host CTA opens signup with host role selected',async({page})=>{
 await open(page,'/','.premiumGuest h1');
 const cta=page.getByRole('link',{name:'Postani domaćin',exact:true}).first();
 await expect(cta).toHaveAttribute('href','/signup?role=host');
 await cta.click();
 await expect(page).toHaveURL(/\/signup\?role=host$/);
 await expect(page.locator('.roleSwitch button').nth(1)).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('combobox',{name:'Vrsta domaćina',exact:true})).toBeVisible();
});

test('host profile renders offers even while community data is pending and loads map on demand',async({page})=>{
 const hostId='00000000-0000-4000-8000-000000000001';
 const host={id:hostId,username:'qa-perf-host',full_name:'QA performance host',role:'host',host_purposes:['accommodation'],activities:[],host_specialties:[],public_location:true,latitude:44.0165,longitude:21.0059,cover_url:'/logo192.png',avatar_url:'/logo192.png'};
 const stay={id:999999998,host_id:hostId,title:'QA performance stay',type:'Apartman',is_active:true,max_guests:2,price_on_request:true,cover_url:'/logo192.png',gallery_urls:[]};
 const respond=(r,json)=>r.fulfill({status:200,json,headers:{'access-control-allow-origin':'*'}});
 await page.route('**/rest/v1/profiles?*',async r=>new URL(r.request().url()).searchParams.get('username')==='eq.qa-perf-host'?respond(r,host):r.fallback());
 await page.route('**/rest/v1/host_accommodations?*',async r=>respond(r,[stay]));
 await page.route('**/rest/v1/host_offers?*',async r=>respond(r,[]));
 await page.route('**/rest/v1/events?*',async r=>respond(r,[]));
 let release,held=0;const gate=new Promise(resolve=>{release=resolve});
 await page.route(/\/rest\/v1\/(place_photos|place_checkins|place_host_tags)\?/,async r=>{
  held++;await gate;await respond(r,[]);
 });
 try{
  await open(page,'/h/qa-perf-host','.hpCompactName h1');
  await expect(page.getByRole('link',{name:'Pogledaj smeštaj: QA performance stay'})).toHaveAttribute('href','/accommodation/999999998');
  expect(held).toBeGreaterThan(0);
  await expect(page.locator('.leaflet-container')).toHaveCount(0);
 }finally{release();}
 await page.getByRole('button',{name:'Lokacija',exact:true}).click();
 await expect(page.locator('.leaflet-container')).toBeVisible();
});
test('stay gallery does not load every large thumbnail upfront',async({page})=>{
 const hostId='00000000-0000-4000-8000-000000000002';
 const photos=Array.from({length:24},(_,i)=>'/qa-gallery-'+(i+1)+'.svg');
 const respond=(r,json)=>r.fulfill({status:200,json,headers:{'access-control-allow-origin':'*'}});
 const seen=new Set();
 await page.route('**/qa-gallery-*.svg',async r=>{seen.add(new URL(r.request().url()).pathname);await r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#dddddd"/></svg>'});});
 await page.route('**/rest/v1/host_accommodations?*',async r=>respond(r,{id:999999997,host_id:hostId,title:'QA gallery stay',type:'Apartman',is_active:true,price_on_request:true,cover_url:photos[0],gallery_urls:photos,max_guests:2}));
 await page.route('**/rest/v1/profiles?*',async r=>respond(r,{id:hostId,username:'qa-gallery-host',full_name:'QA gallery host'}));
 await page.route('**/rest/v1/accommodation_units?*',async r=>respond(r,[]));
 await page.route('**/rest/v1/rpc/get_resource_booking_packages_v2',async r=>r.request().method()==='POST'?respond(r,[]):r.fallback());
 await open(page,'/accommodation/999999997','.moStayHeading h1');
 await expect(page.locator('.moStayMainPhoto img')).toBeVisible();
 await expect(page.locator('.moStayThumbs button')).toHaveCount(24);
 await expect(page.locator('.moStayThumbs button').nth(23).locator('img')).toHaveCount(0);
 expect(seen.has(photos[23])).toBe(false);
 await page.getByRole('button',{name:'Fotografija 24',exact:true}).click();
 await expect(page.locator('.moStayMainPhoto img')).toHaveAttribute('src',photos[23]);
 await expect.poll(()=>seen.has(photos[23])).toBe(true);
});


async function mockStayCatalogue(page,bookable=false){
 const hostId='00000000-0000-4000-8000-000000000003';
 const host={id:hostId,username:'qa-contact-host',full_name:'QA contact host'};
 const stay={id:999999996,host_id:hostId,title:'QA Goč apartman',type:'Apartman',location:'Goč',description:'QA listing',is_active:true,price_on_request:true,max_guests:4,cover_url:'/logo192.png',profiles:host};
 const other={...stay,id:999999995,title:'QA druga ponuda',location:'Tara',type:'Brvnara'};
 const respond=(r,json)=>r.fulfill({status:200,json,headers:{'access-control-allow-origin':'*'}});
 await page.route('**/rest/v1/host_accommodations?*',async r=>new URL(r.request().url()).searchParams.has('id')?respond(r,stay):respond(r,[stay,other]));
 await page.route('**/rest/v1/profiles?*',async r=>respond(r,host));
 await page.route('**/rest/v1/accommodation_units?*',async r=>respond(r,[]));
 await page.route('**/rest/v1/host_public_contacts?*',async r=>respond(r,{phone:'+381600000000',email:'qa@example.invalid'}));
 await page.route('**/rest/v1/rpc/get_resource_booking_packages_v2',async r=>r.request().method()==='POST'?respond(r,bookable?[{id:'00000000-0000-4000-8000-000000000004',title:'QA booking',booking_timezone:'Europe/Belgrade',currency:'EUR',booking_mode:'flexible',price:20}]:[]):r.fallback());
 return stay;
}
test('stay filters survive opening and returning from a listing; direct contact link works',async({page})=>{
 await mockStayCatalogue(page);
 await open(page,'/stays','main.staysPage h1');
 const query=page.getByRole('textbox',{name:'Pretraži smeštaj'});
 await query.fill('Goč');
 await expect(page).toHaveURL(/q=Go/);
 await expect(page.locator('.stayDiscoveryCard')).toHaveCount(1);
 const card=page.locator('.stayDiscoveryCard');
 await expect(card.getByRole('link',{name:'Kontaktiraj domaćina',exact:true})).toHaveAttribute('href','/accommodation/999999996#stay-contact');
 await card.getByRole('link',{name:/Pogledaj smeštaj/}).click();
 await expect(page.locator('.moStayHeading h1')).toHaveText('QA Goč apartman');
 await expect(page.getByRole('heading',{name:'Dogovor direktno sa domaćinom'})).toBeVisible();
 await expect(page.locator('.publicMobileBooking')).toHaveAttribute('href','#stay-contact');
 await expect(page.getByRole('link',{name:/Telefon/})).toHaveAttribute('href','tel:+381600000000');
 await page.getByRole('link',{name:/Svi smeštaji/}).click();
 await expect(query).toHaveValue('Goč');
 await expect(page.locator('.stayDiscoveryCard')).toHaveCount(1);
 await page.locator('.stayDiscoveryCard').getByRole('link',{name:'Kontaktiraj domaćina',exact:true}).click();
 await expect(page).toHaveURL(/accommodation\/999999996#stay-contact$/);
 await expect(page.locator('#stay-contact')).toBeInViewport();
});
test('bookable listing still offers online booking while contact remains available',async({page})=>{
 await mockStayCatalogue(page,true);
 await open(page,'/accommodation/999999996','.moStayHeading h1');
 await expect(page.locator('.publicMobileBooking')).toHaveAttribute('href','#booking');
 await expect(page.locator('#booking')).toHaveCount(1);
 await expect(page.locator('#booking').getByRole('button',{name:/Rezerviši/})).toBeVisible();
 await expect(page.getByRole('link',{name:/Telefon/})).toBeVisible();
});
test('stay quick filters toggle off and can be cleared',async({page})=>{
 await mockStayCatalogue(page);
 await open(page,'/stays','main.staysPage h1');
 const quick=page.getByRole('button',{name:'Brvnare',exact:true});
 await quick.click();
 await expect(quick).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.stayDiscoveryCard')).toHaveCount(1);
 await quick.click();
 await expect(quick).toHaveAttribute('aria-pressed','false');
 await expect(page.locator('.stayDiscoveryCard')).toHaveCount(2);
 const request=page.getByRole('button',{name:'Cena na upit',exact:true});
 await request.click();
 await expect(request).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Obriši filtere',exact:true}).first().click();
 await expect(request).toHaveAttribute('aria-pressed','false');
 await expect(page).toHaveURL(/\/stays$/);
});
