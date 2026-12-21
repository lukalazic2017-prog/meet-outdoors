import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../api/seo.mjs";
import {readFile} from "node:fs/promises";
const base="https://www.meetoutdoors.app";
const data={
  profiles:[{id:"host1",username:"lokalni-vodic",full_name:"Lokalni vodič",city:"Goč",avatar_url:"/avatar.png",bio:"Opis domaćina",role:"host",account_status:"active",onboarding_required:false},{id:"host2",username:"blocked",full_name:"Blokiran",avatar_url:"/x.png",role:"host",account_status:"blocked"},{id:"host3",username:"incomplete",full_name:"Novi domaćin",avatar_url:"/x.png",role:"host",account_status:"active"}],
  events:[{id:13,title:"Hiking <Goč>",location:"Goč",host_id:"host1",description:"Lokalni izlet",is_active:true,status:"active",booking_mode:"on_request"},{id:14,title:"Prošla tura",is_active:true,status:"active",end_date:"2000-01-01"},{id:15,title:"Skrivena tura",is_active:false,status:"active"}],
  host_accommodations:[{id:24,title:"Apartman Goč",location:"Goč",host_id:"host1",description:"Smeštaj u prirodi",is_active:true,price_on_request:true,max_guests:20}],
  host_offers:[{id:25,title:"Vodička usluga",host_id:"host1",is_active:true,offer_type:"service"},{id:26,title:"Oprema",is_active:true,offer_type:"rental"}],
  places:[{id:30,slug:"goc",name:"Goč",is_active:true,moderation_status:"approved"},{id:31,slug:"hidden",name:"Hidden",is_active:true,moderation_status:"pending"}]
};
function mockFetch(t,fail=false){
  const prev=global.fetch;
  global.fetch=async(input)=>{
    if(fail) return new Response("unavailable",{status:503});
    const url=new URL(input),table=url.pathname.split("/").pop(),p=url.searchParams;
    assert.ok(data[table],"known table");
    if(table==="profiles"){
      assert.equal(p.get("account_status"),"eq.active");
      assert.equal(p.get("onboarding_required"),"not.is.true");
    }
    let rows=data[table].filter(row=>[...p].every(([key,value])=>{
      if(["select","order","limit","offset","or"].includes(key))return true;
      if(value.startsWith("eq."))return String(row[key])===value.slice(3);
      if(value==="not.is.null")return row[key]!=null;
      if(value==="not.is.true")return row[key]!==true;
      if(value.startsWith("in.("))return value.slice(4,-1).split(",").includes(row[key]);
      return true;
    }));
    const offset=Number(p.get("offset")||0),limit=Number(p.get("limit")||500);
    return Response.json(rows.slice(offset,offset+limit));
  };
  t.after(()=>{global.fetch=prev;});
}
const get=(query)=>GET(new Request(base+"/api/seo?"+query));
test("catalogue has readable content, actual links and a single canonical without JS",async t=>{
  mockFetch(t);
  const r=await get("type=catalogue&section=stays");assert.equal(r.status,200);const html=await r.text();
  assert.match(html,/<h1>Outdoor smeštaj u Srbiji/);
  assert.match(html,/href="\/accommodation\/24"/);assert.match(html,/Apartman Goč/);
  assert.match(html,/rel="canonical" href="https:\/\/www\.meetoutdoors\.app\/stays"/);
  assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
  assert.equal((html.match(/name="description"/g)||[]).length,1);
});
test("detail HTML includes actual description and active host backlink",async t=>{
  mockFetch(t);
  const r=await get("type=share-accommodation&id=24");assert.equal(r.status,200);
  const html=await r.text();assert.match(html,/Smeštaj u prirodi/);assert.match(html,/Cena na upit/);
  assert.match(html,/href="\/h\/lokalni-vodic"/);assert.match(html,/Do 20 gostiju/);
});
test("host HTML cross-links its real public offers",async t=>{
  mockFetch(t);
  const r=await get("type=share-host&username=lokalni-vodic");assert.equal(r.status,200);const html=await r.text();
  assert.match(html,/href="\/accommodation\/24"/);assert.match(html,/Hiking &lt;Goč&gt;/);assert.match(html,/href="\/service\/25"/);assert.doesNotMatch(html,/Prošla tura/);
});
test("sitemap includes canonical active routes, not redirects, expired or blocked entries",async t=>{
  mockFetch(t);
  const r=await get("type=sitemap");assert.equal(r.status,200);assert.match(r.headers.get("content-type"),/application\/xml/);
  const xml=await r.text();
  for(const path of ["/stays","/h/lokalni-vodic","/event/13","/accommodation/24","/service/25","/rental/26","/mesta/goc"])assert.ok(xml.includes("<loc>"+base+path+"</loc>"),path);
  for(const path of ["/packages","/event/14","/event/15","/h/blocked","/h/incomplete","/mesta/hidden"])assert.ok(!xml.includes("<loc>"+base+path+"</loc>"),path);
});
test("missing listings return noindex 404 and temporary outages return 503",async t=>{
  mockFetch(t);
  const missing=await get("type=share-service&id=999");assert.equal(missing.status,404);assert.match(missing.headers.get("x-robots-tag"),/noindex/);assert.match(await missing.text(),/content="noindex, follow"/);
});
test("upstream failure does not publish a false empty sitemap or indexable generic page",async t=>{
  mockFetch(t,true);
  const sitemap=await get("type=sitemap");assert.equal(sitemap.status,503);
  const detail=await get("type=share-accommodation&id=24");assert.equal(detail.status,503);assert.equal(detail.headers.get("cache-control"),"no-store");
});
test("robots advertises both sitemaps and canonical route rewrite precedes SPA fallback",async()=>{
  const robots=await readFile(new URL("../public/robots.txt",import.meta.url),"utf8");
  assert.match(robots,/Sitemap: https:\/\/www\.meetoutdoors\.app\/sitemap\.xml/);assert.match(robots,/destinacije-sitemap\.xml/);
  const config=JSON.parse(await readFile(new URL("../vercel.json",import.meta.url),"utf8"));
  assert.ok(config.routes.findIndex(r=>r.dest==="/api/seo?type=sitemap")<config.routes.findIndex(r=>r.handle==="filesystem"));
});

test("destination sitemap and destination page agree with active listings",async t=>{
  mockFetch(t);
  const xml=await get("type=destination-sitemap");
  assert.equal(xml.status,200);
  assert.match(await xml.text(),/\/events\/destinacije\/Go%C4%8D/);
  const dest=await get("type=destination&slug=Go%C4%8D");
  assert.equal(dest.status,200);const html=await dest.text();
  assert.match(html,/Goč — ture, vodiči i domaćini/);
  assert.match(html,/\/event\/13/);
  assert.match(html,/\/h\/lokalni-vodic/);
});
