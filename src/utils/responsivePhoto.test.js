import {responsivePhoto} from "./responsivePhoto";
test("only supported public photo URLs get responsive variants",()=>{
 const src="https://images.unsplash.com/photo-123-abc?auto=format&fit=crop&w=1200&q=88";
 const result=responsivePhoto(src,[320,640,960],"320px");
 expect(result.sizes).toBe("320px");
 expect(result.srcSet.split(", ")).toHaveLength(3);
 expect(result.srcSet).toContain("320w");
 expect(new URL(result.src).searchParams.get("fm")).toBe("webp");
 expect(new URL(result.src).searchParams.get("fit")).toBe("crop");
});
test("preserve private signed URLs and local images without rewriting",()=>{
 for(const src of ["https://example.com/a.jpg?token=x","/logo.png","blob:abc","https://images.unsplash.com/photo-123?token=x","https://images.unsplash.com/photo-123?h=120","https://images.unsplash.com.evil.test/photo-123"]){
   expect(responsivePhoto(src)).toEqual({src});
 }
});
test("ignore invalid widths",()=>{
 const src="https://images.unsplash.com/photo-123";
 expect(responsivePhoto(src,[0,5000,1.5])).toEqual({src});
});
