// Only known Unsplash photo URLs support these free, size-aware variants.
// Keep all other origins, signed URLs, local files and user uploads unchanged.
export function responsivePhoto(src, widths=[320,480,640,960], sizes="(max-width: 760px) 100vw, 33vw") {
  if(typeof src!=="string" || !src)return {src};
  try {
    const url=new URL(src);
    if(url.origin!=="https://images.unsplash.com" || !/^\/photo-[\w-]+$/.test(url.pathname) ||
        [...url.searchParams.keys()].some(key=>!["auto","fit","crop","fm","w","q","ixlib","ixid","h","dpr"].includes(key)))return {src};
    // A fixed height or crop can be intentional. Do not change that composition.
    if(url.searchParams.has("h") || url.searchParams.has("dpr"))return {src};
    const candidates=[...new Set(widths)].filter(w=>Number.isInteger(w)&&w>=64&&w<=1920).sort((a,b)=>a-b);
    if(!candidates.length)return {src};
    const variant=w=>{
      const u=new URL(url);
      u.searchParams.delete("auto");
      u.searchParams.set("fm","webp");
      u.searchParams.set("w",String(w));
      u.searchParams.set("q","75");
      return u.href;
    };
    return {src:variant(candidates[Math.floor(candidates.length/2)]),srcSet:candidates.map(w=>variant(w)+" "+w+"w").join(", "),sizes};
  }catch{return {src};}
}
