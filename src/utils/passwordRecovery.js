// The installed auth-js PKCE auto-initializer discards the recovery redirect
// type. Exchange the code once ourselves, only on the dedicated recovery URL.
export function recoveryCodeAt(url) {
  return url.pathname === "/reset-password" && !url.searchParams.has("error")
    ? url.searchParams.get("code")
    : null;
}

function sessionIdentity(session) {
  if (!session?.user?.id || !session.access_token) return null;
  // A session_id remains stable through token refresh, unlike the access token.
  // This is only a correlation key, never proof of authorization.
  try {
    const payload = JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.session_id) return session.user.id + ":" + payload.session_id;
  } catch {}
  return session.user.id + ":" + session.access_token;
}

export function createRecoveryController(auth, { code, onRecoveryPage, cleanUrl, now = Date.now }) {
  let approved = null;
  let expiresAt = 0;
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => listener());
  const clear = () => {
    approved = null;
    expiresAt = 0;
    notify();
  };
  const approve = session => {
    approved = sessionIdentity(session);
    expiresAt = now() + 15 * 60 * 1000;
    notify();
  };
  const isValid = () => !!approved && now() < expiresAt;
  const matches = session => isValid() && approved === sessionIdentity(session);

  auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY" && onRecoveryPage() && session?.user) {
      approve(session);
      cleanUrl();
    } else if (approved && (event === "SIGNED_OUT" || !matches(session))) {
      clear();
    }
  });

  const ready = (async () => {
    if (!code) return;
    try {
      const { data, error } = await auth.exchangeCodeForSession(code);
      if (!error && data?.redirectType === "PASSWORD_RECOVERY" && onRecoveryPage()) {
        approve(data.session);
      }
    } catch {
      // Invalid/expired codes must never unlock the password form.
    } finally {
      cleanUrl();
    }
  })();

  return {
    ready, clear, isValid, matches,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async verifyCurrentSession() {
      await ready;
      const { data, error } = await auth.getSession();
      return !error && matches(data?.session);
    },
  };
}
