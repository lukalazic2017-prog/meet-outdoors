

import { createClient } from "@supabase/supabase-js";
import { createRecoveryController, recoveryCodeAt } from "./utils/passwordRecovery";

const recoveryCode = recoveryCodeAt(new URL(window.location.href));

const supabaseUrl = "https://gvdhpruhnwzsnrjeekmd.supabase.co";

const supabaseKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd2ZGhwcnVobnd6c25yamVla21kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ4MDM3MjQsImV4cCI6MjA4MDM3OTcyNH0.-YeJcjryZ85aECWfY6Qb8DOPa6k2PdqJe4H6ujbiRJ8";

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !recoveryCode,
    flowType: "pkce",
  },
});
// Starts before React mounts, so a recovery event cannot be missed while
// the application is loading the profile or lazy-loading a route.
export const passwordRecovery = createRecoveryController(supabase.auth, {
  code: recoveryCode,
  onRecoveryPage: () => window.location.pathname === "/reset-password",
  cleanUrl: () => {
    if (window.location.pathname !== "/reset-password") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("code");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  },
});
