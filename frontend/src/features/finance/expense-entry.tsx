"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { request } from "@/lib/api/browser";

export const receipts = { INVOICE: "Factura", TICKET: "Ticket", NONE: "Sin comprobante" };
type Kind = keyof typeof receipts;
const initial = { amount:"", mode:"included", tax:"", recovery:"yes", lost:"", kind:"" as Kind|"", files:[] as File[] };
type Entry = typeof initial;

function cents(value:string) {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) return -1n;
  const [whole,fraction=""] = value.split(".");
  return BigInt(whole + fraction.padEnd(2,"0"));
}
function decimal(n:bigint) {
  return String(n/100n)+"."+String(n%100n).padStart(2,"0");
}
function money(value:string) {
  return "$"+value.replace(/\B(?=(\d{3})+\.)/g,",");
}
export function calculate(entry:Entry) {
  const amount = cents(entry.amount);
  if (amount <= 0n) return null;
  const net = entry.mode==="included" ? (amount*100n+58n)/116n : amount;
  const tax = entry.mode==="included" ? amount-net : entry.mode==="added" ? (net*16n+50n)/100n :
    entry.mode==="custom" ? cents(entry.tax) : 0n;
  const lost = !tax || entry.recovery==="yes" ? 0n : entry.recovery==="no" ? tax : cents(entry.lost);
  if (tax<0n || lost<0n || lost>tax || net+tax>=100000000000000n) return null;
  return {netAmount:decimal(net),taxAmount:decimal(tax),nonRecoverableTax:decimal(lost),
    total:decimal(net+tax),cost:decimal(net+lost)};
}

export function useExpenseEntry(projectId?:string) {
  const [entry,set] = useState(initial);
  const [pending,save] = useState<{id:string; files:File[]}|null>(null);
  const [busy,waiting] = useState(false);
  const qc = useQueryClient();
  const result = calculate(entry);
  const error = !result ? "Revisa el importe y el IVA. La parte no recuperable no puede superar el IVA." :
    !entry.kind ? "Elige el tipo de comprobante." :
    entry.files.some(f=>!f.size || f.size>25*1024*1024 || !/\.(pdf|xml|png|jpe?g|webp)$/i.test(f.name)) ?
    "Elige archivos válidos de hasta 25 MiB cada uno." : "";
  const input = result && entry.kind && !error ? { receiptType:entry.kind,netAmount:result.netAmount,
    taxAmount:result.taxAmount,nonRecoverableTax:result.nonRecoverableTax } : null;
  function reset(){set(initial);save(null)}
  async function attach(id:string,files=entry.files) {
    waiting(true);
    try {
      for (const [index,file] of files.entries()) {
        const body = new FormData();
        body.set("file",file);
        if(projectId){ body.set("classification","FINANCIAL");body.set("expenseId",id) }
        try {
          await request(projectId ? "/api/projects/"+projectId+"/documents" : "/api/general-expenses/"+id+"/receipts",
            {method:"POST",body});
        } catch {
          save({id,files:files.slice(index)});
          return false;
        }
      }
      reset();
      return true;
    } finally {
      waiting(false);
      if(files.length) void qc.invalidateQueries({predicate:q=>q.queryKey.includes("documents") || q.queryKey.includes("operations")});
    }
  }
  function recovery(done:()=>void) {
    if(!pending) return null;
    return <div role="alert" className="space-y-3 rounded-lg border p-4 text-sm">
      <strong>Gasto guardado. Quedan archivos sin confirmar.</strong>
      <p>{pending.files.map(f=>f.name).join(", ")}. Revisa el formato y la conexión. El reintento solo envía archivos.</p>
      <input type="file" multiple aria-label="Reemplazar archivos pendientes" onChange={e=>{
        const files=Array.from(e.target.files??[]);if(files.length)save({...pending,files})
      }} disabled={busy}/>
      <button type="button" className="block underline" disabled={busy} onClick={async()=>{
        if(await attach(pending.id,pending.files))done()
      }}>Reintentar adjuntos</button>
      <button type="button" disabled={busy} onClick={()=>{reset();done()}}>Cerrar sin los archivos pendientes</button>
    </div>
  }
  return {input,error,attach,reset,recovery,fields:<ExpenseFields entry={entry} update={patch=>set(prev=>({...prev,...patch}))}/>};
}

const cls="mt-1 block min-h-11 w-full rounded-md border border-border bg-white px-2";
function ExpenseFields({entry:e,update}:{entry:Entry;update:(patch:Partial<Entry>)=>void}) {
  const r=calculate(e);
  const number=(key:"amount"|"tax"|"lost",label:string)=><label>{label}
    <input className={cls} required inputMode="decimal" placeholder="0.00" value={e[key]}
      onChange={ev=>update({[key]:ev.target.value})}/></label>;
  return <section className="col-span-full grid gap-3 text-sm sm:grid-cols-2">
    <label>IVA<select className={cls} value={e.mode} onChange={ev=>update({mode:ev.target.value,recovery:"yes",lost:"",tax:""})}>
      <option value="included">IVA incluido (16%)</option><option value="added">Más IVA (16%)</option>
      <option value="none">Sin IVA desglosado</option><option value="custom">Personalizado</option>
    </select></label>
    {number("amount",["added","custom"].includes(e.mode)?"Subtotal antes de IVA":"Importe total (MXN)")}
    {e.mode==="custom" && number("tax","IVA en pesos")}
    {e.mode!=="none" && <label>¿El IVA es recuperable?
      <select className={cls} value={e.recovery} onChange={ev=>update({recovery:ev.target.value})}>
        <option value="yes">Sí</option><option value="no">No</option><option value="partial">Parcialmente</option>
      </select></label>}
    {e.mode!=="none" && e.recovery==="partial" && number("lost","IVA no recuperable en pesos")}
    <label>Comprobante<select className={cls} required value={e.kind}
      onChange={ev=>update({kind:ev.target.value as Kind,files:[]})}>
      <option value="">Selecciona una opción</option>
      {Object.entries(receipts).map(([k,v])=><option key={k} value={k}>{v}</option>)}
    </select></label>
    {e.kind && e.kind!=="NONE" && <label className="col-span-full">Adjuntar PDF, XML de factura o fotos (opcional, 25 MiB por archivo)
      <input key={e.kind} type="file" multiple accept=".pdf,.xml,.jpg,.jpeg,.png,.webp" className="block w-full py-2"
        onChange={ev=>update({files:Array.from(ev.target.files??[])})}/></label>}
    {e.kind && e.kind!=="INVOICE" && e.mode!=="none" && <p className="col-span-full">Si el proveedor no desglosó IVA, selecciona «Sin IVA desglosado».</p>}
    <div aria-live="polite" className="col-span-full grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
      {r ? <><span>Subtotal {money(r.netAmount)}</span><span>IVA {money(r.taxAmount)}</span>
        <strong>Total {money(r.total)}</strong><strong>Costo {money(r.cost)}</strong></> :
        e.amount && "Revisa los importes. Usa hasta dos decimales y verifica el IVA no recuperable."}
    </div>
  </section>
}
