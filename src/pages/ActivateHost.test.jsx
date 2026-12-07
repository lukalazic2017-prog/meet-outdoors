import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import ActivateHost from "./ActivateHost";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";

jest.mock("../context/AuthContext",()=>({useAuth:jest.fn()}));
jest.mock("../i18n",()=>({useLanguage:()=>({language:"sr"})}));
jest.mock("../supabaseClient",()=>({supabase:{auth:{verifyOtp:jest.fn(),getUser:jest.fn(),updateUser:jest.fn()},rpc:jest.fn()}}));
const mockUser={id:"host",email:"host@example.invalid",email_confirmed_at:"2026-12-07"};
const invitation={id:"invite",email:mockUser.email,profile:{full_name:"Test host",city:"Niš"},listings:[]};
const mockReload=jest.fn().mockResolvedValue();
function mount(){render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><ActivateHost/></MemoryRouter>);}
beforeEach(()=>{
  jest.clearAllMocks();window.history.replaceState(null,"","/activate-host");
  useAuth.mockReturnValue({profile:{hostInvitation:invitation},user:mockUser,loading:false,reloadAuth:mockReload,logout:jest.fn()});
  supabase.auth.getUser.mockResolvedValue({data:{user:mockUser},error:null});
  supabase.auth.updateUser.mockResolvedValue({error:null});
  supabase.rpc.mockResolvedValue({error:null});
});
test("a link is only consumed after an intentional confirmation click",async()=>{
  window.history.replaceState(null,"","/activate-host#token_hash=abcdefghijklmnopqrstuvwxyz123456&type=invite");
  supabase.auth.verifyOtp.mockResolvedValue({data:{session:{user:mockUser}},error:null});
  mount();
  expect(supabase.auth.verifyOtp).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Potvrdi e-mail i nastavi"}));
  await waitFor(()=>expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({token_hash:"abcdefghijklmnopqrstuvwxyz123456",type:"invite"}));
  await screen.findByText("Test host");
  expect(window.location.hash).toBe("");
});
test("the host must accept each document and set a matching password",async()=>{
  mount();
  const button=screen.getByRole("button",{name:"Aktiviraj nalog i potvrdi ponude"});
  expect(button).toBeDisabled();
  const checks=screen.getAllByRole("checkbox");
  expect(checks).toHaveLength(4);
  for(const check of checks)fireEvent.click(check);
  fireEvent.change(screen.getByLabelText("Nova lozinka"),{target:{value:"new-pass-123"}});
  fireEvent.change(screen.getByLabelText("Ponovi lozinku"),{target:{value:"new-pass-123"}});
  fireEvent.click(button);
  await waitFor(()=>expect(supabase.auth.updateUser).toHaveBeenCalledWith({password:"new-pass-123"}));
  await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith("activate_my_host_invitation",{p_terms:true,p_privacy:true,p_host_terms:true,p_safety:true}));
});
