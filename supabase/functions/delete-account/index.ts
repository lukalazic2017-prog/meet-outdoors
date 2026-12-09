import { createClient } from "https://esm.sh/@supabase/supabase-js@2.76.1";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const authorization=req.headers.get("Authorization");
 if(!authorization)return json({error:"Nisi prijavljen."},401);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return json({error:"Brisanje trenutno nije dostupno."},503);
 const authClient=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await authClient.auth.getUser();
 if(authError||!user)return json({error:"Sesija nije validna."},401);
 const body=await req.json().catch(()=>({}));
 if(body.confirmation!=="OBRIŠI")return json({error:"Potvrda brisanja je obavezna."},400);
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let started=false;
 try{
  const {data:result,error:beginError}=await admin.rpc("begin_account_deletion",{p_user_id:user.id});
  if(beginError)throw beginError;
  if(result?.state==="completed")return json({success:true,state:"completed"});
  if(result?.state!=="processing")return json({success:false,state:"pending",message:"Zahtev je evidentiran. Potrebna je provera povezanih podataka pre trajnog brisanja."});
  started=true;
  // Only remove objects owned by this authenticated account, across all buckets.
  for(let pass=0;pass<100;pass++){
   const {data:objects,error:listError}=await admin.rpc("account_deletion_storage",{p_user_id:user.id});
   if(listError)throw listError;
   if(!objects?.length)break;
   const groups=new Map<string,string[]>();
   for(const item of objects){const names=groups.get(item.bucket_id)||[];names.push(item.object_name);groups.set(item.bucket_id,names);}
   for(const [bucket,names] of groups){
    for(let offset=0;offset<names.length;offset+=100){
     const {error}=await admin.storage.from(bucket).remove(names.slice(offset,offset+100));
     if(error)throw error;
    }
   }
   if(pass===99)throw Error("Storage cleanup limit");
  }
  // Global refresh-token revocation. The database guard checks business records again on deletion.
  const jwt=authorization.replace(/^Bearer\s+/i,"");
  const {error:signOutError}=await admin.auth.admin.signOut(jwt,"global");
  if(signOutError)throw signOutError;
  const {error:deleteError}=await admin.auth.admin.deleteUser(user.id);
  if(deleteError)throw deleteError;
  const {error:finishError}=await admin.rpc("finish_account_deletion",{p_user_id:user.id,p_success:true});
  if(finishError)console.error("Deletion status update failed",finishError.code);
  return json({success:true,state:"completed"});
 }catch(error){
  console.error("Account deletion interrupted",error instanceof Error?error.name:"backend_error");
  if(started){
   await admin.rpc("finish_account_deletion",{p_user_id:user.id,p_success:false});
   return json({success:false,state:"pending",message:"Zahtev je sačuvan. Potrebna je dodatna provera pre završetka brisanja."});
  }
  return json({error:"Zahtev trenutno nije mogao biti evidentiran. Pokušaj ponovo."},503);
 }
});
