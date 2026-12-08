import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Events from "./Events";
import EventDetails from "./EventDetails";
import { supabase } from "../supabaseClient";

jest.mock("../supabaseClient", () => ({supabase:{from:jest.fn(),rpc:jest.fn(),channel:jest.fn(),removeChannel:jest.fn()}}));
jest.mock("../context/AuthContext", () => ({useAuth:()=>({profile:null})}));
jest.mock("../seo/SeoHead", () => () => null);

const first = {
  id:"rafting", host_id:"host", title:"Rafting na Ibru", location:"Ušće", country:"Srbija",
  activities:["rafting"], booking_mode:"on_request", duration_minutes:360, start_date:"2027-06-01T10:00:00Z", end_date:"2027-06-01T16:00:00Z",
  capacity:12, min_participants:4, price:4500, currency:"RSD",
  cover_url:"/cover.jpg", gallery_urls:["/two.jpg","/three.jpg","/four.jpg"],
  included_items:["Oprema","Vodič"], description:"Vođeni spust rekom.", is_active:true, created_at:"2026-12-01"
};
const second = {...first,id:"hike",title:"Planinarenje na Tari",location:"Tara",activities:["hiking"],price:35,currency:"EUR",duration_minutes:null,start_date:"2026-03-01T00:00:00Z",end_date:"2028-11-01T00:00:00Z"};
const host = {id:"host",username:"ibar-guide",full_name:"Ibar vodiči",avatar_url:"/avatar.jpg",role:"host"};
let bookingsOpen;
beforeEach(()=>{
  jest.clearAllMocks();bookingsOpen=true;
  supabase.from.mockImplementation(table=>{
    let id;
    const result=()=>({data:table==="events"?(id?[first,second].find(x=>x.id===id):[first,second]):table==="profiles"?host:[],error:null});
    const query={select:()=>query,eq:(_,value)=>{id=value;return query;},order:()=>query,single:()=>Promise.resolve(result()),then:fn=>Promise.resolve(result()).then(fn)};
    return query;
  });
  supabase.rpc.mockImplementation(name=>Promise.resolve({data:name==="get_event_booking_details"?[{booking_enabled:bookingsOpen,booking_mode:"on_request",price:4500,currency:"RSD",capacity:12,min_participants:4,package_id:"package"}]:[{available_capacity:6,scheduled_start_at:"2027-06-01T10:00:00Z",scheduled_end_at:"2027-06-01T16:00:00Z"}],error:null}));
  supabase.channel.mockReturnValue({on(){return this;},subscribe(){return this;}});
});
function renderPages(path="/events"){
  return render(<MemoryRouter initialEntries={[path]} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Routes><Route path="/events" element={<Events/>}/><Route path="/event/:id" element={<EventDetails/>}/></Routes></MemoryRouter>);
}
test("catalog displays offers, activity buttons, search, filter reset, and routes to details",async()=>{
  renderPages();
  await screen.findByRole("heading",{name:first.title});
  expect(screen.getByRole("heading",{name:second.title})).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Rafting",exact:true}));
  expect(screen.queryByRole("heading",{name:second.title})).not.toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Rafting",exact:true})).toHaveAttribute("aria-pressed","true");
  fireEvent.click(screen.getByRole("button",{name:"Obriši filtere"}));
  expect(screen.getByRole("heading",{name:second.title})).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"Tara"}});
  expect(screen.queryByRole("heading",{name:first.title})).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"Ibru"}});
  fireEvent.click(screen.getByRole("link",{name:/Rafting na Ibru/}));
  expect(await screen.findByRole("heading",{name:first.title,level:1})).toBeInTheDocument();
});
test("details display actual facts, gallery, host and reservation controls",async()=>{
  renderPages("/event/rafting");
  await screen.findByRole("heading",{name:first.title,level:1});
  expect(screen.getByRole("link",{name:/Ibar vodiči/})).toHaveAttribute("href","/h/ibar-guide");
  expect(screen.getByText("Oprema")).toBeInTheDocument();
  expect(screen.getByText("4–12 osoba")).toBeInTheDocument();
  expect(screen.getByText("Vođeni spust rekom.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"4 fotografije"}));
  let dialog=screen.getByRole("dialog",{name:"Fotografija 1 od 4"});
  fireEvent.click(within(dialog).getByRole("button",{name:"Sledeća fotografija"}));
  expect(screen.getByRole("dialog",{name:"Fotografija 2 od 4"})).toBeInTheDocument();
  fireEvent.keyDown(window,{key:"Escape"});
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  const booking=document.getElementById("event-booking");
  expect(within(booking).getByRole("link",{name:"Prijavi se za rezervaciju"})).toHaveAttribute("href","/login");
  fireEvent.change(within(booking).getByLabelText(/Željeni datum/),{target:{value:"2027-06-01T12:00"}});
  await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith("get_event_booking_availability",{p_event_id:"rafting",p_start_at:expect.any(String)}));
  expect(await within(booking).findByText("Slobodno mesta: 6")).toBeInTheDocument();
  fireEvent.change(within(booking).getByLabelText("Broj učesnika"),{target:{value:"2"}});
  expect(within(booking).getByText(/9[.\s]?000 RSD/)).toBeInTheDocument();
  expect(supabase.rpc.mock.calls.some(([name])=>name==="create_confirmed_booking")).toBe(false);
});
test("closed reservation is clearly shown with no booking form",async()=>{
  bookingsOpen=false;renderPages("/event/rafting");
  await screen.findByRole("heading",{name:"Dostupnost rezervacije"});
  const booking=document.getElementById("event-booking");
  expect(within(booking).getByText(/rezervacije još nisu otvorene/)).toBeInTheDocument();
  expect(within(booking).queryByRole("spinbutton")).not.toBeInTheDocument();
});

test("catalog does not interpret a request availability window as a fixed multi-day event",async()=>{
  renderPages();
  await screen.findByRole("heading",{name:second.title});
  const card=screen.getByRole("link",{name:/Planinarenje na Tari/});
  expect(within(card).getByText("Termin po dogovoru")).toBeInTheDocument();
  expect(card).not.toHaveTextContent("976 dana");
  fireEvent.change(screen.getByRole("combobox",{name:"Termin"}),{target:{value:"fixed"}});
  expect(screen.queryByRole("heading",{name:second.title})).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox",{name:"Termin"}),{target:{value:"agreement"}});
  expect(screen.getByRole("heading",{name:second.title})).toBeInTheDocument();
});
