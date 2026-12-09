import React from "react";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {MemoryRouter,Routes,Route} from "react-router-dom";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";
import AdminMarketplace from "./AdminMarketplace";
import MarketplaceOutcome from "../components/MarketplaceOutcome";
jest.mock("../context/AuthContext",()=>({useAuth:jest.fn()}));
jest.mock("../supabaseClient",()=>({supabase:{rpc:jest.fn()}}));
const future={v7_startTransition:true,v7_relativeSplatPath:true};
const d={id:"d",activity:"Skijanje",intent_type:"mixed",status:"matched",stage:"awaiting",requester:{full_name:"Klijent",username:"klijent"},location_text:"Tara",people_count:2,budget_per_person:50,currency:"EUR",revision:1,created_at:"2026-12-01T10:00:00Z",offers_count:1,pending_count:0};
const o={id:"o",host:{full_name:"Vodič",username:"vodic"},message:"Ručno kreirana ponuda",status:"accepted",currency:"EUR",proposed_price:40,intent_revision:1,created_at:"2026-12-01T11:00:00Z",outcome:{status:"awaiting"}};
beforeEach(()=>{jest.clearAllMocks();useAuth.mockReturnValue({isAdmin:true,loading:false});});
test("admin list reveals offer details and differentiates accepted from realized",async()=>{
 supabase.rpc.mockImplementation((method)=>Promise.resolve(method==="admin_marketplace_list"?{data:{summary:{total:1,awaiting:1,offers:1,hosts_sent:1,realized:0,matched:1},filtered_total:1,items:[d]},error:null}:{data:{...d,offers:[o],notified_hosts:3},error:null}));
 render(<MemoryRouter future={future}><AdminMarketplace/></MemoryRouter>);
 await screen.findByRole("heading",{name:"Skijanje"});
 fireEvent.click(screen.getByRole("button",{name:/^Detalji/}));
 expect(await screen.findByText("Ručno kreirana ponuda")).toBeInTheDocument();
 expect(screen.getByText("Prihvaćena")).toBeInTheDocument();
 expect(screen.getAllByText("Čeka potvrdu obe strane").length).toBeGreaterThan(0);
 expect(supabase.rpc).toHaveBeenCalledWith("admin_marketplace_detail",{p_intent_id:"d"});
 fireEvent.change(screen.getByLabelText("Status"),{target:{value:"no_offers"}});
 await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith("admin_marketplace_list",expect.objectContaining({p_stage:"no_offers"})));
});
test("nonadmin is redirected without loading private marketplace data",async()=>{
 useAuth.mockReturnValue({isAdmin:false,loading:false});
 render(<MemoryRouter future={future}><Routes><Route path="/" element={<AdminMarketplace/>}/><Route path="/admin-login" element={<h1>Admin prijava</h1>}/></Routes></MemoryRouter>);
 expect(await screen.findByRole("heading",{name:"Admin prijava"})).toBeInTheDocument();
 expect(supabase.rpc).not.toHaveBeenCalled();
});
test("report buttons require explicit confirmation and show pending second-party confirmation",async()=>{
 supabase.rpc.mockImplementation(method=>Promise.resolve(method==="get_marketplace_outcome"?{data:{status:"awaiting",party:"user"},error:null}:{data:{status:"one_report",party:"user",own_outcome:"realized",user_outcome:"realized"},error:null}));
 render(<MarketplaceOutcome responseId="o"/>);
 await screen.findByText("Čeka potvrdu obe strane");
 fireEvent.click(screen.getByRole("button",{name:"Realizovano",exact:true}));
 expect(supabase.rpc).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole("button",{name:"Potvrdi ishod"}));
 await screen.findByText("Čeka potvrdu druge strane");
 expect(supabase.rpc).toHaveBeenCalledWith("report_marketplace_outcome",{p_response_id:"o",p_outcome:"realized"});
});
test("both parties agreed, outcome cannot be submitted again",async()=>{
 supabase.rpc.mockResolvedValue({data:{status:"realized",user_outcome:"realized",host_outcome:"realized",own_outcome:"realized"},error:null});
 render(<MarketplaceOutcome responseId="o"/>);
 await screen.findByText("Realizovano — potvrđeno");
 expect(screen.queryByRole("button",{name:"Realizovano",exact:true})).not.toBeInTheDocument();
});
test("admin can recheck an open request without misleading claims when no host is available",async()=>{
 const open={...d,status:"open",stage:"no_offers",offers_count:0};
 supabase.rpc.mockImplementation((method)=>Promise.resolve(method==="admin_marketplace_list"?{data:{summary:{total:1,no_offers:1},filtered_total:1,items:[open]},error:null}:method==="admin_marketplace_redispatch"?{data:{eligible_hosts:0,new_notifications:0},error:null}:{data:{...open,offers:[],notified_hosts:0},error:null}));
 render(<MemoryRouter future={future}><AdminMarketplace/></MemoryRouter>);
 await screen.findByRole("heading",{name:"Skijanje"});
 fireEvent.click(screen.getByRole("button",{name:/^Detalji/}));
 fireEvent.click(await screen.findByRole("button",{name:"Proveri i obavesti"}));
 expect(await screen.findByText(/Trenutno nema odgovarajućih domaćina/)).toBeInTheDocument();
 expect(supabase.rpc).toHaveBeenCalledWith("admin_marketplace_redispatch",{p_intent_id:"d"});
});
