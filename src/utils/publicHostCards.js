const PLACEHOLDER_NAMES = new Set(["novi domaćin", "novi korisnik", "outdoor host", "host"]);

export const FEATURED_HOSTS = [
  "recreoadventure",
  "olja_explores",
  "nataliarhdesign",
  "isidorasjourney",
];

export function hasPublicHostCard(host) {
  const name = (host?.full_name || "").trim();
  return Boolean(
    host?.username?.trim() && name &&
    !PLACEHOLDER_NAMES.has(name.toLowerCase()) &&
    (host.avatar_url?.trim() || host.cover_url?.trim())
  );
}

export function hostCardAvatar(host) {
  return host.avatar_url?.trim() || host.cover_url?.trim() || "";
}

export function hostCardCover(host) {
  return host.cover_url?.trim() || host.avatar_url?.trim() || "";
}

export function featuredHomeHosts(hosts) {
  const priority = (host) => {
    const index = FEATURED_HOSTS.indexOf(host.username);
    return index === -1 ? FEATURED_HOSTS.length : index;
  };
  return hosts
    .filter((host) => host.username !== "meetoutdoors" && hasPublicHostCard(host))
    .sort((a, b) => priority(a) - priority(b))
    .slice(0, 4);
}
