import {clearMarketplaceDraft} from "../utils/marketplaceDraft";
import React, {
  createContext,
  useContext,
  useCallback,
  useRef,
  useEffect,
  useState,
} from "react";
import { supabase, passwordRecovery } from "../supabaseClient";
import { clearGoogleSignupRole } from "../utils/googleSignupIntent";

const AuthContext = createContext(null);

// Proverava samo obavezne podatke hosta; ne menja postojeću autorizaciju.
function getMissingHostFields(profile) {
  if (!profile || profile.role !== "host") return [];

  const filled = (value) => typeof value === "string" && value.trim().length > 0;
  const missing = [];

  if (!filled(profile.avatar_url)) missing.push("avatar");
  if (!filled(profile.cover_url)) missing.push("cover");
  if (!filled(profile.full_name)) missing.push("full_name");
  if (String(profile.bio || "").trim().length < 80) missing.push("bio");
  if (!filled(profile.city)) missing.push("city");
  if (!filled(profile.country)) missing.push("country");
  if (!filled(profile.public_location) ||
      !Number.isFinite(Number(profile.latitude)) ||
      !Number.isFinite(Number(profile.longitude)) ||
      profile.latitude == null || profile.longitude == null) {
    missing.push("public_location");
  }
  const purposes = Array.isArray(profile.host_purposes) ? profile.host_purposes : [];
  if (!purposes.length) missing.push("host_purposes");
  if (purposes.includes("adventures") &&
      (!Array.isArray(profile.activities) || !profile.activities.length)) {
    missing.push("activities");
  }
  if (!filled(profile.phone)) missing.push("phone");

  return missing;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileComplete, setProfileComplete] = useState(false);

  const [authError, setAuthError] = useState(false);
  const request = useRef(0);
  const currentAccount = useRef(null);
  const profileLoadFailed = useRef(false);
  const invalidate = useCallback(() => { ++request.current; }, []);

  const loadAuth = useCallback(async () => {
    const id = ++request.current;
    const active = () => id === request.current;
    setLoading(true);
    setAuthError(false);
    try {
      await passwordRecovery.ready;
      if (!active()) return;
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      const currentUser = data?.session?.user || null;
      if (!active()) return;
      if (currentAccount.current !== currentUser?.id) {
        setProfile(null);
        setProfileComplete(false);
      }
      currentAccount.current = currentUser?.id || null;
      setUser(currentUser);
      if (!currentUser) {
        profileLoadFailed.current = false;
        setProfile(null);
        setProfileComplete(false);
        return;
      }

      const {data: context,error: profileError}=await supabase.rpc("get_my_auth_context");
      const ownProfile=context?.profile;
      let completion=context?.complete;
      if (profileError || !ownProfile || ownProfile.id !== currentUser.id) throw new Error("Profile unavailable");
      if (!active()) return;
      let resolvedProfile = ownProfile;
      if (ownProfile.account_status === "suspended" && ownProfile.suspended_until &&
          new Date(ownProfile.suspended_until).getTime() <= Date.now()) {
        const { error: restoreError } = await supabase.rpc("restore_expired_suspensions");
        if (!active()) return;
        if (!restoreError) {
          const {data: refreshed,error: refreshError}=await supabase.rpc("get_my_auth_context");
          if (refreshError || refreshed?.profile?.id !== currentUser.id) throw new Error("Profile unavailable");
          resolvedProfile=refreshed.profile;
          completion=refreshed.complete;
        }
      }

      if (!active()) return;
      // A pending admin invitation is private and fetched only for its owner.
      if (resolvedProfile.onboarding_required) {
        const {data: invitation,error: invitationError}=await supabase.rpc("get_my_host_invitation");
        if (!active()) return;
        if (invitationError) throw invitationError;
        resolvedProfile={...resolvedProfile,hostInvitation:invitation||null};
      }
      if (typeof completion !== "boolean") throw new Error("Profile completeness unavailable");
      if (!active()) return;
      if (!resolvedProfile.onboarding_required || resolvedProfile.hostInvitation) clearGoogleSignupRole();
      profileLoadFailed.current = false;
      setProfile(resolvedProfile);
      setProfileComplete(completion === true);
    } catch {
      if (active()) {
        profileLoadFailed.current = true;
        setProfile(null);
        setProfileComplete(false);
        setAuthError(true);
      }
    } finally {
      if (active()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let timer;
    loadAuth();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // A refresh for the same account does not require remounting the UI.
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") &&
          currentAccount.current && currentAccount.current === session?.user?.id && !profileLoadFailed.current) return;
      if (event === "INITIAL_SESSION") return;
      invalidate(); // invalidate old in-flight reads immediately
      clearTimeout(timer);
      if (!session || currentAccount.current !== session.user?.id) {
        currentAccount.current = session?.user?.id || null;
        setUser(session?.user || null);
        setProfile(null);
        setProfileComplete(false);
      }
      setLoading(true);
      // Never make Supabase API calls inside the auth event callback.
      timer = setTimeout(loadAuth, 0);
    });
    return () => {
      clearTimeout(timer);
      invalidate();
      subscription.unsubscribe();
    };
  }, [loadAuth, invalidate]);

  async function logout() {
    invalidate();
    setLoading(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      clearGoogleSignupRole();
      clearMarketplaceDraft();
      currentAccount.current = null;
      profileLoadFailed.current = false;
      setUser(null);
      setProfile(null);
      setProfileComplete(false);
      setAuthError(false);
    } catch {
      // Do not claim sign-out succeeded if the server rejected it.
      setAuthError(true);
    } finally {
      setLoading(false);
    }
  }

  const accountStatus =
    profile?.account_status || "active";

  const isBanned =
    accountStatus === "banned";

  const isSuspended =
    accountStatus === "suspended";

  const missingHostFields = getMissingHostFields(profile);
  const needsHostProfileCompletion = profile?.role === "host" && missingHostFields.length > 0;
  const needsProfileCompletion = !!profile && !profile.is_admin && !profileComplete;

  const hasAccess =
    !loading && !authError &&
    !!user &&
    !!profile &&
    accountStatus === "active" && !profile.onboarding_required && !needsProfileCompletion &&
    profile.terms_accepted === true && profile.privacy_accepted === true && !!profile.legal_consent_at &&
    (profile.role !== "host" || (profile.host_terms_accepted === true && profile.safety_rules_accepted === true));


  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        authError,
        isLoggedIn: !!user,
        isHost:
          profile?.role === "host" &&
          accountStatus === "active",
        isUser:
          profile?.role === "user" &&
          accountStatus === "active",
        isAdmin:
          profile?.is_admin === true &&
          accountStatus === "active",
        accountStatus,
        isBanned,
        isSuspended,
        hasAccess,
        missingHostFields,
        needsHostProfileCompletion,
        needsProfileCompletion,
        logout,
        reloadAuth: loadAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
