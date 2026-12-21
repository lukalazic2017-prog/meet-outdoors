import {readPublicSnapshot,writePublicSnapshot,invalidatePublicSnapshot,PUBLIC_CACHE_FRESH_MS,PUBLIC_CACHE_MAX_MS} from "./publicSnapshotCache";
afterEach(()=>{["home","hosts","stays"].forEach(invalidatePublicSnapshot);});
test("public snapshots expose only the remaining freshness duration",()=>{
 const data={items:[]};
 expect(writePublicSnapshot("home",data,1000)).toBe(true);
 expect(readPublicSnapshot("home",1000+PUBLIC_CACHE_FRESH_MS-1)).toEqual({data,fresh:true,remainingFreshMs:1});
 expect(readPublicSnapshot("home",1000+PUBLIC_CACHE_FRESH_MS)).toEqual({data,fresh:false,remainingFreshMs:0});
 expect(readPublicSnapshot("home",1000+PUBLIC_CACHE_MAX_MS)).toBeNull();
});
test("invalidation is immediate and private data is not cacheable",()=>{
 expect(writePublicSnapshot("booking",{},1000)).toBe(false);
 expect(readPublicSnapshot("booking",1000)).toBeNull();
 writePublicSnapshot("stays",[],1000);
 invalidatePublicSnapshot("stays");
 expect(readPublicSnapshot("stays",1000)).toBeNull();
});
