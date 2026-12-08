import React from "react";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {MemoryRouter,Route,Routes} from "react-router-dom";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";
import {hasAdminLinkRequest,clearAdminLinkRequest,markAdminLinkRequested} from "../utils/adminEmailLogin";
import AdminLogin from "./AdminLogin";
jest.mock("../context/AuthContext",()=>({useAuth:jest.fn()}));
jest.mock("../supabaseClient",()=>({supabase:{auth:{signInWithOtp:jest.fn(),signInWithPassword:jest.fn()}}}));
jest.mock("../i18n",()=>({Localized:({text})=>text}));
const future={v7_startTransition:true,v7_relativeSplatPath:true};
function show(){
 return render(<MemoryRouter initialEntries={["/admin-login"]} future={future}><Routes>
   <Route path="/admin-login" element={<AdminLogin/>}/>
   <Route path="/admin/explore" element={<h1>Control Center otvoren</h1>}/>
 </Routes></MemoryRouter>);
}
beforeEach(()=>{
 jest.clearAllMocks();
 clearAdminLinkRequest();
 useAuth.mockReturnValue({user:null,isAdmin:false,loading:false,reloadAuth:jest.fn()});
});
test("email link is the default and requests an existing account without a password",async()=>{
 supabase.auth.signInWithOtp.mockResolvedValue({error:null});
 show();
 expect(screen.queryByLabelText("Lozinka")).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText("Email"),{target:{value:"USER@example.com"}});
 fireEvent.click(screen.getByRole("button",{name:"Pošalji link za prijavu"}));
 await screen.findByRole("status");
 expect(supabase.auth.signInWithOtp).toHaveBeenCalledWith({
   email:"user@example.com",options:{shouldCreateUser:false,emailRedirectTo:window.location.origin+"/admin-login"}
 });
 expect(hasAdminLinkRequest()).toBe(true);
 expect(screen.queryByText("Control Center otvoren")).not.toBeInTheDocument();
 expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
});
test("ordinary and inactive sessions cannot enter the admin panel",()=>{
 useAuth.mockReturnValue({user:{id:"user"},profile:{is_admin:true,account_status:"suspended"},isAdmin:false,loading:false});
 show();
 expect(screen.queryByText("Control Center otvoren")).not.toBeInTheDocument();
 expect(screen.getByText(/nema aktivan administratorski pristup/)).toBeInTheDocument();
});
test("active administrator session enters directly",async()=>{
 useAuth.mockReturnValue({user:{id:"admin"},isAdmin:true,loading:false});
 show();
 expect(await screen.findByText("Control Center otvoren")).toBeInTheDocument();
});
test("failed sending clears navigation hint and shows an actionable error",async()=>{
 supabase.auth.signInWithOtp.mockResolvedValue({error:{message:"too many requests"}});
 show();
 fireEvent.change(screen.getByLabelText("Email"),{target:{value:"user@example.com"}});
 fireEvent.click(screen.getByRole("button",{name:"Pošalji link za prijavu"}));
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Sačekaj minut"));
 expect(hasAdminLinkRequest()).toBe(false);
});
test("password login and recovery remain available",()=>{
 show();
 fireEvent.click(screen.getByRole("button",{name:"Prijavi se lozinkom"}));
 expect(screen.getByLabelText("Lozinka")).toBeInTheDocument();
 expect(screen.getByRole("link",{name:"Zaboravljena lozinka?"})).toHaveAttribute("href","/forgot-password");
});
test("navigation hint expires and contains no credentials",()=>{
 markAdminLinkRequested();
 expect(hasAdminLinkRequest()).toBe(true);
 localStorage.setItem("meetoutdoors.adminLinkRequestedAt",String(Date.now()-60*60*1000));
 expect(hasAdminLinkRequest()).toBe(false);
});
