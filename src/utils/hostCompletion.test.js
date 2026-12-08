import { completionProgress, fetchCompleteHostIds, HOST_COMPLETION_CHECKS, isCurrentAdventure } from "./hostCompletion";

const all = Object.fromEntries(HOST_COMPLETION_CHECKS.map(([key])=>[key,true]));
test("all server criteria unlock the green badge",()=>{
  const result=completionProgress({complete:true,checks:all});
  expect(result).toMatchObject({done:10,percent:100,complete:true});
});
test.each(HOST_COMPLETION_CHECKS.map(([key])=>key))("missing %s prevents the badge and contributes to progress",key=>{
  expect(completionProgress({complete:false,checks:{...all,[key]:false}})).toMatchObject({done:9,percent:90,complete:false});
});
test("unknown or contradictory server state fails closed",()=>{
  expect(completionProgress(null)).toBeNull();
  expect(completionProgress({complete:true,checks:{}})).toBeNull();
  expect(completionProgress({complete:true,checks:{...all,legal:false}}).complete).toBe(false);
  expect(completionProgress({complete:false,checks:all}).complete).toBe(false);
});
test("public query returns only requested matching ids and deduplicates",async()=>{
  const supabase={rpc:jest.fn().mockResolvedValue({data:[{host_id:"a"},{host_id:"other"}],error:null})};
  expect(await fetchCompleteHostIds(supabase,["a","b","a"])).toEqual(new Set(["a"]));
  expect(supabase.rpc).toHaveBeenCalledWith("get_host_completion_badges",{p_host_ids:["a","b"]});
});
test("public badge query fails closed on error",async()=>{
  await expect(fetchCompleteHostIds({rpc:jest.fn().mockResolvedValue({error:new Error("denied")})},["a"])).rejects.toThrow("denied");
});
test("expired fixed dates do not count, but a past opening date is allowed on request",()=>{
  const now=Date.parse("2026-12-08T12:00:00Z");
  const active={status:"active",is_active:true,start_date:"2026-12-01T00:00:00Z",end_date:null};
  expect(isCurrentAdventure({...active,booking_mode:"fixed"},now)).toBe(false);
  expect(isCurrentAdventure({...active,booking_mode:"on_request"},now)).toBe(true);
  expect(isCurrentAdventure({...active,booking_mode:"on_request",end_date:"2026-12-07T00:00:00Z"},now)).toBe(false);
  expect(isCurrentAdventure({...active,booking_mode:"on_request",status:"completed"},now)).toBe(false);
});
