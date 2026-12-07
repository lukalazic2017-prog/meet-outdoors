// Admission control: no provider request may occur before quota is reserved.
export const MAX_BODY_BYTES = 48 * 1024;
export const MAX_MESSAGE_LENGTH = 3000;
export const MAX_OUTPUT_TOKENS = 2500;

export class AgentRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function readAgentBody(req) {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) throw new AgentRequestError(413, "Zahtev je prevelik.");
  const reader = req.body?.getReader();
  if (!reader) throw new AgentRequestError(400, "Nedostaje sadržaj zahteva.");
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new AgentRequestError(413, "Zahtev je prevelik.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  let body;
  try { body = JSON.parse(new TextDecoder().decode(buffer)); }
  catch { throw new AgentRequestError(400, "Neispravan JSON zahtev."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AgentRequestError(400, "Neispravan zahtev.");
  const mode = typeof body.mode === "string" ? body.mode.trim().toLowerCase() : body.mode == null ? "parse" : "";
  if (!["chat", "parse", "rank"].includes(mode)) throw new AgentRequestError(400, "Nepodržan režim agenta.");
  if (mode !== "rank" && (typeof body.message !== "string" || !body.message.trim() || body.message.length > MAX_MESSAGE_LENGTH)) {
    throw new AgentRequestError(400, "Unesite poruku do 3000 karaktera.");
  }
  if (body.history != null && (!Array.isArray(body.history) || body.history.length > 12 ||
      body.history.some(item => !item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string" || item.content.length > MAX_MESSAGE_LENGTH))) {
    throw new AgentRequestError(400, "Istorija razgovora je neispravna ili predugačka.");
  }
  for (const key of ["client_state", "outdoor_dna", "intent"]) {
    if (body[key] != null && (typeof body[key] !== "object" || Array.isArray(body[key]) || JSON.stringify(body[key]).length > 6000)) {
      throw new AgentRequestError(400, "Dodatni podaci zahteva su neispravni ili preveliki.");
    }
  }
  if (mode === "rank" && (!body.inventory || typeof body.inventory !== "object" || Array.isArray(body.inventory) ||
    ["events", "accommodations"].some(key => body.inventory[key] != null &&
      (!Array.isArray(body.inventory[key]) || body.inventory[key].length > 100)))) {
    throw new AgentRequestError(400, "Neispravni podaci ponude.");
  }
  return { ...body, mode };
}

export async function reserveAgentAccess(req, config, fetcher = fetch) {
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !config.url || !config.anonKey || !config.serviceKey) {
    throw new AgentRequestError(token ? 503 : 401, token ? "Agent trenutno nije dostupan." : "Prijavite se ili otvorite Agenta u aplikaciji.");
  }
  let userId = null;
  let guestKey = null;
  if (token === config.anonKey) {
    // Guest identity is best-effort; the independent global guest cap cannot
    // be bypassed by changing IPs or headers. Store only a hash of the hint.
    const hint = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim().slice(0, 128);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(hint));
    guestKey = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  } else {
    const response = await fetcher(config.url + "/auth/v1/user", {
      headers: { apikey: config.anonKey, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new AgentRequestError(401, "Sesija nije važeća. Prijavite se ponovo.");
    const user = await response.json();
    if (typeof user?.id !== "string" || user.is_anonymous === true) {
      throw new AgentRequestError(401, "Prijavite se da biste nastavili.");
    }
    userId = user.id;
  }
  const response = await fetcher(config.url + "/rest/v1/rpc/reserve_agent_request", {
    method: "POST",
    headers: { apikey: config.serviceKey, Authorization: "Bearer " + config.serviceKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_user_id: userId, p_guest_key: guestKey }),
    signal: AbortSignal.timeout(10000),
  });
  // Fail closed, including a DB or gateway outage.
  if (!response.ok) throw new AgentRequestError(503, "Agent trenutno nije dostupan. Pokušajte kasnije.");
  if (await response.json() !== true) throw new AgentRequestError(429, userId
    ? "Dostignuto je ograničenje korišćenja Agenta. Pokušajte kasnije."
    : "Besplatni probni limit je dostignut. Prijavite se ili pokušajte kasnije.");
}
