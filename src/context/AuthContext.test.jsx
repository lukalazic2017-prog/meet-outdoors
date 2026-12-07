import { act, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext";
import { supabase } from "../supabaseClient";

jest.mock("../supabaseClient", () => ({
  passwordRecovery: { ready: Promise.resolve() },
  supabase: {
    auth: { getSession: jest.fn(), onAuthStateChange: jest.fn(), signOut: jest.fn() },
    rpc: jest.fn(),
  },
}));

let onAuth;
let session;
const unsubscribe = jest.fn();
const profile = { id: "user-a", role: "host", account_status: "active" };
function Probe() {
  const auth = useAuth();
  return <div>{JSON.stringify({ loading: auth.loading, error: auth.authError, user: auth.user?.id, profile: auth.profile?.id, complete: !auth.needsProfileCompletion })}</div>;
}
const response = data => Promise.resolve({ data, error: null });
const mount = () => render(<AuthProvider><Probe /></AuthProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  session = { user: { id: "user-a" } };
  supabase.auth.getSession.mockImplementation(() => response({ session }));
  supabase.auth.onAuthStateChange.mockImplementation(cb => {
    onAuth = cb;
    return { data: { subscription: { unsubscribe } } };
  });
  supabase.rpc.mockImplementation(name => name === "get_my_profile" ? { single: () => response(profile) } : response(true));
});

test("a normal session loads the matching profile and completion", async () => {
  mount();
  await screen.findByText(/"loading":false,"error":false,"user":"user-a","profile":"user-a"/);
});

test("profile failure exits loading and exposes retry state, rather than forcing completion", async () => {
  supabase.rpc.mockReturnValue({ single: () => Promise.reject(new Error("offline")) });
  mount();
  await screen.findByText(/"loading":false,"error":true/);
  expect(screen.queryByText(/"profile":"user-a"/)).toBeNull();
});

test("an old profile request cannot restore identity after logout", async () => {
  let resolve;
  supabase.rpc.mockReturnValueOnce({ single: () => new Promise(r => { resolve = r; }) });
  mount();
  await waitFor(() => expect(resolve).toBeDefined());
  act(() => { session = null; onAuth("SIGNED_OUT", null); });
  await screen.findByText(/"loading":false,"error":false,"complete":true/);
  await act(async () => resolve({ data: profile, error: null }));
  expect(screen.queryByText(/"profile":"user-a"/)).toBeNull();
});

test("a mismatched profile never becomes an authorized account", async () => {
  supabase.rpc.mockReturnValue({ single: () => response({ ...profile, id: "wrong-account" }) });
  mount();
  await screen.findByText(/"loading":false,"error":true/);
  expect(screen.queryByText(/"profile":"wrong-account"/)).toBeNull();
});

test("pending invitations load only the signed-in owner's draft", async () => {
  const draft={id:"pending-invitation",email:"host@example.invalid",profile:{full_name:"Host"},listings:[]};
  supabase.rpc.mockImplementation(name=>name==="get_my_profile"?{single:()=>response({...profile,onboarding_required:true})}:response(name==="get_my_host_invitation"?draft:false));
  function PendingProbe(){
    const auth=useAuth();
    return <div>{JSON.stringify({loading:auth.loading,pending:auth.profile?.hostInvitation?.id,access:auth.hasAccess})}</div>;
  }
  render(<AuthProvider><PendingProbe/></AuthProvider>);
  await screen.findByText('{"loading":false,"pending":"pending-invitation","access":false}');
});

test("profile completion alone does not grant access without legal consent", async () => {
  function AccessProbe(){const auth=useAuth();return <div>{JSON.stringify({loading:auth.loading,access:auth.hasAccess})}</div>;}
  render(<AuthProvider><AccessProbe/></AuthProvider>);
  await screen.findByText('{"loading":false,"access":false}');
});
