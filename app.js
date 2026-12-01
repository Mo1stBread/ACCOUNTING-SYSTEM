const SUPABASE_URL = "https://bztxlsjzpbcjyymqhdpf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ6dHhsc2p6cGJjanl5bXFoZHBmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0NzU5MzEsImV4cCI6MjEwODA1MTkzMX0.9oiDBBlbxxNepsgCApRckePOLs9lWbG5v8XxxmV72xQ";


(function(){
"use strict";
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let user=null;
let accounts=[], transactions=[], journalEntries=[];

function normalSide(t){return (t==="Asset"||t==="Expense")?"Debit":"Credit";}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function num(v){return parseFloat(String(v).replace(/[,\s₱]/g,""))||0;} // "44,237.50" -> 44237.5 (parseFloat alone gives 44)
function totalsRow(label,span,vals){ return `<tr class="totals"><td colspan="${span}">${label}</td>${vals.map(v=>`<td class="num">${money(v)}</td>`).join("")}</tr>`; }
function money(n){return "₱"+Number(n||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});}
function toast(m){const t=document.getElementById("toast");t.textContent=m;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2200);}
const ICONS={
  eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  alert:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>'
};
function iconBtn(icon,label,attrs,danger){ return `<button class="iconbtn${danger?" danger":""}${icon==="edit"?" edit":""}" ${attrs} title="${label}" aria-label="${label}">${ICONS[icon]}</button>`; }
function setBar(bar,state){ bar.classList.remove("good","bad"); if(state) bar.classList.add(state); }
// figs: [[label, value], ...] with values already escaped; ok: true | false | null
function renderBar(bar,figs,ok,status){
  const icon = ok===false ? ICONS.alert : "";
  bar.innerHTML=`<dl class="bb-figs">${figs.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`+
    (status?`<span class="bb-status">${icon}${status}</span>`:"");
  setBar(bar, ok===true?"good":ok===false?"bad":null);
}
function balanceStatus(diff){ return diff===0 ? "Balanced" : `Out of balance by ${money(Math.abs(diff))}`; }
function clearErr(id){document.getElementById("err-"+id).textContent="";document.getElementById(id).classList.remove("err");}
function setErr(id,m){document.getElementById("err-"+id).textContent=m;document.getElementById(id).classList.add("err");}

// ---------- Auth ----------
document.getElementById("authForm").addEventListener("submit", async (e)=>{
  e.preventDefault();
  const email=document.getElementById("authEmail").value.trim(), pass=document.getElementById("authPass").value;
  const {error}=await sb.auth.signInWithPassword({email,password:pass});
  if(error) document.getElementById("authErr").textContent=error.message;
});
document.getElementById("authSignUp").addEventListener("click", async ()=>{
  const email=document.getElementById("authEmail").value.trim(), pass=document.getElementById("authPass").value;
  if(pass.length<6){ document.getElementById("authErr").textContent="Password must be at least 6 characters."; return; }
  const {error}=await sb.auth.signUp({email,password:pass});
  document.getElementById("authErr").textContent = error ? error.message : "Account created. Check your email if confirmation is required, then sign in.";
});
document.getElementById("signOutBtn").addEventListener("click", async ()=>{ await sb.auth.signOut(); });

sb.auth.onAuthStateChange((event, session)=>{
  user = session ? session.user : null;
  if(user){ document.getElementById("authScreen").style.display="none"; document.getElementById("appScreen").style.display="flex"; boot(); }
  else{ document.getElementById("authScreen").style.display="flex"; document.getElementById("appScreen").style.display="none"; }
});

// ---------- Data layer ----------
async function boot(){
  await loadAll();
  renderAccounts();
  renderTransactionsTab();
  populateJeTxnSelect();
  document.getElementById("jeLines").innerHTML=""; addLineRow("jeLines","jeBalanceBar"); addLineRow("jeLines","jeBalanceBar"); updateLineBalanceBar("jeLines","jeBalanceBar");
  renderJeTable();
  renderTrialBalance();
  resetAdjForm();
  renderAdjTable();
  renderAdjustedTrialBalance();
  renderDashboard();
  const today=new Date(), firstOfMonth=localISO(new Date(today.getFullYear(),today.getMonth(),1)), todayStr=localISO(today);
  document.getElementById("txnDate").value=todayStr;
  document.getElementById("isStart").value=firstOfMonth; document.getElementById("isEnd").value=todayStr;
  document.getElementById("soeStart").value=firstOfMonth; document.getElementById("soeEnd").value=todayStr;
  document.getElementById("sfpStart").value=firstOfMonth; document.getElementById("sfpEnd").value=todayStr;
  document.getElementById("cfStart").value=firstOfMonth; document.getElementById("cfEnd").value=todayStr;
  renderIncomeStatement(); renderSOE(); renderFinancialPosition(); renderCashFlow();
}
async function loadAll(){
  const [a,t,j]=await Promise.all([
    sb.from("accounts").select("*").eq("owner_id",user.id),
    sb.from("transactions").select("*").eq("owner_id",user.id),
    sb.from("journal_entries").select("*").eq("owner_id",user.id)
  ]);
  if(a.error) toast("Couldn't load accounts: "+a.error.message);
  if(t.error) toast("Couldn't load transactions: "+t.error.message);
  if(j.error) toast("Couldn't load journal entries: "+j.error.message);
  accounts=a.data||[]; transactions=t.data||[]; journalEntries=j.data||[];
}

// ---------- Tabs ----------
function showView(view){
  document.querySelectorAll("nav .tab").forEach(b=>{ const on=b.dataset.view===view; b.classList.toggle("active",on); if(on){ b.setAttribute("aria-current","page"); b.scrollIntoView({block:"nearest",inline:"nearest"}); } else b.removeAttribute("aria-current"); });
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+view));
  if(view==="dash") renderDashboard();
  if(view==="is") renderIncomeStatement();
  if(view==="soe") renderSOE();
  if(view==="sfp") renderFinancialPosition();
  if(view==="cf") renderCashFlow();
  window.scrollTo(0,0);
}
document.querySelectorAll("nav .tab").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.view)));

// ---------- Chart of Accounts ----------
document.getElementById("addAccountBtn").addEventListener("click", async ()=>{
  const numEl=document.getElementById("coaNumber"), nameEl=document.getElementById("coaName"),
        typeEl=document.getElementById("coaType"), descEl=document.getElementById("coaDesc");
  ["coaNumber","coaName"].forEach(clearErr);
  const account_number=numEl.value.trim(), account_name=nameEl.value.trim(), account_type=typeEl.value;
  let bad=false;
  if(!account_number){ setErr("coaNumber","Account number is required."); bad=true; }
  else if(accounts.some(a=>a.account_number===account_number)){ setErr("coaNumber","That number is already used."); bad=true; }
  if(!account_name){ setErr("coaName","Account name is required."); bad=true; }
  if(bad) return;
  const row={owner_id:user.id, account_number, account_name, description:descEl.value.trim()||null, account_type, normal_balance:normalSide(account_type)};
  const {data,error}=await sb.from("accounts").insert(row).select().single();
  if(error){ toast("Couldn't add account: "+error.message); return; }
  accounts.push(data); numEl.value=""; nameEl.value=""; descEl.value="";
  renderAccounts(); renderAccountChips(); renderDashboard(); refreshLineAccountOptions(); toast("Account added");
});
function accountHasEntries(id){ return journalEntries.some(j=>j.account_id===id); }
function renderAccounts(){
  const tbody=document.querySelector("#coaTable tbody"); tbody.innerHTML="";
  document.getElementById("coaEmpty").style.display = accounts.length?"none":"block";
  accounts.slice().sort((a,b)=>a.account_number.localeCompare(b.account_number,undefined,{numeric:true})).forEach(a=>{
    const used=accountHasEntries(a.id); const tr=document.createElement("tr");
    tr.innerHTML=`<td>${esc(a.account_number)}</td><td>${esc(a.account_name)}</td><td class="muted">${esc(a.description||"—")}</td>
      <td><span class="pill">${a.account_type}</span></td>
      <td><select class="compact" data-nb="${a.id}" aria-label="Normal balance for ${esc(a.account_name)}">
        <option value="Debit" ${a.normal_balance==='Debit'?'selected':''}>Debit</option>
        <option value="Credit" ${a.normal_balance==='Credit'?'selected':''}>Credit</option>
      </select></td>
      <td class="actionscell">${used
        ? `<span class="iconwrap" title="Can't delete: this account has journal entries">${iconBtn("trash","Can't delete: this account has journal entries",`data-del="${a.id}" disabled`,true)}</span>`
        : iconBtn("trash","Delete account",`data-del="${a.id}"`,true)}</td>`;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll("[data-del]").forEach(b=>b.addEventListener("click", async ()=>{
    if(!confirm("Delete this account?")) return;
    const {error}=await sb.from("accounts").delete().eq("id",b.dataset.del);
    if(error){ toast("Couldn't delete: "+error.message); return; }
    accounts=accounts.filter(a=>a.id!==b.dataset.del); renderAccounts(); renderAccountChips(); renderDashboard(); refreshLineAccountOptions(); toast("Account deleted");
  }));
  tbody.querySelectorAll("[data-nb]").forEach(sel=>sel.addEventListener("change", async ()=>{
    const id=sel.dataset.nb, value=sel.value;
    const {data,error}=await sb.from("accounts").update({normal_balance:value}).eq("id",id).select().single();
    if(error){ toast("Couldn't update: "+error.message); return; }
    accounts=accounts.map(a=>a.id===id?data:a);
    renderTrialBalance(); renderAdjustedTrialBalance(); renderDashboard();
    toast(`Normal balance for ${data.account_name} set to ${value}`);
  }));
}

// ---------- Dashboard ----------
function txnStatus(t){
  const lines=journalEntries.filter(j=>j.transaction_id===t.id);
  if(!lines.length) return "Pending";
  const d=lines.reduce((s,l)=>s+Number(l.debit),0), c=lines.reduce((s,l)=>s+Number(l.credit),0);
  return (d>0 && Math.round((d-c)*100)===0) ? "Recorded" : "Pending";
}
// Mini charts for the dashboard cards (plain HTML, values shown in tooltips)
function lastMonths(n){
  const out=[], d=new Date(); d.setDate(1);
  for(let i=n-1;i>=0;i--){ const m=new Date(d.getFullYear(),d.getMonth()-i,1); out.push({key:`${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,"0")}`,label:m.toLocaleDateString(undefined,{month:"short"}),full:m.toLocaleDateString(undefined,{month:"long",year:"numeric"})}); }
  return out;
}
function monthBars(list,unit){
  const months=lastMonths(6), counts=months.map(m=>list.filter(t=>t.date&&t.date.slice(0,7)===m.key).length), max=Math.max(1,...counts);
  return `<div class="minibars" role="img" aria-label="${unit} per month, last 6 months: ${months.map((m,i)=>`${m.label} ${counts[i]}`).join(", ")}">`+
    months.map((m,i)=>`<span title="${m.full}: ${counts[i]} ${unit}"><i class="${counts[i]?"":"zero"}" style="height:${counts[i]?Math.max(6,counts[i]/max*100):4}%"></i></span>`).join("")+
    `</div><div class="minilabels"><span>${months[0].label}</span><span>Last 6 months</span><span>${months[5].label}</span></div>`;
}
function meterRow(label,value,pct,cls){
  return `<div class="meterrow"><div><span>${label}</span><b>${value}</b></div><div class="meter"><i class="${cls||""}" style="width:${Math.max(0,Math.min(100,pct))}%"></i></div></div>`;
}
function renderDashboard(){
  const total=transactions.length;
  const recorded=transactions.filter(t=>txnStatus(t)==="Recorded").length;
  const pending=total-recorded;
  const regular=transactions.filter(t=>!t.is_adjustment), adjusting=transactions.filter(t=>!!t.is_adjustment);
  const pct=n=>total?Math.round(n/total*100):0;

  document.getElementById("statTotal").textContent=total;
  document.getElementById("statRecorded").textContent=recorded;
  document.getElementById("statPending").textContent=pending;
  document.getElementById("statOriginal").textContent=regular.length;
  document.getElementById("statAdjusting").textContent=adjusting.length;

  document.getElementById("chartTotal").innerHTML=monthBars(transactions,"transactions");
  document.getElementById("chartRecorded").innerHTML=meterRow("Share of all transactions",pct(recorded)+"%",pct(recorded),"good");
  document.getElementById("chartPending").innerHTML=meterRow("Share of all transactions",pct(pending)+"%",pct(pending),"warn");
  document.getElementById("chartOriginal").innerHTML=monthBars(regular,"regular transactions");
  document.getElementById("chartAdjusting").innerHTML=monthBars(adjusting,"adjusting entries");

  // Trial balance status: net every account by its normal balance and check the totals match
  let totD=0, totC=0;
  accounts.forEach(a=>{
    const lines=journalEntries.filter(j=>j.account_id===a.id);
    const d=lines.reduce((s,l)=>s+Number(l.debit),0), c=lines.reduce((s,l)=>s+Number(l.credit),0);
    const {debitCol,creditCol}=netToCols(d,c,a.normal_balance); totD+=debitCol; totC+=creditCol;
  });
  const balanced=Math.round((totD-totC)*100)===0;
  const tbEl=document.getElementById("statTbStatus");
  tbEl.textContent = journalEntries.length ? (balanced?"Balanced":"Out of balance") : "No entries yet";
  tbEl.className = "statval "+(journalEntries.length ? (balanced?"good":"bad") : "");
  const tbMax=Math.max(totD,totC,1);
  document.getElementById("chartTb").innerHTML = journalEntries.length
    ? meterRow("Debits",money(totD),totD/tbMax*100)+meterRow("Credits",money(totC),totC/tbMax*100,"ink") : "";

  // Net income: Revenue (credit-normal) minus Expense (debit-normal)
  let revenue=0, expense=0;
  accounts.forEach(a=>{
    const lines=journalEntries.filter(j=>j.account_id===a.id);
    const d=lines.reduce((s,l)=>s+Number(l.debit),0), c=lines.reduce((s,l)=>s+Number(l.credit),0);
    if(a.account_type==="Revenue") revenue += (c-d);
    if(a.account_type==="Expense") expense += (d-c);
  });
  const ni=revenue-expense, niEl=document.getElementById("statNetIncome");
  niEl.textContent = ni<0 ? `(${money(-ni)})` : money(ni);
  niEl.className = "statval"+(ni<0?" bad":"");
  const niMax=Math.max(revenue,expense,1);
  document.getElementById("chartNetIncome").innerHTML = (revenue||expense)
    ? meterRow("Revenue",money(revenue),revenue/niMax*100,"good")+meterRow("Expenses",money(expense),expense/niMax*100,"bad") : "";

  // Donut: recorded vs pending share
  const donut=document.getElementById("donutChart"), legend=document.getElementById("donutLegend");
  if(total===0){
    donut.style.background="conic-gradient(var(--border) 0deg 360deg)";
    donut.setAttribute("data-center","No data yet");
    legend.innerHTML='<span class="muted">Add transactions to see this chart.</span>';
  } else {
    const deg=(recorded/total)*360;
    donut.style.background=`conic-gradient(var(--good) 0deg ${deg}deg, var(--warn) ${deg}deg 360deg)`;
    donut.setAttribute("data-center", pct(recorded)+"% recorded");
    legend.innerHTML=`<div><span class="sw" style="background:var(--good)"></span>Recorded: ${recorded} (${pct(recorded)}%)</div>
      <div><span class="sw" style="background:var(--warn)"></span>Pending: ${pending} (${100-pct(recorded)}%)</div>`;
  }
}

// ---------- Transactions ----------
// Local calendar date as YYYY-MM-DD (toISOString is UTC, which shifts the day in UTC+ timezones)
function localISO(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function fmtDate(iso){return new Date(iso+"T00:00:00").toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});}
function shortId(id){ return id ? id.slice(0,8) : ""; }
document.getElementById("createTxnBtn").addEventListener("click", async ()=>{
  const dateEl=document.getElementById("txnDate"), descEl=document.getElementById("txnDesc");
  ["txnDate","txnDesc"].forEach(clearErr); let bad=false;
  if(!dateEl.value){ setErr("txnDate","Pick a date."); bad=true; }
  if(!descEl.value.trim()){ setErr("txnDesc","Describe this transaction."); bad=true; }
  if(bad) return;
  if(editingTxnId){
    const {data,error}=await sb.from("transactions").update({date:dateEl.value, description:descEl.value.trim()}).eq("id",editingTxnId).select().single();
    if(error){ toast("Couldn't save transaction: "+error.message); return; }
    transactions=transactions.map(t=>t.id===editingTxnId?data:t);
    resetTxnForm();
    document.getElementById("txnDetail").style.display="none";
    renderTransactionsTab(); populateJeTxnSelect(); renderJeTable(); renderDashboard();
    toast("Transaction updated");
    return;
  }
  const row={owner_id:user.id, date:dateEl.value, description:descEl.value.trim(), is_adjustment:false};
  const {data,error}=await sb.from("transactions").insert(row).select().single();
  if(error){ toast("Couldn't create transaction: "+error.message); return; }
  transactions.push(data); descEl.value="";
  renderTransactionsTab(); renderDashboard(); populateJeTxnSelect();
  toast("Transaction created. Add its journal entries below.");
  showView("je");
  document.getElementById("jeTxnSelect").value=data.id;
  onJeTxnChange();
});
let editingTxnId=null;
function resetTxnForm(){
  editingTxnId=null;
  ["txnDate","txnDesc"].forEach(clearErr);
  document.getElementById("txnFormTitle").textContent="New transaction";
  document.getElementById("createTxnBtn").textContent="Create transaction";
  document.getElementById("cancelTxnEditBtn").style.display="none";
  document.getElementById("txnDate").value=localISO(new Date()); document.getElementById("txnDesc").value="";
}
function editTxn(id){
  const t=transactions.find(x=>x.id===id); if(!t) return;
  editingTxnId=id; ["txnDate","txnDesc"].forEach(clearErr);
  document.getElementById("txnFormTitle").textContent="Editing transaction";
  document.getElementById("createTxnBtn").textContent="Save changes";
  document.getElementById("cancelTxnEditBtn").style.display="inline-flex";
  document.getElementById("txnDate").value=t.date; document.getElementById("txnDesc").value=t.description;
  document.querySelector('#view-txn .card').scrollIntoView({behavior:"smooth"});
  document.getElementById("txnDesc").focus({preventScroll:true});
}
document.getElementById("cancelTxnEditBtn").addEventListener("click", resetTxnForm);
async function deleteTxn(id){
  const lineCount=journalEntries.filter(j=>j.transaction_id===id).length;
  if(!confirm(lineCount ? `Delete this transaction and its ${lineCount} journal entry line(s)?` : "Delete this transaction?")) return;
  const {error}=await sb.from("transactions").delete().eq("id",id); // journal_entries cascade on delete
  if(error){ toast("Couldn't delete: "+error.message); return; }
  if(editingTxnId===id) resetTxnForm();
  transactions=transactions.filter(t=>t.id!==id); journalEntries=journalEntries.filter(j=>j.transaction_id!==id);
  document.getElementById("txnDetail").style.display="none";
  renderTransactionsTab(); populateJeTxnSelect(); renderJeTable(); renderTrialBalance(); renderAdjustedTrialBalance(); renderDashboard();
  toast("Transaction deleted");
}
async function recategorizeTxn(id, toAdjustment){
  const t=transactions.find(x=>x.id===id); if(!t) return;
  let comment=t.comment;
  if(toAdjustment && !comment){
    comment=prompt("Adjusting entries need an explanation. Why is this an adjustment?","")||"";
    if(!comment.trim()){ toast("Not moved. Adjusting entries need an explanation."); return; }
  }
  const {data,error}=await sb.from("transactions").update({is_adjustment:toAdjustment, comment}).eq("id",id).select().single();
  if(error){ toast("Couldn't move: "+error.message); return; }
  transactions=transactions.map(x=>x.id===id?data:x);
  renderTransactionsTab(); renderAdjTable(); renderTrialBalance(); renderAdjustedTrialBalance(); renderDashboard(); populateJeTxnSelect();
  toast(toAdjustment ? "Moved to Adjusting Entries" : "Moved to Transactions");
}
function statusPill(status){ return `<span class="pill ${status==='Recorded'?'good':'warn'}">${status}</span>`; }
function renderTransactionsTab(){
  const tbody=document.querySelector("#txnTable tbody"); tbody.innerHTML="";
  const regular=transactions.filter(t=>!t.is_adjustment);
  document.getElementById("txnEmpty").style.display=regular.length?"none":"block";
  regular.slice().sort((a,b)=>b.date.localeCompare(a.date)).forEach(t=>{
    const tr=document.createElement("tr");
    tr.innerHTML=`<td>${fmtDate(t.date)}</td><td>${esc(t.description)}</td><td>${statusPill(txnStatus(t))}</td>
      <td class="actionscell"><button class="btn ghost sm" data-to-adj="${t.id}">Move to Adjusting</button>
        ${iconBtn("eye","View entries",`data-view-id="${t.id}"`)} ${iconBtn("edit","Edit transaction",`data-edit-txn="${t.id}"`)} ${iconBtn("trash","Delete transaction",`data-del-txn="${t.id}"`,true)}</td>`;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll("[data-view-id]").forEach(b=>b.addEventListener("click",()=>showTxnDetail(b.dataset.viewId)));
  tbody.querySelectorAll("[data-edit-txn]").forEach(b=>b.addEventListener("click",()=>editTxn(b.dataset.editTxn)));
  tbody.querySelectorAll("[data-del-txn]").forEach(b=>b.addEventListener("click",()=>deleteTxn(b.dataset.delTxn)));
  tbody.querySelectorAll("[data-to-adj]").forEach(b=>b.addEventListener("click",()=>recategorizeTxn(b.dataset.toAdj,true)));
  renderAccountChips();
}
function showTxnDetail(id){
  const t=transactions.find(x=>x.id===id); if(!t) return;
  const lines=journalEntries.filter(j=>j.transaction_id===id);
  const box=document.getElementById("txnDetail"); box.style.display="block";
  const rows=lines.map(l=>{ const a=accounts.find(x=>x.id===l.account_id);
    return `<tr><td>${a?esc(a.account_name):"—"}</td><td class="num">${Number(l.debit)>0?money(l.debit):"—"}</td><td class="num">${Number(l.credit)>0?money(l.credit):"—"}</td></tr>`;
  }).join("") || '<tr><td colspan="3" class="muted">No journal entries posted yet.</td></tr>';
  box.innerHTML=`<div class="detailhead">
      <div><strong>${esc(t.description)}</strong> ${statusPill(txnStatus(t))}<p>${fmtDate(t.date)}, reference TXN-${shortId(t.id)}</p></div>
      ${iconBtn("x","Close details",'data-close-detail')}</div>
    <div class="tablewrap detailtable"><table><thead><tr><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  box.querySelector("[data-close-detail]").addEventListener("click",()=>{ box.style.display="none"; });
  box.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function renderAccountChips(){
  const wrap=document.getElementById("accountChips"); wrap.innerHTML="";
  accounts.slice().sort((a,b)=>a.account_number.localeCompare(b.account_number,undefined,{numeric:true})).forEach(a=>{
    const b=document.createElement("button"); b.className="btn ghost"; b.dataset.chip=a.id;
    b.textContent=a.account_number+" — "+a.account_name;
    b.addEventListener("click",()=>{ wrap.querySelectorAll(".btn").forEach(x=>{ x.classList.toggle("active",x===b); x.setAttribute("aria-pressed",x===b); }); showAccountLedger(a.id); });
    wrap.appendChild(b);
  });
}
function showAccountLedger(accountId){
  const a=accounts.find(x=>x.id===accountId); if(!a) return;
  const lines=journalEntries.filter(j=>j.account_id===accountId);
  const rows=lines.map(l=>{
    const t=transactions.find(x=>x.id===l.transaction_id);
    return `<tr><td title="${l.id}">JE-${shortId(l.id)}</td><td title="${l.transaction_id}">TXN-${t?shortId(t.id):"—"}</td><td>${t?fmtDate(t.date):"—"}</td><td>${t?esc(t.description):"—"}</td>
      <td><span class="pill">${t&&t.is_adjustment?"Adjusting":"Regular"}</span> ${t?statusPill(txnStatus(t)):"—"}</td>
      <td class="num">${Number(l.debit)>0?money(l.debit):"—"}</td><td class="num">${Number(l.credit)>0?money(l.credit):"—"}</td></tr>`;
  }).join("") || '<tr><td colspan="7" class="muted">No journal entries for this account yet.</td></tr>';
  document.getElementById("accountLedger").innerHTML=`<h3>${esc(a.account_number)} — ${esc(a.account_name)}</h3>
    <p class="sub">JE and TXN numbers are short references. Hover one to see its full ID.</p>
    <div class="tablewrap"><table><thead><tr><th>Journal entry no.</th><th>Transaction ID</th><th>Date</th><th>Description</th><th>Status</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---------- Journal Entries ----------
function populateJeTxnSelect(){
  const sel=document.getElementById("jeTxnSelect"); const cur=sel.value;
  sel.innerHTML='<option value="">Select a transaction…</option>'+transactions.filter(t=>!t.is_adjustment).slice().sort((a,b)=>b.date.localeCompare(a.date))
    .map(t=>`<option value="${t.id}">${fmtDate(t.date)} — ${esc(t.description)}</option>`).join("");
  if(cur) sel.value=cur;
}
document.getElementById("jeTxnSelect").addEventListener("change", onJeTxnChange);
function onJeTxnChange(){
  const id=document.getElementById("jeTxnSelect").value;
  const t=transactions.find(x=>x.id===id);
  document.getElementById("jeTxnStatus").textContent = t ? "Current status: "+txnStatus(t) : "";
}
function accountOptionsHtml(){
  return '<option value="">Select account…</option>'+accounts.slice().sort((a,b)=>a.account_number.localeCompare(b.account_number,undefined,{numeric:true}))
    .map(a=>`<option value="${a.id}">${esc(a.account_number)} — ${esc(a.account_name)}</option>`).join("");
}
// Keep the account dropdowns in already-open entry lines in sync when accounts are added or deleted
function refreshLineAccountOptions(){
  const html=accountOptionsHtml();
  document.querySelectorAll(".lineAcctSel").forEach(sel=>{ const cur=sel.value; sel.innerHTML=html; sel.value=cur; });
}
function addLineRow(wrapId,barId){
  const wrap=document.getElementById(wrapId);
  const row=document.createElement("div"); row.className="linegrid";
  const sel=document.createElement("select"); sel.className="lineAcctSel"; sel.setAttribute("aria-label","Account");
  sel.innerHTML=accountOptionsHtml();
  const d=document.createElement("input"); d.type="text"; d.inputMode="decimal"; d.placeholder="Debit 0.00"; d.className="lineDebitInp"; d.setAttribute("aria-label","Debit");
  const c=document.createElement("input"); c.type="text"; c.inputMode="decimal"; c.placeholder="Credit 0.00"; c.className="lineCreditInp"; c.setAttribute("aria-label","Credit");
  const rm=document.createElement("button"); rm.className="iconbtn danger"; rm.innerHTML=ICONS.x; rm.title="Remove line"; rm.setAttribute("aria-label","Remove line");
  rm.addEventListener("click",()=>{ if(wrap.children.length>2){row.remove();updateLineBalanceBar(wrapId,barId);} else toast("An entry needs at least two lines"); });
  [d,c].forEach(inp=>inp.addEventListener("input",()=>{ if(inp===d&&d.value)c.value=""; if(inp===c&&c.value)d.value=""; updateLineBalanceBar(wrapId,barId); }));
  row.append(sel,d,c,rm); wrap.appendChild(row);
}
document.getElementById("addJeLineBtn").addEventListener("click", ()=>addLineRow("jeLines","jeBalanceBar"));
function lineRowAmounts(wrapId){
  let debit=0,credit=0;
  document.querySelectorAll("#"+wrapId+" > div").forEach(r=>{ debit+=num(r.querySelector(".lineDebitInp").value); credit+=num(r.querySelector(".lineCreditInp").value); });
  return {debit,credit};
}
// Every row that carries an amount must have an account and a positive amount; otherwise the totals
// would include amounts that never get saved and an unbalanced entry could slip through.
function lineRowProblem(wrapId){
  for(const r of document.querySelectorAll("#"+wrapId+" > div")){
    const acc=r.querySelector(".lineAcctSel").value, dRaw=r.querySelector(".lineDebitInp").value.trim(), cRaw=r.querySelector(".lineCreditInp").value.trim();
    const dv=num(dRaw), cv=num(cRaw);
    if((dRaw&&!(dv>0)) || (cRaw&&!(cv>0))) return "Amounts must be numbers greater than zero.";
    if(!acc && (dv>0||cv>0)) return "Pick an account for every line that has an amount.";
    if(acc && !(dv>0||cv>0)) return "Enter a debit or credit amount for every line with an account, or remove the line.";
  }
  return "";
}
function updateLineBalanceBar(wrapId,barId){
  const {debit,credit}=lineRowAmounts(wrapId); const bar=document.getElementById(barId); const diff=Math.round((debit-credit)*100)/100;
  const ok = diff!==0 ? false : (debit>0 ? true : null);
  renderBar(bar,[["Debits",money(debit)],["Credits",money(credit)]],ok,ok===null?"":balanceStatus(diff));
}
document.getElementById("postJeBtn").addEventListener("click", async ()=>{
  clearErr("jeTxnSelect"); document.getElementById("err-jeLines").textContent="";
  const txnId=document.getElementById("jeTxnSelect").value; let bad=false;
  if(!txnId){ setErr("jeTxnSelect","Pick a transaction first."); bad=true; }
  const linesToInsert=[];
  document.querySelectorAll("#jeLines > div").forEach(r=>{
    const accId=r.querySelector(".lineAcctSel").value, dv=num(r.querySelector(".lineDebitInp").value), cv=num(r.querySelector(".lineCreditInp").value);
    if(accId&&(dv>0||cv>0)) linesToInsert.push({owner_id:user.id, transaction_id:txnId, account_id:accId, debit:dv, credit:cv});
  });
  if(linesToInsert.length<2){ document.getElementById("err-jeLines").textContent="Add at least two complete lines."; bad=true; }
  const {debit,credit}=lineRowAmounts("jeLines");
  if(Math.round((debit-credit)*100)!==0){ document.getElementById("err-jeLines").textContent="Total debits must equal total credits."; bad=true; }
  if(debit===0){ document.getElementById("err-jeLines").textContent="Enter at least one amount greater than zero."; bad=true; }
  const jeProblem=lineRowProblem("jeLines"); if(jeProblem){ document.getElementById("err-jeLines").textContent=jeProblem; bad=true; }
  if(bad) return;
  if(editingJeTxnId){
    // Lines of one transaction must balance together, so editing replaces all of that transaction's lines
    const {error:delErr}=await sb.from("journal_entries").delete().eq("transaction_id",editingJeTxnId);
    if(delErr){ toast("Couldn't update lines: "+delErr.message); return; }
    const {data,error}=await sb.from("journal_entries").insert(linesToInsert).select();
    if(error){ toast("Couldn't save lines: "+error.message); return; }
    journalEntries=journalEntries.filter(j=>j.transaction_id!==editingJeTxnId).concat(data);
    toast("Journal entry updated");
  } else {
    const {data,error}=await sb.from("journal_entries").insert(linesToInsert).select();
    if(error){ toast("Couldn't post entry: "+error.message); return; }
    journalEntries.push(...data);
    toast("Journal entry posted");
  }
  resetJeForm();
  renderJeTable(); renderTransactionsTab(); renderTrialBalance(); renderAdjustedTrialBalance(); renderDashboard();
});
let editingJeTxnId=null;
document.getElementById("cancelJeEditBtn").addEventListener("click", resetJeForm);
function resetJeForm(){
  editingJeTxnId=null;
  document.getElementById("jeFormTitle").textContent="Post a journal entry";
  document.getElementById("postJeBtn").textContent="Post entry";
  document.getElementById("cancelJeEditBtn").style.display="none";
  document.getElementById("jeTxnSelect").disabled=false;
  document.getElementById("jeLines").innerHTML=""; addLineRow("jeLines","jeBalanceBar"); addLineRow("jeLines","jeBalanceBar"); updateLineBalanceBar("jeLines","jeBalanceBar"); onJeTxnChange();
}
function editJeEntry(txnId){
  if(!transactions.find(x=>x.id===txnId)){ toast("This entry's transaction no longer exists"); return; }
  editingJeTxnId=txnId;
  document.getElementById("jeFormTitle").textContent="Editing journal entry";
  document.getElementById("postJeBtn").textContent="Save changes";
  document.getElementById("cancelJeEditBtn").style.display="inline-block";
  const sel=document.getElementById("jeTxnSelect"); sel.value=txnId; sel.disabled=true; onJeTxnChange();
  const wrap=document.getElementById("jeLines"); wrap.innerHTML="";
  const lines=journalEntries.filter(j=>j.transaction_id===txnId);
  lines.forEach(()=>addLineRow("jeLines","jeBalanceBar"));
  while(wrap.children.length<2) addLineRow("jeLines","jeBalanceBar");
  const rows=wrap.querySelectorAll(":scope > div");
  lines.forEach((l,i)=>{ rows[i].querySelector(".lineAcctSel").value=l.account_id;
    if(Number(l.debit)>0) rows[i].querySelector(".lineDebitInp").value=l.debit; if(Number(l.credit)>0) rows[i].querySelector(".lineCreditInp").value=l.credit; });
  updateLineBalanceBar("jeLines","jeBalanceBar");
  document.querySelector('#view-je .card').scrollIntoView({behavior:"smooth"});
}
function renderJeTable(){
  const tbody=document.querySelector("#jeTable tbody"); tbody.innerHTML="";
  document.getElementById("jeEmpty").style.display=journalEntries.length?"none":"block";
  journalEntries.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).forEach(l=>{
    const a=accounts.find(x=>x.id===l.account_id), t=transactions.find(x=>x.id===l.transaction_id);
    const txnLabel = t ? `${esc(t.description)}<br><span class="muted">${fmtDate(t.date)}</span>` : '<span class="muted">Deleted transaction</span>';
    const tr=document.createElement("tr");
    tr.innerHTML=`<td title="${l.transaction_id}">${txnLabel}</td><td>${a?esc(a.account_name):"—"}</td>
      <td class="num">${Number(l.debit)>0?money(l.debit):"—"}</td><td class="num">${Number(l.credit)>0?money(l.credit):"—"}</td>
      <td class="actionscell">${t?iconBtn("edit","Edit journal entry",`data-edit="${l.transaction_id}"`):""} ${iconBtn("trash","Delete line",`data-del="${l.id}"`,true)}</td>`;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editJeEntry(b.dataset.edit)));
  tbody.querySelectorAll("[data-del]").forEach(b=>b.addEventListener("click", async ()=>{
    if(!confirm("Delete this journal entry line?")) return;
    const {error}=await sb.from("journal_entries").delete().eq("id",b.dataset.del);
    if(error){ toast("Couldn't delete: "+error.message); return; }
    journalEntries=journalEntries.filter(x=>x.id!==b.dataset.del);
    renderJeTable(); renderTransactionsTab(); renderTrialBalance(); renderAdjustedTrialBalance(); renderDashboard(); toast("Entry deleted");
  }));
}

// ---------- Trial Balance (unadjusted only) ----------
function netToCols(d,c,normalBalance){
  const net=d-c; let debitCol=0,creditCol=0;
  if(normalBalance==="Debit"){ if(net>=0)debitCol=net; else creditCol=-net; } else { if(-net>=0)creditCol=-net; else debitCol=net; }
  return {debitCol,creditCol};
}
function linesForAccount(accountId, adjOnly){
  const txnIds=new Set(transactions.filter(t=>!!t.is_adjustment===adjOnly).map(t=>t.id));
  return journalEntries.filter(j=>j.account_id===accountId && txnIds.has(j.transaction_id));
}
function renderTrialBalance(){
  const tbody=document.querySelector("#tbTable tbody"); tbody.innerHTML=""; let totD=0,totC=0;
  accounts.slice().sort((a,b)=>a.account_number.localeCompare(b.account_number,undefined,{numeric:true})).forEach(a=>{
    const lines=linesForAccount(a.id,false);
    const d=lines.reduce((s,l)=>s+Number(l.debit),0), c=lines.reduce((s,l)=>s+Number(l.credit),0);
    if(d===0&&c===0) return;
    const {debitCol,creditCol}=netToCols(d,c,a.normal_balance); totD+=debitCol; totC+=creditCol;
    const tr=document.createElement("tr");
    tr.innerHTML=`<td>${esc(a.account_number)}</td><td>${esc(a.account_name)}</td><td><span class="pill">${a.account_type}</span></td>
      <td class="num">${debitCol!==0?money(debitCol):"—"}</td><td class="num">${creditCol!==0?money(creditCol):"—"}</td>`;
    tbody.appendChild(tr);
  });
  if(!tbody.children.length) tbody.innerHTML='<tr><td colspan="5" class="empty">Post a journal entry to see your trial balance.</td></tr>';
  document.querySelector("#tbTable tfoot").innerHTML=totalsRow("Totals",3,[totD,totC]);
  const bar=document.getElementById("tbBalanceBar"); const diff=Math.round((totD-totC)*100)/100;
  renderBar(bar,[["Total debits",money(totD)],["Total credits",money(totC)]],diff===0,balanceStatus(diff));
}

// ---------- Adjusting Entries ----------
let editingAdjTxnId=null;
document.getElementById("addAdjLineBtn").addEventListener("click", ()=>addLineRow("adjLines","adjBalanceBar"));
document.getElementById("cancelAdjEditBtn").addEventListener("click", resetAdjForm);
function resetAdjForm(){
  editingAdjTxnId=null;
  document.getElementById("adjFormTitle").textContent="New adjusting entry";
  document.getElementById("postAdjBtn").textContent="Post adjusting entry";
  document.getElementById("cancelAdjEditBtn").style.display="none";
  document.getElementById("adjDate").value=localISO(new Date());
  document.getElementById("adjDesc").value=""; document.getElementById("adjComment").value="";
  document.getElementById("adjLines").innerHTML=""; addLineRow("adjLines","adjBalanceBar"); addLineRow("adjLines","adjBalanceBar"); updateLineBalanceBar("adjLines","adjBalanceBar");
}
function editAdjEntry(txnId){
  const t=transactions.find(x=>x.id===txnId); if(!t) return;
  editingAdjTxnId=txnId;
  document.getElementById("adjFormTitle").textContent="Editing adjusting entry";
  document.getElementById("postAdjBtn").textContent="Save changes";
  document.getElementById("cancelAdjEditBtn").style.display="inline-block";
  document.getElementById("adjDate").value=t.date; document.getElementById("adjDesc").value=t.description; document.getElementById("adjComment").value=t.comment||"";
  const wrap=document.getElementById("adjLines"); wrap.innerHTML="";
  const lines=journalEntries.filter(j=>j.transaction_id===txnId);
  (lines.length?lines:[{},{}]).forEach(()=>addLineRow("adjLines","adjBalanceBar"));
  const rows=wrap.querySelectorAll(":scope > div");
  lines.forEach((l,i)=>{ if(!rows[i]) return; rows[i].querySelector(".lineAcctSel").value=l.account_id;
    if(Number(l.debit)>0) rows[i].querySelector(".lineDebitInp").value=l.debit; if(Number(l.credit)>0) rows[i].querySelector(".lineCreditInp").value=l.credit; });
  updateLineBalanceBar("adjLines","adjBalanceBar");
  document.querySelector('#view-adj .card').scrollIntoView({behavior:"smooth"});
}
document.getElementById("postAdjBtn").addEventListener("click", async ()=>{
  ["adjDate","adjDesc"].forEach(clearErr); document.getElementById("err-adjLines").textContent="";
  const dateEl=document.getElementById("adjDate"), descEl=document.getElementById("adjDesc"), commentEl=document.getElementById("adjComment");
  let bad=false;
  if(!dateEl.value){ setErr("adjDate","Pick a date."); bad=true; }
  if(!descEl.value.trim()){ setErr("adjDesc","Describe this adjustment."); bad=true; }
  if(!commentEl.value.trim()){ document.getElementById("err-adjLines").textContent="An explanation is required for adjusting entries."; bad=true; }
  const lines=[];
  document.querySelectorAll("#adjLines > div").forEach(r=>{
    const accId=r.querySelector(".lineAcctSel").value, dv=num(r.querySelector(".lineDebitInp").value), cv=num(r.querySelector(".lineCreditInp").value);
    if(accId&&(dv>0||cv>0)) lines.push({account_id:accId, debit:dv, credit:cv});
  });
  if(lines.length<2){ document.getElementById("err-adjLines").textContent="Add at least two complete lines."; bad=true; }
  const {debit,credit}=lineRowAmounts("adjLines");
  if(Math.round((debit-credit)*100)!==0){ document.getElementById("err-adjLines").textContent="Total debits must equal total credits."; bad=true; }
  if(debit===0){ document.getElementById("err-adjLines").textContent="Enter at least one amount greater than zero."; bad=true; }
  const adjProblem=lineRowProblem("adjLines"); if(adjProblem){ document.getElementById("err-adjLines").textContent=adjProblem; bad=true; }
  if(bad) return;

  if(editingAdjTxnId){
    const {data:updated,error:upErr}=await sb.from("transactions").update({date:dateEl.value,description:descEl.value.trim(),comment:commentEl.value.trim()}).eq("id",editingAdjTxnId).select().single();
    if(upErr){ toast("Couldn't save: "+upErr.message); return; }
    const {error:delErr}=await sb.from("journal_entries").delete().eq("transaction_id",editingAdjTxnId);
    if(delErr){ toast("Couldn't update lines: "+delErr.message); return; }
    const {data:newLines,error:insErr}=await sb.from("journal_entries").insert(lines.map(l=>({...l,owner_id:user.id,transaction_id:editingAdjTxnId}))).select();
    if(insErr){ toast("Couldn't save lines: "+insErr.message); return; }
    transactions=transactions.map(t=>t.id===editingAdjTxnId?updated:t);
    journalEntries=journalEntries.filter(j=>j.transaction_id!==editingAdjTxnId).concat(newLines);
    toast("Adjusting entry updated");
  } else {
    const {data:newTxn,error:txErr}=await sb.from("transactions").insert({owner_id:user.id,date:dateEl.value,description:descEl.value.trim(),comment:commentEl.value.trim(),is_adjustment:true}).select().single();
    if(txErr){ toast("Couldn't create entry: "+txErr.message); return; }
    const {data:newLines,error:insErr}=await sb.from("journal_entries").insert(lines.map(l=>({...l,owner_id:user.id,transaction_id:newTxn.id}))).select();
    if(insErr){ toast("Couldn't save lines: "+insErr.message); return; }
    transactions.push(newTxn); journalEntries.push(...newLines);
    toast("Adjusting entry posted");
  }
  resetAdjForm();
  renderAdjTable(); renderDashboard(); renderTrialBalance(); renderAdjustedTrialBalance();
});
async function deleteAdjEntry(txnId){
  if(!confirm("Delete this adjusting entry and its lines?")) return;
  const {error}=await sb.from("transactions").delete().eq("id",txnId); // journal_entries cascade on delete
  if(error){ toast("Couldn't delete: "+error.message); return; }
  transactions=transactions.filter(t=>t.id!==txnId); journalEntries=journalEntries.filter(j=>j.transaction_id!==txnId);
  renderAdjTable(); renderDashboard(); renderTrialBalance(); renderAdjustedTrialBalance(); toast("Adjusting entry deleted");
}
function renderAdjTable(){
  const tbody=document.querySelector("#adjTable tbody"); tbody.innerHTML="";
  const adjs=transactions.filter(t=>!!t.is_adjustment);
  document.getElementById("adjEmpty").style.display=adjs.length?"none":"block";
  adjs.slice().sort((a,b)=>b.date.localeCompare(a.date)).forEach(t=>{
    const tr=document.createElement("tr");
    tr.innerHTML=`<td>${fmtDate(t.date)}</td><td>${esc(t.description)}</td><td>${esc(t.comment||"—")}</td><td>${statusPill(txnStatus(t))}</td>
      <td class="actionscell"><button class="btn ghost sm" data-to-reg="${t.id}">Move to Regular</button>
        ${iconBtn("edit","Edit adjusting entry",`data-edit="${t.id}"`)} ${iconBtn("trash","Delete adjusting entry",`data-del="${t.id}"`,true)}</td>`;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editAdjEntry(b.dataset.edit)));
  tbody.querySelectorAll("[data-del]").forEach(b=>b.addEventListener("click",()=>deleteAdjEntry(b.dataset.del)));
  tbody.querySelectorAll("[data-to-reg]").forEach(b=>b.addEventListener("click",()=>recategorizeTxn(b.dataset.toReg,false)));
}

// ---------- Adjusted Trial Balance ----------
function renderAdjustedTrialBalance(){
  const tbody=document.querySelector("#atbTable tbody"); tbody.innerHTML="";
  let totU_d=0,totU_c=0,totA_d=0,totA_c=0,totF_d=0,totF_c=0;
  accounts.slice().sort((a,b)=>a.account_number.localeCompare(b.account_number,undefined,{numeric:true})).forEach(a=>{
    const uLines=linesForAccount(a.id,false), aLines=linesForAccount(a.id,true);
    const ud=uLines.reduce((s,l)=>s+Number(l.debit),0), uc=uLines.reduce((s,l)=>s+Number(l.credit),0);
    const ad=aLines.reduce((s,l)=>s+Number(l.debit),0), ac=aLines.reduce((s,l)=>s+Number(l.credit),0);
    if(ud===0&&uc===0&&ad===0&&ac===0) return;
    // Adjustments column shows gross debits/credits (like a worksheet) instead of netting them per account,
    // so its total always equals the sum of all adjusting entries.
    const U=netToCols(ud,uc,a.normal_balance), A={debitCol:ad,creditCol:ac}, F=netToCols(ud+ad,uc+ac,a.normal_balance);
    totU_d+=U.debitCol; totU_c+=U.creditCol; totA_d+=A.debitCol; totA_c+=A.creditCol; totF_d+=F.debitCol; totF_c+=F.creditCol;
    const tr=document.createElement("tr");
    tr.innerHTML=`<td>${esc(a.account_number)}</td><td>${esc(a.account_name)}</td><td><span class="pill">${a.account_type}</span></td>
      <td class="num">${U.debitCol!==0?money(U.debitCol):"—"}</td><td class="num">${U.creditCol!==0?money(U.creditCol):"—"}</td>
      <td class="num">${A.debitCol!==0?money(A.debitCol):"—"}</td><td class="num">${A.creditCol!==0?money(A.creditCol):"—"}</td>
      <td class="num">${F.debitCol!==0?money(F.debitCol):"—"}</td><td class="num">${F.creditCol!==0?money(F.creditCol):"—"}</td>`;
    tbody.appendChild(tr);
  });
  if(!tbody.children.length) tbody.innerHTML='<tr><td colspan="9" class="empty">Post a transaction to see your adjusted trial balance.</td></tr>';
  document.querySelector("#atbTable tfoot").innerHTML=totalsRow("Totals",3,[totU_d,totU_c,totA_d,totA_c,totF_d,totF_c]);
  const bar=document.getElementById("atbBalanceBar"); const diff=Math.round((totF_d-totF_c)*100)/100;
  renderBar(bar,[["Adjusted debits",money(totF_d)],["Adjusted credits",money(totF_c)]],diff===0,balanceStatus(diff));

  // Pinpoint exactly which transactions are unbalanced (e.g. a line was deleted after posting)
  const byTxn={};
  journalEntries.forEach(l=>{ byTxn[l.transaction_id]=byTxn[l.transaction_id]||{d:0,c:0}; byTxn[l.transaction_id].d+=Number(l.debit); byTxn[l.transaction_id].c+=Number(l.credit); });
  const offenders=Object.entries(byTxn).filter(([id,s])=>Math.round((s.d-s.c)*100)!==0).map(([id,s])=>{
    const t=transactions.find(x=>x.id===id);
    return {t,diff:s.d-s.c};
  }).filter(o=>o.t);
  const missEl=document.getElementById("atbMissing");
  if(offenders.length){
    missEl.style.display="flex";
    missEl.innerHTML=ICONS.alert+`<div><p>These transactions don't balance on their own, which throws off the totals above:</p><ul>`+
      offenders.map(o=>`<li>${fmtDate(o.t.date)}: ${esc(o.t.description)}, short ${money(Math.abs(o.diff))} on the ${o.diff>0?"credit":"debit"} side</li>`).join("")+"</ul></div>";
  } else { missEl.style.display="none"; }
}

// ---------- Shared period helpers ----------
function entriesForAccountInRange(accountId, start, end){
  const txnIds=new Set(transactions.filter(t=>t.date>=start && t.date<=end).map(t=>t.id));
  return journalEntries.filter(j=>j.account_id===accountId && txnIds.has(j.transaction_id));
}
function entriesForAccountBefore(accountId, beforeDate){
  const txnIds=new Set(transactions.filter(t=>t.date<beforeDate).map(t=>t.id));
  return journalEntries.filter(j=>j.account_id===accountId && txnIds.has(j.transaction_id));
}
function netAmount(lines, normalBalance){
  const d=lines.reduce((s,l)=>s+Number(l.debit),0), c=lines.reduce((s,l)=>s+Number(l.credit),0);
  return normalBalance==="Debit" ? d-c : c-d;
}
function computeNetIncome(start,end){
  let revenue=0, expense=0;
  accounts.forEach(a=>{
    const lines=entriesForAccountInRange(a.id,start,end);
    if(a.account_type==="Revenue") revenue+=netAmount(lines,"Credit");
    if(a.account_type==="Expense") expense+=netAmount(lines,"Debit");
  });
  return {revenue,expense,netIncome:revenue-expense};
}

// ---------- Income Statement ----------
function renderIncomeStatement(){
  const start=document.getElementById("isStart").value, end=document.getElementById("isEnd").value;
  const out=document.getElementById("isOutput");
  if(!start||!end){ out.innerHTML='<p class="empty">Pick a start and end date.</p>'; return; }
  const revRows=accounts.filter(a=>a.account_type==="Revenue").map(a=>({a,amt:netAmount(entriesForAccountInRange(a.id,start,end),"Credit")})).filter(r=>r.amt!==0);
  const expRows=accounts.filter(a=>a.account_type==="Expense").map(a=>({a,amt:netAmount(entriesForAccountInRange(a.id,start,end),"Debit")})).filter(r=>r.amt!==0);
  const totalRev=revRows.reduce((s,r)=>s+r.amt,0), totalExp=expRows.reduce((s,r)=>s+r.amt,0);
  const row=r=>`<tr><td>${esc(r.a.account_name)}</td><td class="num">${money(r.amt)}</td></tr>`;
  out.innerHTML=`<p class="sub">For the period ${fmtDate(start)} – ${fmtDate(end)}</p>
    <table><thead><tr><th>Revenue</th><th></th></tr></thead><tbody>
      ${revRows.map(row).join("")||'<tr><td colspan="2" class="empty">None</td></tr>'}
      <tr class="subtotal"><td>Total revenue</td><td class="num">${money(totalRev)}</td></tr>
    </tbody></table>
    <table><thead><tr><th>Expenses</th><th></th></tr></thead><tbody>
      ${expRows.map(row).join("")||'<tr><td colspan="2" class="empty">None</td></tr>'}
      <tr class="subtotal"><td>Total expenses</td><td class="num">${money(totalExp)}</td></tr>
    </tbody></table>
    <table><tfoot>${totalsRow(`Net ${totalRev-totalExp>=0?"income":"loss"}`,1,[Math.abs(totalRev-totalExp)])}</tfoot></table>`;
}
document.getElementById("isStart").addEventListener("change", renderIncomeStatement);
document.getElementById("isEnd").addEventListener("change", renderIncomeStatement);

// ---------- Statement of Owner's Equity ----------
function isDrawing(a){ return a.account_type==="Equity" && /draw/i.test(a.account_name); }
// Equity roll-forward shared by the Owner's Equity and Financial Position statements.
// Beginning capital includes all net income earned before the period (revenue − expenses not yet closed).
function computeEquity(start,end){
  let beginning=0, investments=0, drawings=0;
  accounts.forEach(a=>{
    const before=entriesForAccountBefore(a.id,start);
    if(a.account_type==="Equity"||a.account_type==="Revenue") beginning+=netAmount(before,"Credit");
    if(a.account_type==="Expense") beginning-=netAmount(before,"Debit");
    if(a.account_type!=="Equity") return;
    const period=entriesForAccountInRange(a.id,start,end);
    if(isDrawing(a)) drawings+=netAmount(period,"Debit"); else investments+=netAmount(period,"Credit");
  });
  const netIncome=computeNetIncome(start,end).netIncome;
  return {beginning,investments,netIncome,drawings,ending:beginning+investments+netIncome-drawings};
}
function renderSOE(){
  const start=document.getElementById("soeStart").value, end=document.getElementById("soeEnd").value;
  const out=document.getElementById("soeOutput");
  if(!start||!end){ out.innerHTML='<p class="empty">Pick a start and end date.</p>'; return; }
  const {beginning,investments,netIncome,drawings,ending}=computeEquity(start,end);
  out.innerHTML=`<p class="sub">For the period ${fmtDate(start)} – ${fmtDate(end)}</p>
    <table><tbody>
      <tr><td>Beginning capital</td><td class="num">${money(beginning)}</td></tr>
      <tr><td>Add: Owner investments</td><td class="num">${money(investments)}</td></tr>
      <tr><td>Add: Net income (or less: net loss)</td><td class="num">${money(netIncome)}</td></tr>
      <tr><td>Less: Owner drawings</td><td class="num">(${money(drawings)})</td></tr>
    </tbody><tfoot>${totalsRow("Ending capital",1,[ending])}</tfoot></table>`;
}
document.getElementById("soeStart").addEventListener("change", renderSOE);
document.getElementById("soeEnd").addEventListener("change", renderSOE);

// ---------- Statement of Financial Position ----------
// Assets and liabilities are balances at the end of the period (all regular + adjusting entries up to
// and including the "To" date). Owner's equity rolls forward over the period like the statement of
// owner's equity: beginning equity + investments + net income − drawings, so Assets = Liabilities + Equity.
function isNonCurrentAsset(a){ return /equipment|furniture|fixture|building|land|vehicle|truck|machin|property|investment|computer|tools|depreciation/i.test(a.account_name); }
function isNonCurrentLiability(a){ return /long[- ]?term|mortgage|bond/i.test(a.account_name); }
function entriesForAccountThrough(accountId, endDate){
  const txnIds=new Set(transactions.filter(t=>t.date<=endDate).map(t=>t.id));
  return journalEntries.filter(j=>j.account_id===accountId && txnIds.has(j.transaction_id));
}
function computeFinancialPosition(start,end){
  const bal=(a,side)=>netAmount(entriesForAccountThrough(a.id,end),side);
  const pick=(type,side,filter)=>accounts.filter(a=>a.account_type===type&&filter(a)).map(a=>({name:a.account_name,amt:bal(a,side)})).filter(r=>Math.abs(r.amt)>=0.005);
  const curAssets=pick("Asset","Debit",a=>!isNonCurrentAsset(a)), ncAssets=pick("Asset","Debit",isNonCurrentAsset);
  const curLiabs=pick("Liability","Credit",a=>!isNonCurrentLiability(a)), ncLiabs=pick("Liability","Credit",isNonCurrentLiability);
  const {beginning,investments,netIncome,drawings,ending:totalEquity}=computeEquity(start,end);
  const sum=rows=>rows.reduce((s,r)=>s+r.amt,0);
  const totalAssets=sum(curAssets)+sum(ncAssets), totalLiabs=sum(curLiabs)+sum(ncLiabs);
  return {curAssets,ncAssets,curLiabs,ncLiabs,beginning,investments,netIncome,drawings,totalAssets,totalLiabs,totalEquity};
}
function renderFinancialPosition(){
  const out=document.getElementById("sfpOutput"), bar=document.getElementById("sfpBalanceBar");
  const start=document.getElementById("sfpStart").value, end=document.getElementById("sfpEnd").value;
  if(!start||!end){ out.innerHTML='<p class="empty">Pick a start and end date.</p>'; bar.style.display="none"; return; }
  if(start>end){ out.innerHTML='<p class="empty">The "From" date must be on or before the "To" date.</p>'; bar.style.display="none"; return; }
  const p=computeFinancialPosition(start,end);
  const fmt=amt=>amt<0?`(${money(-amt)})`:money(amt);
  const row=(label,amt,strong,indent)=>`<tr${strong?' class="subtotal"':''}><td${indent?' class="indent"':''}>${label}</td><td>${fmt(amt)}</td></tr>`;
  const group=title=>`<tr><td colspan="2" class="group">${title}</td></tr>`;
  const none='<tr><td colspan="2" class="indent muted group">None</td></tr>';
  const section=(title,rows,totalLabel)=>group(title)+
    (rows.map(r=>row(esc(r.name),r.amt,false,true)).join("")||none)+row(totalLabel,rows.reduce((s,r)=>s+r.amt,0),true);
  out.innerHTML=`<p class="sub">As of ${fmtDate(end)}. Equity movement covers ${fmtDate(start)} – ${fmtDate(end)}.</p>
    <table><thead><tr><th>Assets</th><th></th></tr></thead><tbody>
      ${section("Current assets",p.curAssets,"Total current assets")}
      ${section("Non-current assets",p.ncAssets,"Total non-current assets")}
    </tbody><tfoot>${totalsRow("Total assets",1,[p.totalAssets])}</tfoot></table>
    <table><thead><tr><th>Liabilities and owner's equity</th><th></th></tr></thead><tbody>
      ${section("Current liabilities",p.curLiabs,"Total current liabilities")}
      ${section("Non-current liabilities",p.ncLiabs,"Total non-current liabilities")}
      ${row("Total liabilities",p.totalLiabs,true)}
      ${group("Owner's equity")}
      ${row(`Beginning capital, ${fmtDate(start)}`,p.beginning,false,true)}
      ${row("Add: Owner investments",p.investments,false,true)}
      ${row("Add: Net income (or less: net loss)",p.netIncome,false,true)}
      ${row("Less: Owner drawings",-p.drawings,false,true)}
      ${row("Total owner's equity",p.totalEquity,true)}
    </tbody><tfoot>${totalsRow("Total liabilities and owner's equity",1,[p.totalLiabs+p.totalEquity])}</tfoot></table>`;
  const diff=Math.round((p.totalAssets-p.totalLiabs-p.totalEquity)*100)/100;
  bar.style.display="block";
  renderBar(bar,[["Assets",money(p.totalAssets)],["Liabilities and equity",money(p.totalLiabs+p.totalEquity)]],diff===0,balanceStatus(diff));
}
document.getElementById("sfpStart").addEventListener("change", renderFinancialPosition);
document.getElementById("sfpEnd").addEventListener("change", renderFinancialPosition);

// ---------- Cash Flow (direct method) ----------
// Cash accounts = Asset accounts named like cash/bank. Each entry's cash change is attributed to the
// non-cash accounts on the opposite side, in proportion, then grouped by activity.
function isCashAccount(a){ return a.account_type==="Asset" && /cash|bank|petty/i.test(a.account_name); }
function cfActivity(a){
  if(!a) return "Operating";
  if(a.account_type==="Equity") return "Financing";
  if(a.account_type==="Liability" && /note|loan|mortgage|bond|borrow/i.test(a.account_name)) return "Financing";
  if(a.account_type==="Asset" && /equipment|furniture|fixture|building|land|vehicle|truck|machin|property|investment|computer|tools/i.test(a.account_name)) return "Investing";
  return "Operating";
}
function renderCashFlow(){
  const out=document.getElementById("cfOutput"), bar=document.getElementById("cfBalanceBar");
  const start=document.getElementById("cfStart").value, end=document.getElementById("cfEnd").value;
  if(!start||!end){ out.innerHTML='<p class="empty">Pick a start and end date.</p>'; bar.style.display="none"; return; }
  const byId=Object.fromEntries(accounts.map(a=>[a.id,a]));
  const cashIds=new Set(accounts.filter(isCashAccount).map(a=>a.id));
  if(!cashIds.size){ out.innerHTML='<p class="empty">Add an Asset account with "Cash" or "Bank" in its name to build the cash flow statement.</p>'; bar.style.display="none"; return; }
  const cashChange=l=>Number(l.debit)-Number(l.credit);
  let beginning=0; journalEntries.forEach(l=>{ const t=transactions.find(x=>x.id===l.transaction_id); if(t&&t.date<start&&cashIds.has(l.account_id)) beginning+=cashChange(l); });
  const groups={Operating:{},Investing:{},Financing:{}};
  transactions.filter(t=>t.date>=start&&t.date<=end).forEach(t=>{
    const lines=journalEntries.filter(j=>j.transaction_id===t.id);
    const change=lines.filter(l=>cashIds.has(l.account_id)).reduce((s,l)=>s+cashChange(l),0);
    if(Math.abs(change)<0.005) return;
    // inflow -> came from credited non-cash accounts; outflow -> went to debited non-cash accounts
    const side=l=>change>0?Number(l.credit):Number(l.debit);
    const others=lines.filter(l=>!cashIds.has(l.account_id)&&side(l)>0), base=others.reduce((s,l)=>s+side(l),0);
    others.forEach(l=>{
      const a=byId[l.account_id], share=change*side(l)/base, g=groups[cfActivity(a)], key=l.account_id+(share>0?"+":"-");
      g[key]=g[key]||{name:a?a.account_name:"(deleted account)",amt:0}; g[key].amt+=share;
    });
  });
  const row=(label,amt,strong)=>`<tr${strong?' class="subtotal"':''}><td>${label}</td><td class="num">${money(amt)}</td></tr>`;
  let html="", net=0;
  [["Operating","operating"],["Investing","investing"],["Financing","financing"]].forEach(([k,word])=>{
    const items=Object.values(groups[k]).filter(i=>Math.abs(i.amt)>=0.005).sort((a,b)=>b.amt-a.amt);
    const sub=items.reduce((s,i)=>s+i.amt,0); net+=sub;
    html+=`<table><thead><tr><th>Cash flows from ${word} activities</th><th></th></tr></thead><tbody>
      ${items.map(i=>row(`${i.amt>0?"Cash received from":"Cash paid for"} ${esc(i.name)}`,i.amt)).join("")||'<tr><td colspan="2" class="muted">None</td></tr>'}
      ${row(`Net cash ${sub<0?"used in":"provided by"} ${word} activities`,sub,true)}</tbody></table>`;
  });
  html+=`<table><tbody>${row(`Net ${net<0?"decrease":"increase"} in cash`,net,true)}${row("Cash at beginning of period",beginning)}</tbody><tfoot>${totalsRow("Cash at end of period",1,[beginning+net])}</tfoot></table>`;
  out.innerHTML=`<p class="sub">For the period ${fmtDate(start)} – ${fmtDate(end)}</p>`+html;
  // Cross-check against the ledger's cash balance at the end date
  let ledgerEnd=0; journalEntries.forEach(l=>{ const t=transactions.find(x=>x.id===l.transaction_id); if(t&&t.date<=end&&cashIds.has(l.account_id)) ledgerEnd+=cashChange(l); });
  const ok=Math.round((ledgerEnd-beginning-net)*100)===0;
  bar.style.display="block";
  renderBar(bar,[["Cash accounts",esc(accounts.filter(isCashAccount).map(a=>a.account_name).join(", "))],[`Ledger cash on ${fmtDate(end)}`,money(ledgerEnd)]],ok,ok?"Matches the statement":"Does not match the statement");
}
document.getElementById("cfStart").addEventListener("change", renderCashFlow);
document.getElementById("cfEnd").addEventListener("change", renderCashFlow);

// ---------- Export to Excel ----------
document.getElementById("exportBtn").addEventListener("click", ()=>{
  const wb=XLSX.utils.book_new();
  const coaRows=accounts.map(a=>({"Account Number":a.account_number,"Account Name":a.account_name,"Description":a.description||"","Type":a.account_type,"Normal Balance":a.normal_balance}));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(coaRows), "Chart of Accounts");

  const txnRows=transactions.map(t=>({"Date":t.date,"Description":t.description,"Status":txnStatus(t),"Type":t.is_adjustment?"Adjusting":"Regular","Comment":t.comment||""}));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txnRows), "Transactions");

  const jeRows=journalEntries.map(j=>{
    const a=accounts.find(x=>x.id===j.account_id), t=transactions.find(x=>x.id===j.transaction_id);
    return {"Transaction ID":j.transaction_id,"Date":t?t.date:"","Account Number":a?a.account_number:"","Account Name":a?a.account_name:"","Debit":Number(j.debit),"Credit":Number(j.credit)};
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(jeRows), "Journal Entries");

  const tbRows=[]; accounts.forEach(a=>{ const lines=linesForAccount(a.id,false); const d=lines.reduce((s,l)=>s+Number(l.debit),0), c=lines.reduce((s,l)=>s+Number(l.credit),0);
    if(d===0&&c===0) return; const {debitCol,creditCol}=netToCols(d,c,a.normal_balance);
    tbRows.push({"Account Number":a.account_number,"Account Name":a.account_name,"Debit":debitCol||"","Credit":creditCol||""}); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tbRows), "Trial Balance");

  const atbRows=[]; accounts.forEach(a=>{ const uL=linesForAccount(a.id,false), aL=linesForAccount(a.id,true);
    const ud=uL.reduce((s,l)=>s+Number(l.debit),0), uc=uL.reduce((s,l)=>s+Number(l.credit),0), ad=aL.reduce((s,l)=>s+Number(l.debit),0), ac=aL.reduce((s,l)=>s+Number(l.credit),0);
    if(ud===0&&uc===0&&ad===0&&ac===0) return; const F=netToCols(ud+ad,uc+ac,a.normal_balance);
    atbRows.push({"Account Number":a.account_number,"Account Name":a.account_name,"Adjusted Debit":F.debitCol||"","Adjusted Credit":F.creditCol||""}); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(atbRows), "Adjusted Trial Balance");

  const isStart=document.getElementById("isStart").value, isEnd=document.getElementById("isEnd").value;
  if(isStart && isEnd){
    const revRows=accounts.filter(a=>a.account_type==="Revenue").map(a=>({"Line":a.account_name,"Amount":netAmount(entriesForAccountInRange(a.id,isStart,isEnd),"Credit")})).filter(r=>r.Amount!==0);
    const expRows=accounts.filter(a=>a.account_type==="Expense").map(a=>({"Line":a.account_name,"Amount":netAmount(entriesForAccountInRange(a.id,isStart,isEnd),"Debit")})).filter(r=>r.Amount!==0);
    const {revenue,expense,netIncome}=computeNetIncome(isStart,isEnd);
    const isRows=[{"Line":"Period","Amount":isStart+" to "+isEnd},{},...revRows,{"Line":"Total Revenue","Amount":revenue},{},...expRows,{"Line":"Total Expenses","Amount":expense},{},{"Line":"Net Income","Amount":netIncome}];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(isRows), "Income Statement");
  }

  const soeStart=document.getElementById("soeStart").value, soeEnd=document.getElementById("soeEnd").value;
  if(soeStart && soeEnd){
    const {beginning,investments,netIncome,drawings,ending}=computeEquity(soeStart,soeEnd);
    const soeRows=[{"Line":"Period","Amount":soeStart+" to "+soeEnd},{"Line":"Beginning Capital","Amount":beginning},{"Line":"Owner Investments","Amount":investments},
      {"Line":"Net Income","Amount":netIncome},{"Line":"Owner Drawings","Amount":-drawings},{"Line":"Ending Capital","Amount":ending}];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(soeRows), "Statement of Owner's Equity");
  }

  const sfpStart=document.getElementById("sfpStart").value, sfpEnd=document.getElementById("sfpEnd").value;
  if(sfpStart && sfpEnd && sfpStart<=sfpEnd){
    const p=computeFinancialPosition(sfpStart,sfpEnd), L=rows=>rows.map(r=>({"Line":r.name,"Amount":r.amt}));
    const sfpRows=[{"Line":"As of","Amount":sfpEnd},{"Line":"Equity period","Amount":sfpStart+" to "+sfpEnd},{},{"Line":"Current Assets"},...L(p.curAssets),{"Line":"Non-current Assets"},...L(p.ncAssets),
      {"Line":"Total Assets","Amount":p.totalAssets},{},{"Line":"Current Liabilities"},...L(p.curLiabs),{"Line":"Non-current Liabilities"},...L(p.ncLiabs),
      {"Line":"Total Liabilities","Amount":p.totalLiabs},{},{"Line":"Beginning Capital","Amount":p.beginning},{"Line":"Owner Investments","Amount":p.investments},
      {"Line":"Net Income","Amount":p.netIncome},{"Line":"Owner Drawings","Amount":-p.drawings},{"Line":"Total Owner's Equity","Amount":p.totalEquity},{},
      {"Line":"Total Liabilities and Owner's Equity","Amount":p.totalLiabs+p.totalEquity}];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sfpRows), "Financial Position");
  }

  XLSX.writeFile(wb, "accounting-export.xlsx");
  toast("Exported to Excel");
});
})();
