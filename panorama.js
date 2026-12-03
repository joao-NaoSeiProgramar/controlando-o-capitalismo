const $ = id => document.getElementById(id);
const searchFilter = $("searchFilter");
let categorySelection = null;
let flowSelection = null;
const palette = ["#248756","#c49b4c","#6587af","#a46ba6","#dd775b","#5d9b9d","#8a9e50","#a58c77","#777fa4"];
const cents = item => Math.round(item.amount * 100);
const totalFor = (items, type) => items.filter(item => item.type === type).reduce((sum,item)=>sum+cents(item),0);
function addDays(value, days) {
  const d = new Date(value + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
function periodBounds() {
  const mode = $("periodMode").value;
  const date = $("periodDate").value || localDate();
  const month = $("periodMonth").value || localDate().slice(0,7);
  const rawYear = Number($("periodYear").value);
  const year = Number.isInteger(rawYear) && rawYear >= 1900 && rawYear <= 9999 ? String(rawYear) : localDate().slice(0,4);
  if (mode === "day") return [date,date];
  if (mode === "week") {
    const day = new Date(date+"T12:00:00Z").getUTCDay();
    const start = addDays(date,-((day+6)%7));
    return [start,addDays(start,6)];
  }
  if (mode === "month") {
    const [y,m] = month.split("-").map(Number);
    const end = new Date(Date.UTC(y,m,0)).getUTCDate();
    return [month+"-01",month+"-"+String(end).padStart(2,"0")];
  }
  if (mode === "year") return [year+"-01-01",year+"-12-31"];
  return ["0000-01-01","9999-12-31"];
}
function periodTransactions() {
  const [start,end] = periodBounds();
  return transactions.filter(item=>item.date>=start && item.date<=end);
}
function resetSelections() {
  categorySelection = null;
  flowSelection = null;
  $("categoryDetail").textContent = "Selecione uma categoria para detalhar.";
  $("flowDetail").textContent = "Selecione uma barra para ver o valor.";
}
function updatePeriod() {
  const mode = $("periodMode").value;
  $("dateWrap").hidden = !["day","week"].includes(mode);
  $("monthWrap").hidden = mode!=="month";
  $("yearWrap").hidden = mode!=="year";
  const [start,end] = periodBounds();
  $("periodLabel").textContent = mode === "all" ? "Todas as movimentações registradas" : formatDate(start)+(start===end?"":" a "+formatDate(end));
  resetSelections(); renderTransactions();
}
function chartBuckets(items) {
  const mode = $("periodMode").value;
  const [start,end] = periodBounds();
  let keys = [];
  let keyLength = 10;
  if (mode === "day") keys = [start];
  if (mode === "week" || mode === "month") for(let d=start;d<=end;d=addDays(d,1)) keys.push(d);
  if (mode === "year") { keyLength=7; keys=Array.from({length:12},(_,i)=>start.slice(0,4)+"-"+String(i+1).padStart(2,"0")); }
  if (mode === "all") {
    keyLength=7;
    keys=[...new Set(items.map(i=>i.date.slice(0,7)))].sort();
    if(keys.length>24) {keyLength=4; keys=[...new Set(items.map(i=>i.date.slice(0,4)))].sort();}
  }
  return {keyLength, groups:keys.map(key=>{
    const rows=items.filter(i=>i.date.slice(0,keyLength)===key);
    const income=totalFor(rows,"income"),expense=totalFor(rows,"expense");
    return {key,income,expense,balance:income-expense,label:keyLength===10?key.slice(8)+"/"+key.slice(5,7):keyLength===7?key.slice(5)+"/"+key.slice(2,4):key};
  })};
}
function renderCharts() {
  const items=periodTransactions();
  const {groups,keyLength}=chartBuckets(items);
  const series=$("chartSeries").value;
  const types=series==="both"?["income","expense"]:[series];
  const names={income:"Receitas",expense:"Despesas",balance:"Saldo"};
  const max=Math.max(1,...groups.flatMap(g=>types.map(t=>Math.abs(g[t]))));
  $("flowLegend").innerHTML=types.map(t=>`<span><i class="legend-dot ${t}"></i>${names[t]}</span>`).join("");
  $("flowChart").replaceChildren();
  if(!groups.length) $("flowChart").textContent="Nenhuma movimentação neste período.";
  else {
    const plot=document.createElement("div"); plot.className="bar-plot"+(series==="balance"?" signed-plot":""); plot.style.minWidth=Math.max(0,groups.length*32)+"px";
    groups.forEach((g,i)=>{
      const column=document.createElement("div"); column.className="bar-column";
      const bars=document.createElement("div"); bars.className="bars";
      types.forEach(t=>{
        const b=document.createElement("button"); b.className="chart-bar "+t+(g[t]<0?" negative":"");
        b.style.height=Math.max(1,Math.abs(g[t])/max*100*(series==="balance"?0.48:1))+"%"; if(g[t]===0)b.classList.add("zero-bar"); b.style.animationDelay=Math.min(i*20,400)+"ms";
        b.title=g.label+" · "+names[t]+": "+currency(g[t]/100); b.setAttribute("aria-label",b.title);
        b.setAttribute("aria-pressed",String(flowSelection?.keys.includes(g.key)||false));
        b.addEventListener("click",()=>{
          const active=flowSelection?.keys.includes(g.key); flowSelection=active?null:{keys:[g.key],keyLength}; categorySelection=null;filter.value="all";
          $("flowDetail").textContent=active?"Selecione uma barra para ver o valor.":b.title+" · tabela filtrada";
          $("categoryDetail").textContent="Selecione uma categoria para detalhar."; renderTransactions();
        }); bars.appendChild(b);
      });
      const label=document.createElement("span");label.className="bar-label";label.textContent=g.label; column.append(bars,label);plot.appendChild(column);
    }); $("flowChart").appendChild(plot);
  }
  const catType=$("categorySeries").value;
  const rows=items.filter(i=>i.type===catType);
  const totals=categories.map((category,i)=>({category,color:palette[i],value:rows.filter(r=>r.category===category).reduce((s,r)=>s+cents(r),0)})).filter(x=>x.value>0).sort((a,b)=>b.value-a.value);
  const total=totals.reduce((s,x)=>s+x.value,0);
  $("categoryChart").replaceChildren(); $("categoryLegend").replaceChildren();
  let offset=0;
  const stops=totals.map(x=>{const from=offset;offset+=x.value/total*100;return `${x.color} ${from}% ${offset}%`;});
  const donut=document.createElement("div");donut.className="donut";donut.style.background=total?`conic-gradient(${stops.join(",")})`:"var(--line)";
  const middle=document.createElement("div");middle.className="donut-hole";
  const caption=document.createElement("span");caption.textContent=catType==="expense"?"Despesas":"Receitas";
  const amount=document.createElement("strong");amount.textContent=currency(total/100);middle.append(caption,amount);donut.appendChild(middle);$("categoryChart").appendChild(donut);
  if(!total) $("categoryLegend").textContent="Nenhum valor registrado.";
  totals.forEach(x=>{
    const b=document.createElement("button");b.className="category-item";b.setAttribute("aria-pressed",String(categorySelection?.category===x.category && categorySelection.type===catType));
    b.innerHTML=`<i style="background:${x.color}"></i><span>${escapeHTML(x.category)}</span><strong>${(x.value/total*100).toLocaleString("pt-BR",{maximumFractionDigits:1})}%</strong>`;
    b.title=x.category+": "+currency(x.value/100);
    b.addEventListener("click",()=>{const active=categorySelection?.category===x.category && categorySelection.type===catType;categorySelection=active?null:{category:x.category,type:catType};flowSelection=null;filter.value="all";$("categoryDetail").textContent=active?"Selecione uma categoria para detalhar.":b.title+" · tabela filtrada";$("flowDetail").textContent="Selecione uma barra para ver o valor.";renderTransactions();});$("categoryLegend").appendChild(b);
  });
  if(total) {
    donut.setAttribute("aria-label","Gráfico de categorias. Selecione uma fatia ou use os botões abaixo.");
    donut.style.cursor="pointer";
    donut.addEventListener("click",event=>{
      if(middle.contains(event.target))return;
      const rect=donut.getBoundingClientRect();const angle=(Math.atan2(event.clientX-rect.left-rect.width/2,-(event.clientY-rect.top-rect.height/2))*180/Math.PI+360)%360;
      let sum=0;const index=totals.findIndex(x=>{sum+=x.value/total*360;return angle<sum;});
      if(index>=0) $("categoryLegend").children[index].click();
    });
  }
  const income=totalFor(items,"income"),expense=totalFor(items,"expense");
  $("insightText").textContent=!items.length?"Registre movimentações para acompanhar seu dinheiro.":income===0?"Não há receitas registradas neste período.":`Você utilizou ${(expense/income*100).toLocaleString("pt-BR",{maximumFractionDigits:1})}% das receitas do período em despesas.`;
  $("demoBtn").hidden=Boolean(session)||transactions.length>0;
}
function csvCell(value) {
  let text=String(value); if(/^[\s]*[=+\-@]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
function initializePanorama() {
  const today=localDate();$("periodDate").value=today;$("periodMonth").value=today.slice(0,7);$("periodYear").value=today.slice(0,4);
  $("periodLabel").textContent="Todas as movimentações registradas";
  ["periodMode","periodDate","periodMonth","periodYear"].forEach(id=>$(id).addEventListener("change",updatePeriod));
  searchFilter.addEventListener("input",renderTransactions);
  ["chartSeries","categorySeries"].forEach(id=>$(id).addEventListener("change",()=>{resetSelections();renderTransactions();}));
  $("exportBtn").addEventListener("click",()=>{
    const rows=periodTransactions();
    if(!rows.length){showToast("Não há movimentações para exportar.");return;}
    const text="\ufeffDescrição;Categoria;Data;Tipo;Valor (R$)\r\n"+rows.map(i=>[i.description,i.category,i.date,i.type==="income"?"Receita":"Despesa",i.amount.toFixed(2).replace(".",",")].map(csvCell).join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="movimentacoes-periodo.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  $("demoBtn").addEventListener("click",async()=>{
    if(session||transactions.length||!confirm("Adicionar movimentações fictícias ao armazenamento local para demonstrar o sistema?"))return;
    const today=localDate();const data=[["Exemplo: salário",2400,"income","Salário",0],["Exemplo: mercado",180.50,"expense","Alimentação",0],["Exemplo: internet",99.90,"expense","Moradia",-2],["Exemplo: trabalho extra",350,"income","Freelance",-4],["Exemplo: transporte",75,"expense","Transporte",-6],["Exemplo: lazer",130,"expense","Lazer",-12],["Exemplo: farmácia",54.90,"expense","Saúde",-35]];
    const records=data.map(([description,amount,type,category,delta],i)=>({id:crypto.randomUUID?crypto.randomUUID():"demo-"+Date.now()+"-"+i,description,amount,type,category,date:addDays(today,delta),createdAt:Date.now()+i}));
    if(await saveTransactions(records)){ $("periodMode").value="all";updatePeriod();showToast("Dados fictícios adicionados."); }
  });
}
