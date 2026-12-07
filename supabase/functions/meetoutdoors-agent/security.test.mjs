import test from "node:test";
import assert from "node:assert/strict";
import { AgentRequestError, readAgentBody, reserveAgentAccess, MAX_BODY_BYTES } from "./security.mjs";

const config = { url: "https://test.invalid", anonKey: "test-anon", serviceKey: "test-service" };
const request = (body, token = config.anonKey, headers = {}) => new Request(config.url, {
  method: "POST", body: JSON.stringify(body),
  headers: { ...(token ? { authorization: "Bearer " + token } : {}), "Content-Type": "application/json", ...headers },
});
const status = code => err => err instanceof AgentRequestError && err.status === code;

test("normal chat, legacy parse and rank accepted", async () => {
  assert.equal((await readAgentBody(request({ mode: "chat", message: "Tara", history: [] }))).mode, "chat");
  assert.equal((await readAgentBody(request({ message: "Skijanje" }))).mode, "parse");
  assert.equal((await readAgentBody(request({ mode: "rank", intent: {}, inventory: { events: [], accommodations: [] } }))).mode, "rank");
});
test("oversized streaming or declared body rejected", async () => {
  await assert.rejects(readAgentBody(request({mode:"chat",message:"a".repeat(MAX_BODY_BYTES)})), status(413));
  await assert.rejects(readAgentBody(request({mode:"chat",message:"abc"},config.anonKey,{"content-length":String(MAX_BODY_BYTES+1)})), status(413));
});
test("malformed mode, content or unsafe history rejected", async () => {
  for (const body of [
    {mode:"bad",message:"test"}, {mode:"chat",message:"a".repeat(3001)}, {mode:"chat",message:7},
    {mode:"chat",message:"abc",history:[{role:"system",content:"test"}]},
    {mode:"chat",message:"abc",history:Array(13).fill({role:"user",content:"x"})},
    {mode:"chat",message:"abc",client_state:{bad:"a".repeat(6500)}},
    {mode:"rank",inventory:{events:"bad"}},
  ]) await assert.rejects(readAgentBody(request(body)), status(400));
});
test("missing bearer fails before any network call", async () => {
  await assert.rejects(reserveAgentAccess(request({},null),config,()=>{throw new Error("network called")}),status(401));
});
test("guest quota is checked with service role and hashed identity", async () => {
  let calls=0;
  await reserveAgentAccess(request({},config.anonKey,{"cf-connecting-ip":"192.0.2.10"}),config,async(url,options)=>{
    calls++;
    assert.ok(url.endsWith("/rest/v1/rpc/reserve_agent_request"));
    assert.equal(options.headers.Authorization,"Bearer "+config.serviceKey);
    const payload=JSON.parse(options.body);
    assert.equal(payload.p_user_id,null);
    assert.match(payload.p_guest_key,/^[0-9a-f]{64}$/);
    return Response.json(true);
  });
  assert.equal(calls,1);
});
test("authenticated requests verified by Auth before quota", async () => {
  const calls=[];
  await reserveAgentAccess(request({},"test-session"),config,async(url,options)=>{
    calls.push(url);
    if(url.endsWith("/auth/v1/user")){
      assert.equal(options.headers.Authorization,"Bearer test-session");
      return Response.json({id:"user-id"});
    }
    assert.equal(JSON.parse(options.body).p_user_id,"user-id");
    return Response.json(true);
  });
  assert.equal(calls.length,2);
});
test("invalid tokens, anonymous accounts and quota outage fail closed", async () => {
  await assert.rejects(reserveAgentAccess(request({},"invalid"),config,async()=>Response.json({}, {status:401})),status(401));
  await assert.rejects(reserveAgentAccess(request({},"anon-session"),config,async()=>Response.json({id:"test",is_anonymous:true})),status(401));
  await assert.rejects(reserveAgentAccess(request({}),config,async()=>Response.json({}, {status:500})),status(503));
});
test("quota denied returns 429, never calls provider", async () => {
  await assert.rejects(reserveAgentAccess(request({}),config,async()=>Response.json(false)),status(429));
});
