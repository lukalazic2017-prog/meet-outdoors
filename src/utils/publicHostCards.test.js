import { featuredHomeHosts, hasPublicHostCard, hostCardAvatar, hostCardCover } from "./publicHostCards";

const host = (username, full_name, avatar_url, cover_url) => ({ username, full_name, avatar_url, cover_url });

test("requires a display name, a username and an actual profile photo", () => {
  expect(hasPublicHostCard(host("sample", "Novi domaćin", "avatar.jpg", null))).toBe(false);
  expect(hasPublicHostCard(host("sample", " ", "avatar.jpg", null))).toBe(false);
  expect(hasPublicHostCard(host("sample", "Sample Host", null, " "))).toBe(false);
  expect(hasPublicHostCard(host("", "Sample Host", "avatar.jpg", null))).toBe(false);
  expect(hasPublicHostCard(host("sample", "Sample Host", null, "cover.jpg"))).toBe(true);
});

test("prefers requested hosts and uses existing cover or avatar photos", () => {
  const rows = [
    host("another", "Another Host", "avatar.jpg", null),
    host("isidorasjourney", "I&A", "avatar.jpg", "cover.jpg"),
    host("nataliarhdesign", "Ride & Wine Toplica", "avatar.jpg", null),
    host("meetoutdoors", "MEETOUTDOORS", "avatar.jpg", "cover.jpg"),
    host("olja_explores", "Olivera Kikanović", null, "cover.jpg"),
    host("recreoadventure", "Recreo Adventure", "avatar.jpg", "cover.jpg"),
  ];
  expect(featuredHomeHosts(rows).map((row) => row.username)).toEqual([
    "recreoadventure", "olja_explores", "nataliarhdesign", "isidorasjourney",
  ]);
  expect(hostCardAvatar(rows[4])).toBe("cover.jpg");
  expect(hostCardCover(rows[2])).toBe("avatar.jpg");
});
