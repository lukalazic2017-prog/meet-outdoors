import React,{useState} from "react";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
import {invoiceHtml} from "../utils/invoiceDocument";

export default function InvoiceDocument({invoiceId}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function show(){
  // Open synchronously so browsers do not block the print window.
  const printWindow=window.open("","_blank");
  if(!printWindow){setError("Dozvolite otvaranje novog prozora za PDF.");return;}
  printWindow.opener=null;
  setBusy(true);setError("");
  try{
   const {data,error}=await supabase.rpc("get_invoice_document",{p_invoice_id:invoiceId});
   if(error)throw error;if(!data)throw Error("Obračun nije dostupan.");
   printWindow.document.open();printWindow.document.write(invoiceHtml(data));printWindow.document.close();
   printWindow.focus();
   // User explicitly chooses print or Save as PDF using browser's native dialog.
  }catch(e){printWindow.close();setError(e.message);}finally{setBusy(false);}
 }
 return <span style={{display:"inline-grid",gap:4}}><button type="button" disabled={busy} onClick={show}><Localized text="Prikaži / sačuvaj PDF" /></button>{error&&<small role="alert">{error}</small>}</span>;
}
