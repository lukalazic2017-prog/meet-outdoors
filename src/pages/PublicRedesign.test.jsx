import React from "react";
import { render,screen,fireEvent,waitFor } from "@testing-library/react";
import { MemoryRouter,Routes,Route } from "react-router-dom";
import OfferCatalog,{catalogPrice} from "./OfferCatalog";
import PublicOfferGallery from "./PublicOfferGallery";
import Marketplace from "./Marketplace";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";

jest.mock("../supabaseClient",()=>({supabase:{from:jest.fn(),rpc:jest.fn()}}));
jest.mock("../context/AuthContext",()=>({useAuth:jest.fn()}));
const router={v7_startTransition:true,v7_relativeSplatPath:true};
const host={id:"h",username:"guide",full_name:"Tara vodiči",avatar_url:"/host.jpg"};
const offers=[
 {id:"kayak",host_id:"h",title:"Kajak",category:"Voda",location:"Tara",price_from:1750.5,currency:"RSD",created_at:"2026-12-01"},
 {id:"bike",host_id:"h",title:"Bicikl",category:"Biciklizam",location:"Zlatibor",price_on_request:true,created_at:"2026-12-02"},
 {id:"inactive",host_id:"blocked",title:"Skrivena oprema",category:"Voda",location:"Tara"}
];
beforeEach(()=>{
 jest.clearAllMocks();
 supabase.from.mockImplementation(table=>{
  const q={select:jest.fn(()=>q),eq:jest.fn(()=>q),order:jest.fn(()=>q),then:fn=>Promise.resolve({data:table==="profiles"?[host]:offers,error:null}).then(fn)};
  return q;
 });
});
test("rental catalog shows only eligible host offers, filters and opens detail",async()=>{
 render(<MemoryRouter future={router}><Routes><Route path="/" element={<OfferCatalog kind="rental"/>}/><Route path="/rental/:id" element={<h1>Detalj opreme</h1>}/></Routes></MemoryRouter>);
 await screen.findByRole("heading",{name:"Kajak"});
 expect(screen.queryByText("Skrivena oprema")).not.toBeInTheDocument();
 expect(screen.getByText("Cena na upit")).toBeInTheDocument();
 fireEvent.change(screen.getByLabelText("Kategorija"),{target:{value:"Voda"}});
 expect(screen.queryByRole("heading",{name:"Bicikl"})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Obriši filtere"}));
 fireEvent.change(screen.getByLabelText("Pretraga"),{target:{value:"Zlatibor"}});
 expect(screen.queryByRole("heading",{name:"Kajak"})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("link",{name:"Detalji →"}));
 expect(screen.getByRole("heading",{name:"Detalj opreme"})).toBeInTheDocument();
});
test("price respects the actual currency, decimals, zero and inquiry flag",()=>{
 expect(catalogPrice(offers[0])).toMatch(/1[.\s]750,50.*RSD/);
 expect(catalogPrice({price_from:0,currency:"EUR"})).toMatch(/0/);
 expect(catalogPrice({price_on_request:true,price_from:12,currency:"EUR"})).toBe("Cena na upit");
});
test("shared gallery keeps the original selected index and count",()=>{
 const open=jest.fn();
 render(<PublicOfferGallery photos={["/a.jpg","/b.jpg","/c.jpg","/d.jpg"]} title="Brvnara" location="Tara" category="Smeštaj" summary="Cena na upit" onOpen={open}/>);
 expect(screen.getByRole("heading",{name:"Brvnara"})).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Otvori fotografiju 3"}));
 expect(open).toHaveBeenCalledWith(2);
 fireEvent.click(screen.getByRole("button",{name:/Sve fotografije · 4/}));
 expect(open).toHaveBeenCalledWith(0);
});
test("guests and travelers only load anonymous public cards, with a real signup hook",async()=>{
 useAuth.mockReturnValue({user:null,isHost:false,loading:false});
 supabase.rpc.mockResolvedValue({data:[{intent_type:"service",activity:"Skijanje",location_text:"Kopaonik",people_count:4,budget_per_person:6000,currency:"RSD",start_month:"2026-12",requester:{full_name:"Private Name",avatar_url:"/private.jpg"},id:"private-id"}],error:null});
 const {rerender}=render(<MemoryRouter future={router}><Marketplace/></MemoryRouter>);
 await screen.findByRole("heading",{name:"Skijanje"});
 expect(screen.getByRole("link",{name:"Postani domaćin"})).toHaveAttribute("href","/signup?role=host");
 expect(screen.getByRole("link",{name:"Postani domaćin i pošalji ponudu"})).toHaveAttribute("href","/signup?role=host");
 expect(screen.getByText(/24[.\s]000/)).toBeInTheDocument();
 expect(screen.queryByText("Private Name")).not.toBeInTheDocument();
 expect(screen.queryByAltText("")).not.toBeInTheDocument();
 for (const link of screen.getAllByRole("link")) expect(link).not.toHaveAttribute("href",expect.stringContaining("private-id"));
 expect(supabase.rpc).toHaveBeenCalledWith("get_public_marketplace_cards",{p_limit:18,p_offset:0});
 expect(supabase.from).not.toHaveBeenCalled();
 useAuth.mockReturnValue({user:{id:"traveler"},isHost:false,loading:false});
 rerender(<MemoryRouter future={router}><Marketplace/></MemoryRouter>);
 expect(screen.getByRole("link",{name:/Objavi potražnju/})).toHaveAttribute("href","/create-request");
 expect(screen.getByRole("link",{name:"Moje potražnje →"})).toHaveAttribute("href","/my-requests");
 await screen.findByRole("heading",{name:"Skijanje"});
 expect(supabase.rpc.mock.calls.every(([name])=>name==="get_public_marketplace_cards")).toBe(true);
});
test("host Marketplace filters response status, opens details and restores hidden requests",async()=>{
 useAuth.mockReturnValue({user:{id:"host"},isHost:true,loading:false});
 const demands=[{id:"a",activity:"Planinarenje",intent_type:"adventure",location_text:"Tara",people_count:4,currency:"EUR",budget_per_person:40,created_at:"2026-12-01",already_responded:false,requester:{full_name:"Marko Petrovic",avatar_url:"/marko.jpg"}},{id:"b",activity:"Brvnara",intent_type:"accommodation",location_text:"Tara",people_count:2,budget_per_person:5000,currency:"RSD",created_at:"2026-12-02",already_responded:true}];
 let hidden=[];
 supabase.rpc.mockImplementation((name,args)=>{
  if(name==="get_host_marketplace_cards")return Promise.resolve({data:demands.filter(d=>!hidden.includes(d.id)),error:null});
  if(name==="get_my_dismissed_demands")return Promise.resolve({data:hidden.map(intent_id=>({intent_id})),error:null});
  if(name==="reject_adventure_demand")hidden.push(args.p_intent_id);
  if(name==="restore_dismissed_demand")hidden=hidden.filter(id=>id!==args.p_intent_id);
  return Promise.resolve({data:{},error:null});
 });
 render(<MemoryRouter future={router}><Marketplace/></MemoryRouter>);
 await screen.findByRole("heading",{name:"Planinarenje"});
 expect(screen.getByText("Marko Petrovic")).toBeInTheDocument();
 expect(supabase.from).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Za tebe"}));
 await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith("get_host_marketplace_cards",{p_limit:18,p_offset:0,p_ranked:true}));
 await screen.findByRole("heading",{name:"Planinarenje"});
 fireEvent.click(screen.getByRole("button",{name:"Čekaju ponudu"}));
 expect(screen.queryByRole("heading",{name:"Brvnara"})).not.toBeInTheDocument();
 expect(screen.getByRole("link",{name:"Pošalji ponudu"})).toHaveAttribute("href","/host/demand/a");
 fireEvent.click(screen.getByRole("button",{name:"Sakrij ovu potražnju"}));
 await waitFor(()=>expect(screen.queryByRole("heading",{name:"Planinarenje"})).not.toBeInTheDocument());
 fireEvent.click(screen.getByRole("button",{name:/Sakriveno/}));
 fireEvent.click(await screen.findByRole("button",{name:"Vrati u pregled"}));
 await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith("restore_dismissed_demand",{p_intent_id:"a"}));
 fireEvent.click(screen.getByRole("button",{name:"Aktivno"}));
 expect(await screen.findByRole("heading",{name:"Planinarenje"})).toBeInTheDocument();
});
