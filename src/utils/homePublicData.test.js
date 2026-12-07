import { loadHomePublicData, HOME_EVENT_LIMIT } from "./homePublicData";
import { FEATURED_HOSTS } from "./publicHostCards";

const makeHost = username => ({
  id: username, username, full_name: username, avatar_url: "avatar.jpg", created_at: "2026-12-01",
});

function fakeClient({ missing = false, eligible = [{ host_id: "h1" }], eventsError = null, waitForEligibility } = {}) {
  const requests = [];
  const from = table => {
    const q = { table, filters: [], methods: [] };
    for (const method of ["select", "eq", "neq", "not", "or", "in", "order", "range", "limit"]) {
      q[method] = (...args) => { q.methods.push([method, ...args]); return q; };
    }
    q.abortSignal = async signal => {
      requests.push(q);
      if (signal.aborted) return { error: new Error("Cancelled") };
      if (table === "eligibility") {
        if (waitForEligibility) await waitForEligibility;
        return { data: eligible };
      }
      const options = q.methods.find(m => m[0] === "select")?.[2];
      if (table === "profiles" && options?.head) return { count: q.methods.some(m => m[1] === "role") ? 16 : 96 };
      if (table === "profiles") {
        if (q.methods.some(m => m[0] === "in" && m[1] === "username")) {
          return { data: FEATURED_HOSTS.slice(0, missing ? 2 : 4).map(makeHost) };
        }
        return { data: [makeHost("ordinary-a"), makeHost("ordinary-b")] };
      }
      if (table === "events") return eventsError ? { error: eventsError } : { count: 30, data: [{ id: 1 }] };
      if (table === "host_accommodations") return { count: 14, data: [{ id: 2 }] };
      throw new Error("Unexpected table");
    };
    return q;
  };
  return { client: { from, rpc: name => { expect(name).toBe("get_complete_host_ids"); return from("eligibility"); } }, requests };
}

function run(client, controller = new AbortController()) {
  const stats = {};
  const listings = {};
  const errors = [];
  const promise = loadHomePublicData(client, {
    signal: controller.signal,
    onStat: (key, val) => { stats[key] = val; },
    onDiscovery: (key, val) => { listings[key] = val; },
    onError: key => errors.push(key),
  });
  return { promise, stats, listings, errors };
}

test("home makes six bounded reads, preserves exact counts and featured hosts", async () => {
  const { client, requests } = fakeClient();
  const result = run(client);
  await result.promise;
  expect(requests).toHaveLength(6);
  expect(requests.filter(q => q.table === "eligibility")).toHaveLength(1);
  expect(requests.filter(q => q.table === "events")).toHaveLength(1);
  expect(requests.find(q => q.table === "events").methods).toContainEqual(["limit", HOME_EVENT_LIMIT]);
  expect(result.stats).toEqual({ users: 96, hosts: 16, events: 30, stays: 14 });
  expect(result.listings.hosts.map(h => h.username)).toEqual(FEATURED_HOSTS);
  expect(result.errors).toEqual([]);
});

test("events and profiles load before the complete-host check finishes", async () => {
  let resolve;
  const deferred = new Promise(r => { resolve = r; });
  const { client, requests } = fakeClient({ waitForEligibility: deferred });
  const result = run(client);
  await new Promise(r => setTimeout(r, 0));
  expect(result.stats.events).toBe(30);
  expect(result.listings.hosts).toHaveLength(4);
  expect(requests.some(q => q.table === "host_accommodations")).toBe(false);
  resolve();
  await result.promise;
  expect(result.stats.stays).toBe(14);
});

test("missing featured host cards are replaced with eligible recent cards", async () => {
  const { client, requests } = fakeClient({ missing: true });
  const result = run(client);
  await result.promise;
  expect(result.listings.hosts.map(h => h.username)).toEqual([...FEATURED_HOSTS.slice(0, 2), "ordinary-a", "ordinary-b"]);
  expect(requests).toHaveLength(7);
});

test("an empty eligible stay group skips its request and events errors do not hide other sections", async () => {
  const { client, requests } = fakeClient({ eligible: [], eventsError: new Error("offline") });
  const result = run(client);
  await result.promise;
  expect(result.stats.stays).toBe(0);
  expect(result.listings.hosts).toHaveLength(4);
  expect(result.errors).toEqual(["events"]);
  expect(requests.some(q => q.table === "host_accommodations")).toBe(false);
});

test("aborted reads do not update a page after navigation", async () => {
  const controller = new AbortController();
  const { client } = fakeClient();
  const result = run(client, controller);
  controller.abort();
  await result.promise;
  expect(result.stats).toEqual({});
  expect(result.listings).toEqual({});
  expect(result.errors).toEqual([]);
});
