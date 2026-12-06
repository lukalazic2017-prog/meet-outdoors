import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";
import { supabase } from "../supabaseClient";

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

  async function loadAuth() {
    setLoading(true);
    setProfileComplete(false);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    const currentUser = session?.user || null;
    setUser(currentUser);

    if (!currentUser) {
      setProfile(null);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .rpc("get_my_profile")
      .single();

    if (error) {
      console.error("Profile load error:", error);
      setProfile(null);
    } else {
      if (
        data.account_status === "suspended" &&
        data.suspended_until &&
        new Date(data.suspended_until).getTime() <= Date.now()
      ) {
        const { error: restoreError } = await supabase.rpc(
          "restore_expired_suspensions"
        );

        if (!restoreError) {
          const { data: refreshedProfile } = await supabase
            .rpc("get_my_profile")
      .single();

          setProfile(refreshedProfile || data);
        } else {
          setProfile(data);
        }
      } else {
        setProfile(data);
      }
    }

    const { data: complete, error: completionError } = await supabase.rpc("is_my_profile_complete");
    if (completionError) console.error("Profile completion check failed:", completionError);
    setProfileComplete(!completionError && complete === true);
    setLoading(false);
  }

  useEffect(() => {
    loadAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      setTimeout(() => loadAuth(), 0);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function logout() {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setProfileComplete(false);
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
    !!user &&
    !!profile &&
    accountStatus === "active" && !profile.onboarding_required && !needsProfileCompletion;


  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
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
