import React from "react";
import { render,screen,fireEvent,waitFor } from "@testing-library/react";
import { MemoryRouter,Routes,Route } from "react-router-dom";
import CreateRequest from "./CreateRequest";
import Notifications from "./Notifications";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";

jest.mock("../supabaseClient",()=>({supabase:{rpc:jest.fn(),from:jest.fn(),channel:jest.fn(),removeChannel:jest.fn()}}));
jest.mock("../context/AuthContext",()=>({useAuth:jest.fn()}));
const future={v7_startTransition:true,v7_relativeSplatPath:true};
beforeEach(()=>{
 jest.clearAllMocks();
 useAuth.mockReturnValue({user:{id:"traveler"},loading:false});
});
test("a service demand follows three steps and submits the exact per-person amount",async()=>{
 supabase.rpc.mockResolvedValue({data:{success:true,intent_id:"demo",hosts_notified:2},error:null});
 render(<MemoryRouter future={future}><Routes><Route path="/" element={<CreateRequest/>}/><Route path="/agent/request/:id" element={<h1>Objavljena potražnja</h1>}/></Routes></MemoryRouter>);
 fireEvent.click(screen.getByRole("button",{name:/^Usluga/}));
 fireEvent.change(screen.getByLabelText("Šta tačno tražiš?"),{target:{value:"Vodič"}});
 fireEvent.change(screen.getByLabelText("Gde želiš da ideš?"),{target:{value:"Tara"}});
 fireEvent.click(screen.getByRole("button",{name:"Nastavi"}));
 fireEvent.change(screen.getByLabelText("Broj osoba"),{target:{value:"3"}});
 fireEvent.change(screen.getByLabelText("Budžet po osobi"),{target:{value:"12.35"}});
 fireEvent.change(screen.getByLabelText("Valuta"),{target:{value:"EUR"}});
 fireEvent.click(screen.getByRole("button",{name:"Nastavi"}));
 expect(screen.getByRole("heading",{name:"Još samo završni detalji."})).toBeInTheDocument();
 expect(screen.getAllByText(/37,05/).length).toBeGreaterThan(0);
 fireEvent.change(screen.getByLabelText("Dodatni detalji (opciono)"),{target:{value:"Početnici smo"}});
 fireEvent.click(screen.getByRole("button",{name:"Objavi potražnju"}));
 await screen.findByRole("heading",{name:"Objavljena potražnja"});
 expect(supabase.rpc).toHaveBeenCalledTimes(1);
 expect(supabase.rpc).toHaveBeenCalledWith("create_manual_outdoor_demand",expect.objectContaining({p_intent_type:"service",p_people_count:3,p_budget_per_person:12.35,p_currency:"EUR",p_activity:"Vodič",p_location_text:"Tara",p_notes:"Početnici smo"}));
});
test("does not claim publication when database fails",async()=>{
 supabase.rpc.mockResolvedValue({data:{success:false},error:null});
 render(<MemoryRouter future={future}><CreateRequest/></MemoryRouter>);
 fireEvent.click(screen.getByRole("button",{name:/^Smeštaj/}));
 fireEvent.click(screen.getByRole("button",{name:"Nastavi"}));
 fireEvent.click(screen.getByRole("button",{name:"Nastavi"}));
 fireEvent.click(screen.getByRole("button",{name:"Objavi potražnju"}));
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Zahtev nije potvrđen"));
 expect(screen.getByRole("button",{name:"Objavi potražnju"})).toBeEnabled();
});

test("notification inbox filters Marketplace and links service and rental demands to host details",async()=>{
 useAuth.mockReturnValue({profile:{id:"host",role:"host"},loading:false});
 const notifications=[
  {id:"1",type:"service_demand",title:"Potreban vodič",adventure_intent_id:"service",created_at:new Date().toISOString(),is_read:false},
  {id:"2",type:"rental_demand",title:"Potreban kajak",adventure_intent_id:"rental",created_at:new Date().toISOString(),is_read:true},
  {id:"3",type:"event_comment",title:"Komentar na avanturu",event_id:"1",created_at:new Date().toISOString(),is_read:false}
 ];
 const q={select:jest.fn(()=>q),eq:jest.fn(()=>q),order:jest.fn(async()=>({data:notifications,error:null}))};
 const channel={on:jest.fn(()=>channel),subscribe:jest.fn(()=>channel)};
 supabase.from.mockReturnValue(q);
 supabase.channel.mockReturnValue(channel);
 render(<MemoryRouter future={future}><Notifications/></MemoryRouter>);
 await screen.findByRole("heading",{name:"Potreban vodič"});
 expect(screen.getByRole("link",{name:/Potreban vodič/})).toHaveAttribute("href","/host/demand/service");
 expect(screen.getByRole("link",{name:/Potreban kajak/})).toHaveAttribute("href","/host/demand/rental");
 fireEvent.click(screen.getByRole("button",{name:/^Marketplace/}));
 expect(screen.queryByRole("heading",{name:"Komentar na avanturu"})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:/^Nepročitano/}));
 expect(screen.queryByRole("heading",{name:"Potreban kajak"})).not.toBeInTheDocument();
 expect(screen.getByRole("heading",{name:"Potreban vodič"})).toBeInTheDocument();
});

test("ski school requests can publish accommodation independently in one atomic call",async()=>{
 supabase.rpc.mockResolvedValue({data:{success:true,intent_id:"ski",stay_intent_id:"stay",hosts_notified:1},error:null});
 render(<MemoryRouter future={future}><Routes><Route path="/" element={<CreateRequest/>}/><Route path="/my-requests" element={<h1>Moje potražnje</h1>}/></Routes></MemoryRouter>);
 fireEvent.click(screen.getByRole("button",{name:/^Ski časovi/}));
 fireEvent.change(screen.getByLabelText("Za koga"),{target:{value:"children"}});
 fireEvent.change(screen.getByLabelText("Nivo znanja"),{target:{value:"beginner"}});
 fireEvent.change(screen.getByLabelText("Broj časova (opciono)"),{target:{value:"5"}});
 fireEvent.click(screen.getByLabelText("Potreban mi je i smeštaj"));
 fireEvent.change(screen.getByLabelText("Gde želiš da ideš?"),{target:{value:"Divčibare"}});
 fireEvent.click(screen.getByRole("button",{name:"Nastavi"}));
 fireEvent.change(screen.getByLabelText("Broj polaznika ski časova"),{target:{value:"2"}});
 fireEvent.change(screen.getByLabelText("Broj gostiju"),{target:{value:"4"}});
 fireEvent.change(screen.getByLabelText("Budžet po osobi"),{target:{value:"1000"}});
 fireEvent.change(screen.getByLabelText("Budžet smeštaja po osobi (RSD)"),{target:{value:"3000"}});
 fireEvent.click(screen.getByRole("button",{name:"Nastavi"}));
 fireEvent.click(screen.getByRole("button",{name:"Objavi 2 potražnje"}));
 await screen.findByRole("heading",{name:"Moje potražnje"});
 expect(supabase.rpc).toHaveBeenCalledTimes(1);
 expect(supabase.rpc).toHaveBeenCalledWith("create_ski_trip_demands",expect.objectContaining({p_activity:"Časovi skijanja · Deca · Početnici · 5 časova",p_people_count:2,p_stay_people:4,p_budget_per_person:1000,p_stay_budget:3000,p_location_text:"Divčibare"}));
});
