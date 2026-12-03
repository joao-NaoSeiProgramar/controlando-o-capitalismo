const STORAGE_KEY = "controlando-capitalismo-transactions-v1";

const form = document.querySelector("#transactionForm");
const dialog = document.querySelector("#transactionDialog");
const list = document.querySelector("#transactionList");
const emptyState = document.querySelector("#emptyState");
const filter = document.querySelector("#typeFilter");
const toast = document.querySelector("#toast");

const categories = Array.from(document.querySelector("#category").options, option => option.value);
let transactions = loadTransactions();
let toastTimer;

function loadTransactions() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(validRecord) : [];
  } catch {
    return [];
  }
}

function validRecord(item) {
  return item && typeof item.id === "string" && /^[a-zA-Z0-9-]+$/.test(item.id) && typeof item.description === "string" && item.description.trim().length > 0 && item.description.length <= 60 && Number.isFinite(item.amount) && item.amount >= 0.01 && item.amount <= 999999999 && ["income", "expense"].includes(item.type) && categories.includes(item.category) && validDate(item.date) && Number.isFinite(item.createdAt);
}
function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
function localDate(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth()+1).padStart(2,"0"), String(now.getDate()).padStart(2,"0")].join("-");
}
let saving = false;
async function saveTransactions(next) {
  if (saving) return false;
  saving = true;
  try {
    if (session) {
      await refreshCloudSession();
      const removed = transactions.filter(item => !next.some(n => n.id === item.id));
      for (const item of removed) await request("/rest/v1/transactions?id=eq."+item.id, {method:"DELETE"});
      const changed = next.filter(item => !transactions.some(old => JSON.stringify(old) === JSON.stringify(item)));
      if (changed.length) await request("/rest/v1/transactions?on_conflict=id", {method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify(changed.map(item=>({id:item.id,user_id:session.user.id,description:item.description,amount:item.amount,transaction_date:item.date,type:item.type,category:item.category,created_at:new Date(item.createdAt).toISOString()})))});
    } else localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    transactions = next;
    return true;
  } catch { showToast("Não foi possível salvar. Tente novamente."); return false; }
  finally { saving = false; }
}

function currency(value) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatDate(dateString) {
  if (!dateString) return "—";
  const [year, month, day] = dateString.split("-");
  return `${day}/${month}/${year}`;
}

function updateDashboard() {
  const income = periodTransactions().filter(item => item.type === "income").reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  const expense = periodTransactions().filter(item => item.type === "expense").reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  document.querySelector("#balanceValue").textContent = currency((income - expense)/100);
  document.querySelector("#incomeValue").textContent = currency(income/100);
  document.querySelector("#expenseValue").textContent = currency(expense/100);
}

function renderTransactions() {
  const selectedType = filter.value;
  const visible = periodTransactions()
    .filter(item => (selectedType === "all" || item.type === selectedType) && (!categorySelection || (item.category === categorySelection.category && item.type === categorySelection.type)) && (!flowSelection || flowSelection.keys.includes(item.date.slice(0, flowSelection.keyLength))) && (!searchFilter.value.trim() || (item.description + " " + item.category).toLocaleLowerCase("pt-BR").includes(searchFilter.value.trim().toLocaleLowerCase("pt-BR"))))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  list.innerHTML = "";
  emptyState.classList.toggle("visible", visible.length === 0);

  visible.forEach(item => {
    const row = document.createElement("tr");
    const typeLabel = item.type === "income" ? "Receita" : "Despesa";
    const sign = item.type === "income" ? "+" : "−";
    row.innerHTML = `
      <td>${escapeHTML(item.description)}</td>
      <td>${escapeHTML(item.category)}</td>
      <td>${formatDate(item.date)}</td>
      <td><span class="type-pill ${item.type}">${typeLabel}</span></td>
      <td class="align-right amount-${item.type}">${sign} ${currency(item.amount)}</td>
      <td><div class="row-actions">
        <button class="icon-button" data-action="edit" data-id="${item.id}" aria-label="Editar ${escapeHTML(item.description)}">Editar</button>
        <button class="icon-button" data-action="delete" data-id="${item.id}" aria-label="Excluir ${escapeHTML(item.description)}">Excluir</button>
      </div></td>`;
    list.appendChild(row);
  });

  const count = visible.length;
  document.querySelector("#transactionCount").textContent = `${count} ${count === 1 ? "movimentação" : "movimentações"}`;
  updateDashboard();
  renderCharts();
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function openNewDialog() {
  form.reset();
  document.querySelector("#transactionId").value = "";
  document.querySelector("#date").value = localDate();
  document.querySelector("#type").value = "expense";
  document.querySelector("#dialogTitle").textContent = "Adicionar movimentação";
  document.querySelector("#formError").textContent = "";
  dialog.showModal();
  document.querySelector("#description").focus();
}

function openEditDialog(id) {
  const item = transactions.find(transaction => transaction.id === id);
  if (!item) return;
  document.querySelector("#transactionId").value = item.id;
  document.querySelector("#description").value = item.description;
  document.querySelector("#amount").value = item.amount;
  document.querySelector("#date").value = item.date;
  document.querySelector("#type").value = item.type;
  document.querySelector("#category").value = item.category;
  document.querySelector("#dialogTitle").textContent = "Editar movimentação";
  document.querySelector("#formError").textContent = "";
  dialog.showModal();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const id = document.querySelector("#transactionId").value;
  const description = document.querySelector("#description").value.trim();
  const amount = Number(document.querySelector("#amount").value);
  const date = document.querySelector("#date").value;
  const type = document.querySelector("#type").value;
  const category = document.querySelector("#category").value;
  const error = document.querySelector("#formError");

  if (!description || description.length > 60) {
    error.textContent = "Informe uma descrição com até 60 caracteres.";
    return;
  }
  if (!Number.isFinite(amount) || amount < 0.01 || Math.abs(amount*100-Math.round(amount*100)) > 0.00001) {
    error.textContent = "O valor precisa ser maior que zero.";
    return;
  }
  if (amount > 999999999) {
    error.textContent = "O valor ultrapassa o limite permitido.";
    return;
  }
  if (!validDate(date) || !["income", "expense"].includes(type) || !categories.includes(category)) {
    error.textContent = "Confira a data e o tipo da movimentação.";
    return;
  }

  const record = {
    id: id || (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>(c==="x"?Math.random()*16|0:(Math.random()*4|0)+8).toString(16))),
    description, amount: Math.round(amount * 100) / 100, date, type, category,
    createdAt: id ? (transactions.find(item => item.id === id)?.createdAt || Date.now()) : Date.now()
  };

  const next = id ? transactions.map(item => item.id === id ? record : item) : [...transactions, record];
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  const saved = await saveTransactions(next);
  submit.disabled = false;
  if (!saved) { error.textContent = "Não foi possível salvar."; return; }
  showToast(id ? "Movimentação atualizada." : "Movimentação adicionada.");
  renderTransactions();
  dialog.close();
});

list.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "edit") openEditDialog(id);
  if (action === "delete") {
    const item = transactions.find(transaction => transaction.id === id);
    if (!item) return;
    if (confirm(`Deseja excluir "${item.description}"? Essa ação não pode ser desfeita.`)) {
      button.disabled = true;
      const saved = await saveTransactions(transactions.filter(transaction => transaction.id !== id));
      button.disabled = false;
      if (!saved) return;
      renderTransactions();
      showToast("Movimentação excluída.");
    }
  }
});

document.querySelector("#newTransactionBtn").addEventListener("click", openNewDialog);
document.querySelector("#emptyAddBtn").addEventListener("click", openNewDialog);
document.querySelector("#closeDialogBtn").addEventListener("click", () => dialog.close());
document.querySelector("#cancelBtn").addEventListener("click", () => dialog.close());
filter.addEventListener("change", renderTransactions);

let session = null;
const config = window.CAPITALISMO_CONFIG || {};
initializePanorama();
renderTransactions();
const themeBtn = document.querySelector("#themeBtn");
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  themeBtn.textContent = dark ? "☀ Tema claro" : "☾ Tema escuro";
  themeBtn.setAttribute("aria-pressed", String(dark));
  try { localStorage.setItem("capitalismo-theme", dark ? "dark" : "light"); } catch {}
}
try { setTheme(localStorage.getItem("capitalismo-theme") === "dark"); } catch { setTheme(false); }
themeBtn.addEventListener("click", () => setTheme(document.documentElement.dataset.theme !== "dark"));
async function request(path, options = {}) {
  const headers = {apikey:config.key,"Content-Type":"application/json",...options.headers};
  if (session?.access_token) headers.Authorization = "Bearer " + session.access_token;
  else if (config.key.startsWith("eyJ")) headers.Authorization = "Bearer " + config.key;
  const response = await fetch(config.url.replace(/\/$/, "") + path, {...options,headers});
  if (!response.ok) throw new Error("Falha na conexão (" + response.status + ")");
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
const cloudBtn = document.querySelector("#cloudBtn");
const cloudDialog = document.querySelector("#cloudDialog");
const cloudForm = document.querySelector("#cloudForm");
async function refreshCloudSession() {
  if (session && session.expires_at && Date.now()/1000 > session.expires_at - 60) {
    session = await request("/auth/v1/token?grant_type=refresh_token", {method:"POST",body:JSON.stringify({refresh_token:session.refresh_token})});
  }
}
if (/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url || "") && (config.key || "").match(/^(sb_publishable_|eyJ)/)) {
  cloudBtn.hidden = false;
  cloudBtn.addEventListener("click", async () => {
    if (saving) return;
    if (session) {
      try { await request("/auth/v1/logout",{method:"POST"}); } catch {}
      session = null; transactions = loadTransactions(); cloudBtn.textContent = "Conta online";
      document.querySelector("#storageStatus").textContent = "Modo local · dados neste navegador";
      resetSelections(); renderTransactions(); return;
    }
    cloudForm.reset(); document.querySelector("#cloudError").textContent = ""; cloudDialog.showModal();
  });
  document.querySelector("#cloudClose").addEventListener("click",()=>cloudDialog.close());
  cloudForm.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = cloudForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      session = await request("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email:document.querySelector("#cloudEmail").value,password:document.querySelector("#cloudPassword").value})});
      const rows = [];
      for (let offset = 0;; offset += 500) {
        const page = await request("/rest/v1/transactions?select=*&order=id&limit=500&offset="+offset);
        rows.push(...page);
        if (page.length < 500) break;
      }
      transactions = rows.map(r=>({id:r.id,description:r.description,amount:Number(r.amount),date:r.transaction_date,type:r.type,category:r.category,createdAt:Date.parse(r.created_at)})).filter(validRecord);
      cloudBtn.textContent = "Sair da conta";
      document.querySelector("#storageStatus").textContent = "Modo online · Supabase";
      cloudForm.reset(); cloudDialog.close(); resetSelections(); renderTransactions();
    } catch { session = null; document.querySelector("#cloudError").textContent = "Não foi possível entrar. Confira os dados e a configuração."; }
    finally { submit.disabled = false; }
  });
}
