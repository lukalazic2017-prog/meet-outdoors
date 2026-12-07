import { createRecoveryController, recoveryCodeAt } from "./passwordRecovery";

const session = (user = "alice", id = "a", token = "one") => ({
  user: { id: user },
  access_token: "header." + btoa(JSON.stringify({ session_id: id })) + "." + token,
});

function setup({ current = session(), redirectType = "PASSWORD_RECOVERY", code = "one-time-code", error = null, onPage = true } = {}) {
  let callback;
  let now = 1000;
  const auth = {
    onAuthStateChange: jest.fn(cb => { callback = cb; }),
    exchangeCodeForSession: jest.fn(async () => ({ data: { session: current, redirectType }, error })),
    getSession: jest.fn(async () => ({ data: { session: current }, error: null })),
  };
  const cleanUrl = jest.fn();
  const controller = createRecoveryController(auth, {
    code, cleanUrl, onRecoveryPage: () => onPage, now: () => now
  });
  return { auth, controller, cleanUrl, emit: (event, value) => callback(event, value),
    advance: ms => { now += ms; } };
}

test("only the reset route can claim a PKCE callback code", () => {
  expect(recoveryCodeAt(new URL("https://example.com/reset-password?code=abc"))).toBe("abc");
  expect(recoveryCodeAt(new URL("https://example.com/?code=abc"))).toBeNull();
  expect(recoveryCodeAt(new URL("https://example.com/reset-password?code=abc&error=expired"))).toBeNull();
});

test("PKCE recovery is exchanged exactly once before route mount", async () => {
  const { auth, controller, cleanUrl } = setup();
  await controller.ready;
  expect(await controller.verifyCurrentSession()).toBe(true);
  expect(await controller.verifyCurrentSession()).toBe(true);
  expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  expect(cleanUrl).toHaveBeenCalledTimes(1);
});

test.each([null, "SIGN_IN", "signup"])("ordinary code redirect type %s cannot authorize recovery", async redirectType => {
  const { controller } = setup({ redirectType });
  expect(await controller.verifyCurrentSession()).toBe(false);
});

test("invalid link cannot authorize an already signed-in account", async () => {
  const { controller } = setup({ error: new Error("expired") });
  expect(await controller.verifyCurrentSession()).toBe(false);
});

test("ordinary session cannot authorize recovery, but a verified early recovery event can", async () => {
  const { controller, emit } = setup({ code: null });
  emit("SIGNED_IN", session());
  expect(await controller.verifyCurrentSession()).toBe(false);
  emit("PASSWORD_RECOVERY", session());
  expect(await controller.verifyCurrentSession()).toBe(true);
  emit("TOKEN_REFRESHED", session("alice", "a", "two"));
  expect(controller.isValid()).toBe(true);
  emit("SIGNED_OUT", null);
  expect(controller.isValid()).toBe(false);
});

test("recovery grant is cleared for another session, even for the same user", async () => {
  const { controller, emit } = setup();
  await controller.ready;
  emit("SIGNED_IN", session("alice", "another-session"));
  expect(controller.isValid()).toBe(false);
});

test("recovery grant expires and is cleared after use", async () => {
  const { controller, advance } = setup();
  await controller.ready;
  advance(15 * 60 * 1000 + 1);
  expect(await controller.verifyCurrentSession()).toBe(false);
  controller.clear();
  expect(controller.isValid()).toBe(false);
});

test("recovery event outside the reset screen cannot authorize the form", async () => {
  const { controller, emit } = setup({ code: null, onPage: false });
  emit("PASSWORD_RECOVERY", session());
  expect(await controller.verifyCurrentSession()).toBe(false);
});
