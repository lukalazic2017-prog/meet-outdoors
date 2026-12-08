import React,{useCallback,useEffect,useRef,useState} from "react";
import {CheckCircle2,ClipboardCheck,Clock,AlertTriangle,RefreshCw,XCircle} from "lucide-react";
import {supabase} from "../supabaseClient";
import "./MarketplaceOutcome.css";

export const outcomeLabels={awaiting:"Čeka potvrdu obe strane",one_report:"Čeka potvrdu druge strane",realized:"Realizovano — potvrđeno",not_realized:"Nije realizovano — potvrđeno",conflict:"Izjave se ne poklapaju"};
export const reportLabel=value=>value==="realized"?"Realizovano":value==="not_realized"?"Nije realizovano":"Još nije potvrđeno";

export default function MarketplaceOutcome({responseId}){
  const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[choice,setChoice]=useState(null);
  const requestSeq=useRef(0),saving=useRef(false);
  const load=useCallback(async()=>{
    const seq=++requestSeq.current;
    setLoading(true);setError("");
    try{const {data,error}=await supabase.rpc("get_marketplace_outcome",{p_response_id:responseId});if(error)throw error;if(seq===requestSeq.current){setData(data);setChoice(null);}}
    catch{if(seq===requestSeq.current){setData(null);setError("Ishod dogovora trenutno nije dostupan.");}}
    finally{if(seq===requestSeq.current)setLoading(false);}
  },[responseId]);
  const invalidate=useCallback(()=>{requestSeq.current+=1;},[]);
  useEffect(()=>{if(responseId)load();return invalidate;},[responseId,load,invalidate]);
  if(!responseId)return null;
  async function report(){
    if(!choice||saving.current)return;
    saving.current=true;setBusy(true);setError("");
    try{
      const {data,error}=await supabase.rpc("report_marketplace_outcome",{p_response_id:responseId,p_outcome:choice});
      if(error)throw error;
      if(!data?.status||data.own_outcome!==choice)throw new Error("Nema potvrde baze");
      setData(data);setChoice(null);
    }catch{setError("Potvrda nije sačuvana. Osveži status i pokušaj ponovo.");}
    finally{saving.current=false;setBusy(false);}
  }
  const final=["realized","not_realized"].includes(data?.status);
  return <section className="marketOutcome" aria-label="Ishod dogovora">
    <div className="marketOutcomeHead"><span><ClipboardCheck size={21}/></span><div><small>ISHOD DOGOVORA</small><h3>Da li je dogovor realizovan?</h3></div><button type="button" aria-label="Osveži ishod" disabled={loading||busy} onClick={load}><RefreshCw size={17}/></button></div>
    {loading?<p role="status">Proveravamo status…</p>:<>
      {error&&<p role="alert" className="marketOutcomeError">{error}</p>}
      {data&&<>
        <div className={`marketOutcomeStatus ${data.status}`}>{data.status==="realized"?<CheckCircle2 size={18}/>:data.status==="not_realized"?<XCircle size={18}/>:data.status==="conflict"?<AlertTriangle size={18}/>:<Clock size={18}/>}<strong>{outcomeLabels[data.status]||"Nepoznat status"}</strong></div>
        <div className="marketOutcomeParties"><div><small>Korisnik</small><strong>{reportLabel(data.user_outcome)}</strong></div><div><small>Domaćin</small><strong>{reportLabel(data.host_outcome)}</strong></div></div>
        {!final&&<><p>{data.status==="conflict"?"Izjave se razlikuju. Ako je došlo do greške, možeš ispraviti svoj odgovor.":"Označi ishod tek kada se dogovor zaista završi. Kada obe strane potvrde isti ishod, status će biti konačan."}</p>
          {!choice?<div className="marketOutcomeActions"><button type="button" className="realized" disabled={busy||data.own_outcome==="realized"} onClick={()=>setChoice("realized")}><CheckCircle2 size={17}/> Realizovano</button><button type="button" disabled={busy||data.own_outcome==="not_realized"} onClick={()=>setChoice("not_realized")}><XCircle size={17}/> Nije realizovano</button></div>:<div className="marketOutcomeConfirm"><strong>Potvrđuješ: {reportLabel(choice).toLowerCase()}?</strong><p>Druga strana će dobiti obaveštenje. Nakon saglasnosti obe strane, ishod je zaključan.</p><div className="marketOutcomeActions"><button type="button" disabled={busy} onClick={()=>setChoice(null)}>Nazad</button><button type="button" className="realized" disabled={busy} onClick={report}>{busy?"Čuvanje…":"Potvrdi ishod"}</button></div></div>}
        </>}
        <small className="marketOutcomeNote">Ovo je evidencija ishoda, ne potvrda uplate niti nova rezervacija.</small>
      </>}
    </>}
  </section>;
}
