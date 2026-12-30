// ========================================================
// 個人金融與資產管理系統 - 第 2 步：F1 記帳 + F2 圖表報表
// 安全守則：所有動態文字皆以 textContent 建立，避免 XSS
// ========================================================

const STORAGE_KEY = "finance_mvp_transactions_v1";

// 期末報告指定之 8 筆收支測試資料
function getDemoTransactions() {
  return [
    { id: "t1", date: "2026-12-01", type: "income", category: "薪資", title: "薪資", amount: 65600 },
    { id: "t2", date: "2026-12-03", type: "expense", category: "餐飲", title: "聚餐", amount: 1350 },
    { id: "t3", date: "2026-12-05", type: "expense", category: "交通", title: "交通", amount: 1080 },
    { id: "t4", date: "2026-12-06", type: "expense", category: "餐飲", title: "晚餐", amount: 560 },
    { id: "t5", date: "2026-12-08", type: "expense", category: "服飾", title: "衣服", amount: 680 },
    { id: "t6", date: "2026-12-10", type: "expense", category: "娛樂", title: "卡拉OK", amount: 5000 },
    { id: "t7", date: "2026-12-12", type: "expense", category: "禮品", title: "聖誕禮物", amount: 2960 },
    { id: "t8", date: "2026-12-15", type: "expense", category: "房租", title: "房租", amount: 12000 }
  ];
}

let transactions = loadTransactions();
let pieChart = null;
let barChart = null;

function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn("讀取 localStorage 失敗，改用預設測試資料", err);
  }
  return getDemoTransactions();
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function fmtTwd(n) {
  return `NT$ ${Math.round(n).toLocaleString("zh-Hant")}`;
}

function getSummary() {
  let income = 0;
  let expense = 0;
  const catExpense = {};
  transactions.forEach((t) => {
    if (t.type === "income") {
      income += t.amount;
    } else {
      expense += t.amount;
      catExpense[t.category] = (catExpense[t.category] || 0) + t.amount;
    }
  });
  return { income, expense, balance: income - expense, catExpense };
}

function createEl(tag, attrs = {}, text = "") {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "className") node.className = v;
    else node.setAttribute(k, v);
  });
  if (text !== "") node.textContent = text;
  return node;
}

function makeCard(title, value, hint, valueClass = "") {
  const card = createEl("section", { className: "card" });
  card.appendChild(createEl("h3", {}, title));
  if (value !== null) {
    card.appendChild(createEl("div", { className: `metric-value ${valueClass}`.trim() }, value));
  }
  if (hint) card.appendChild(createEl("p", { className: "hint-text" }, hint));
  return card;
}

// ---------- 頁面路由 ----------
const ROUTES = {
  "/": { title: "首頁儀表板", render: renderHome },
  "/transactions": { title: "記帳與報表圖表", render: renderTransactions },
  "/accounts": { title: "帳戶與資產總覽", render: renderAccounts },
  "/portfolio": { title: "投資與外幣", render: renderPortfolio },
  "/settings": { title: "設定與更多", render: renderSettings },
  "/login": { title: "登入與隱私聲明", render: renderLogin }
};

function renderHome(container) {
  const { income, expense, balance } = getSummary();
  const grid = createEl("div", { className: "grid-2" });
  grid.appendChild(
    makeCard("淨資產（現金結餘）", fmtTwd(balance), "目前為收支結餘；第 3 步將加入股票、外幣與負債", balance >= 0 ? "num-pos" : "num-neg")
  );
  grid.appendChild(
    makeCard("本月收支", fmtTwd(balance), `收入 ${fmtTwd(income)} ｜ 支出 ${fmtTwd(expense)}`)
  );
  grid.appendChild(
    makeCard("資產配置", `共 ${transactions.length} 筆紀錄`, "點擊左側「記帳」查看圓餅圖與長條圖")
  );
  grid.appendChild(
    makeCard("提醒", "已載入測試資料", "點擊右下角「＋」可立即新增收支紀錄")
  );
  container.appendChild(grid);
}

function renderTransactions(container) {
  const { income, expense, balance, catExpense } = getSummary();

  // 統計數字列
  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("總收入", fmtTwd(income), "收入合計", "num-pos"));
  strip.appendChild(makeCard("總支出", fmtTwd(expense), "支出合計", "num-neg"));
  strip.appendChild(makeCard("本期現金結餘", fmtTwd(balance), "總收入 − 總支出"));
  container.appendChild(strip);

  // 圖表區（F2 報表與圖表）
  const chartGrid = createEl("div", { className: "grid-2", style: "margin-bottom: 16px;" });
  const pieCard = createEl("section", { className: "card" });
  pieCard.appendChild(createEl("h3", {}, "支出分類圓餅圖"));
  const pieBox = createEl("div", { className: "chart-box" });
  pieBox.appendChild(createEl("canvas", { id: "expensePieChart" }));
  pieCard.appendChild(pieBox);

  const barCard = createEl("section", { className: "card" });
  barCard.appendChild(createEl("h3", {}, "收支對比長條圖"));
  const barBox = createEl("div", { className: "chart-box" });
  barBox.appendChild(createEl("canvas", { id: "incomeExpenseBarChart" }));
  barCard.appendChild(barBox);

  chartGrid.appendChild(pieCard);
  chartGrid.appendChild(barCard);
  container.appendChild(chartGrid);

  // 明細列表與篩選器
  const listCard = createEl("section", { className: "card" });
  const header = createEl("div", { className: "card-header-flex" });
  header.appendChild(createEl("h3", { style: "margin:0;" }, "收支明細列表"));

  const btnGroup = createEl("div", { className: "btn-group" });
  const btnLoadDemo = createEl("button", { type: "button", className: "btn btn-outline btn-sm" }, "重設為 8 筆測試資料");
  btnLoadDemo.addEventListener("click", () => {
    if (confirm("確定要重設為期末報告的 8 筆收支測試資料嗎？")) {
      transactions = getDemoTransactions();
      saveTransactions();
      renderRoute();
    }
  });
  const btnClear = createEl("button", { type: "button", className: "btn btn-outline btn-sm" }, "清空全部");
  btnClear.addEventListener("click", () => {
    if (confirm("確定要清空所有收支紀錄嗎？")) {
      transactions = [];
      saveTransactions();
      renderRoute();
    }
  });
  btnGroup.appendChild(btnLoadDemo);
  btnGroup.appendChild(btnClear);
  header.appendChild(btnGroup);
  listCard.appendChild(header);

  const filterBar = createEl("div", { className: "filter-bar" });
  const kwInput = createEl("input", { type: "text", id: "txSearch", placeholder: "搜尋項目關鍵字..." });
  const typeSelect = createEl("select", { id: "txTypeFilter" });
  typeSelect.appendChild(createEl("option", { value: "" }, "所有類型"));
  typeSelect.appendChild(createEl("option", { value: "income" }, "僅收入"));
  typeSelect.appendChild(createEl("option", { value: "expense" }, "僅支出"));
  filterBar.appendChild(kwInput);
  filterBar.appendChild(typeSelect);
  listCard.appendChild(filterBar);

  const wrap = createEl("div", { className: "table-wrap" });
  const table = createEl("table", { className: "data-table" });
  const thead = createEl("thead");
  const headRow = createEl("tr");
  ["日期", "類型", "分類", "項目", "金額", "操作"].forEach((h) => headRow.appendChild(createEl("th", {}, h)));
  thead.appendChild(headRow);
  const tbody = createEl("tbody", { id: "txTableBody" });
  table.appendChild(thead);
  table.appendChild(tbody);
  wrap.appendChild(table);
  listCard.appendChild(wrap);
  container.appendChild(listCard);

  function drawTable() {
    const kw = kwInput.value.trim().toLowerCase();
    const fType = typeSelect.value;
    tbody.replaceChildren();

    const filtered = transactions
      .filter((t) => {
        if (fType && t.type !== fType) return false;
        if (kw && !t.title.toLowerCase().includes(kw) && !t.category.toLowerCase().includes(kw)) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    if (filtered.length === 0) {
      const tr = createEl("tr");
      tr.appendChild(createEl("td", { colspan: "6", className: "hint-text" }, "目前沒有符合條件的紀錄。"));
      tbody.appendChild(tr);
      return;
    }

    filtered.forEach((t) => {
      const tr = createEl("tr");
      tr.appendChild(createEl("td", {}, t.date));
      tr.appendChild(createEl("td", {}, t.type === "income" ? "收入" : "支出"));
      const tdCat = createEl("td");
      tdCat.appendChild(createEl("span", { className: "tag" }, t.category));
      tr.appendChild(tdCat);
      tr.appendChild(createEl("td", {}, t.title));

      const sign = t.type === "income" ? "+" : "-";
      const cls = t.type === "income" ? "num-pos" : "num-neg";
      tr.appendChild(createEl("td", { className: cls }, `${sign}${fmtTwd(t.amount)}`));

      const tdOp = createEl("td");
      const delBtn = createEl("button", { type: "button", className: "btn btn-danger" }, "刪除");
      delBtn.addEventListener("click", () => {
        transactions = transactions.filter((x) => x.id !== t.id);
        saveTransactions();
        renderRoute();
      });
      tdOp.appendChild(delBtn);
      tr.appendChild(tdOp);
      tbody.appendChild(tr);
    });
  }

  kwInput.addEventListener("input", drawTable);
  typeSelect.addEventListener("change", drawTable);
  drawTable();

  // 繪製 Chart.js 圖表
  if (typeof Chart !== "undefined") {
    if (pieChart) pieChart.destroy();
    const pieEl = document.getElementById("expensePieChart");
    if (pieEl) {
      pieChart = new Chart(pieEl, {
        type: "pie",
        data: {
          labels: Object.keys(catExpense),
          datasets: [{ data: Object.values(catExpense) }]
        },
        options: { responsive: true, maintainAspectRatio: false }
      });
    }

    if (barChart) barChart.destroy();
    const barEl = document.getElementById("incomeExpenseBarChart");
    if (barEl) {
      barChart = new Chart(barEl, {
        type: "bar",
        data: {
          labels: ["總收入", "總支出", "結餘"],
          datasets: [{
            label: "金額 (TWD)",
            data: [income, expense, balance],
            backgroundColor: ["#dc2626", "#16a34a", "#2563eb"]
          }]
        },
        options: { responsive: true, maintainAspectRatio: false }
      });
    }
  }
}

function renderAccounts(container) {
  container.appendChild(
    makeCard("帳戶管理與分期試算（第 3 步實作）", null, "依類型分組顯示現金、銀行、券商帳戶與分期負債試算。")
  );
}

function renderPortfolio(container) {
  container.appendChild(
    makeCard("投資與外幣（第 3 步實作）", null, "這裡將顯示台股 2330、0050、美股 MU 及 USD/JPY/EUR 損益與匯率換算。")
  );
}

function renderSettings(container) {
  const card = makeCard("設定與隱私", null, "可在此切換深淺色主題、管理分類，後續步驟將加入 CSV/JSON 匯出與刪除帳號。");
  const btn = createEl("button", { type: "button", className: "btn btn-outline", style: "margin-top: 12px;" }, "切換深淺色主題");
  btn.addEventListener("click", toggleTheme);
  card.appendChild(btn);
  container.appendChild(card);
}

function renderLogin(container) {
  container.appendChild(
    makeCard("Google 登入（第 4 步實作）", null, "只使用 Google 帳號登入，不索取任何網銀或券商密碼。第 4 步將串接 Firebase Authentication 與 Firestore 安全規則。")
  );
}

function getCurrentRoute() {
  const raw = window.location.hash.replace(/^#/, "");
  return ROUTES[raw] ? raw : "/";
}

function renderRoute() {
  const routeKey = getCurrentRoute();
  const route = ROUTES[routeKey];
  document.getElementById("pageTitle").textContent = route.title;

  const container = document.getElementById("appView");
  container.replaceChildren();
  route.render(container);

  document.querySelectorAll("[data-route]").forEach((link) => {
    link.classList.toggle("active", link.getAttribute("data-route") === routeKey);
  });
}

// 主題切換
function toggleTheme() {
  const isDark = document.body.classList.contains("theme-dark");
  document.body.classList.toggle("theme-dark", !isDark);
  document.body.classList.toggle("theme-light", isDark);
  localStorage.setItem("finance_theme", !isDark ? "dark" : "light");
}

function initTheme() {
  const saved = localStorage.getItem("finance_theme");
  if (saved === "dark") document.body.classList.add("theme-dark");
  if (saved === "light") document.body.classList.add("theme-light");
}

// 快速記帳面板邏輯
const modal = document.getElementById("quickModal");
const quickForm = document.getElementById("quickForm");

function openModal() {
  document.getElementById("quickDate").value = new Date().toISOString().slice(0, 10);
  modal.classList.remove("hidden");
  document.getElementById("quickAmount").focus();
}

function closeModal() {
  modal.classList.add("hidden");
  quickForm.reset();
}

quickForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const type = quickForm.querySelector('input[name="quickType"]:checked').value;
  const amount = parseInt(document.getElementById("quickAmount").value, 10);
  const category = document.getElementById("quickCategory").value;
  const date = document.getElementById("quickDate").value || new Date().toISOString().slice(0, 10);
  const title = document.getElementById("quickTitle").value.trim() || category;

  if (!amount || amount <= 0) return;

  transactions.push({
    id: `t${Date.now()}`,
    date,
    type,
    category,
    title,
    amount
  });
  saveTransactions();
  closeModal();
  renderRoute();
});

document.getElementById("fabAdd").addEventListener("click", openModal);
document.getElementById("btnCloseModal").addEventListener("click", closeModal);
document.getElementById("btnQuickClose").addEventListener("click", closeModal);
document.getElementById("btnToggleTheme").addEventListener("click", toggleTheme);

window.addEventListener("hashchange", renderRoute);
initTheme();
renderRoute();