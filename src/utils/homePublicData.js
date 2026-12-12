import { FEATURED_HOSTS, featuredHomeHosts, hasPublicHostCard } from "./publicHostCards";

export const HOME_EVENT_LIMIT = 8;
const HOST_BATCH_SIZE = 24;
const HOST_FIELDS = "id,username,full_name,city,country,avatar_url,cover_url,is_verified,created_at";

function featuredQuery(client) {
  return client.from("profiles").select(HOST_FIELDS)
    .eq("role", "host")
    .neq("username", "meetoutdoors")
    .eq("account_status", "active")
    .not("full_name", "is", null)
    .or("avatar_url.not.is.null,cover_url.not.is.null");
}

async function loadFeaturedHosts(client, signal) {
  const featured = await featuredQuery(client).in("username", FEATURED_HOSTS).abortSignal(signal);
  if (featured.error) throw featured.error;
  const rows = (featured.data || []).filter(hasPublicHostCard);
  if (rows.length >= 4) return featuredHomeHosts(rows);

  // Preserve the existing featured-first, newest-first fallback without
  // downloading every profile when all four preferred hosts are present.
  for (let offset = 0; rows.length < 4 && !signal.aborted; offset += HOST_BATCH_SIZE) {
    const result = await featuredQuery(client)
      .not("username", "in", "(" + FEATURED_HOSTS.join(",") + ")")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + HOST_BATCH_SIZE - 1)
      .abortSignal(signal);
    if (result.error) throw result.error;
    const batch = result.data || [];
    rows.push(...batch.filter(hasPublicHostCard));
    if (batch.length < HOST_BATCH_SIZE) break;
  }
  return featuredHomeHosts(rows);
}

/**
 * Batch profile counts and stay eligibility on the server. Public sections
 * still load independently; featured hosts retain their bounded fallback.
 */
export async function loadHomePublicData(client, { signal, onStat, onDiscovery, onError }) {
  const run = async (key, work) => {
    try {
      await work();
    } catch (error) {
      if (!signal.aborted) onError(key, error);
    }
  };
  const get = async query => {
    const result = await query.abortSignal(signal);
    if (result.error) throw result.error;
    return result;
  };
  const stat = (key, value) => { if (!signal.aborted) onStat(key, value); };
  const discovery = (key, value) => { if (!signal.aborted) onDiscovery(key, value); };

  await Promise.all([
    run("profile-counts", async () => {
      const result = await get(client.rpc("get_home_profile_counts"));
      stat("users", result.data.users);
      stat("hosts", result.data.hosts);
    }),
    run("hosts", async () => discovery("hosts", await loadFeaturedHosts(client, signal))),
    run("events", async () => {
      const result = await get(client.from("events")
        .select("id,host_id,title,location,country,cover_url,price,currency,capacity,start_date,created_at,is_active,host:profiles!events_host_id_fkey!inner(id)", { count: "exact" })
        .eq("is_active", true).eq("host.role", "host").eq("host.account_status", "active")
        .order("created_at", { ascending: false }).limit(HOME_EVENT_LIMIT));
      stat("events", result.count ?? 0);
      discovery("events", result.data || []);
    }),
    run("stays", async () => {
      const result = await get(client.rpc("get_home_stays"));
      stat("stays", result.data.count);
      discovery("stays", result.data.items || []);
    }),
  ]);
}
