// ========================================================
// 個人金融與資產管理系統 - 第 3 步：投資、外幣、分期試算與總覽
// 安全守則：所有動態文字皆以 textContent 建立，避免 XSS
// ========================================================

const STORAGE_TX_KEY = "finance_mvp_transactions_v1";
const STORAGE_STOCK_KEY = "finance_mvp_stocks_v1";
const STORAGE_FX_KEY = "finance_mvp_fx_v1";
const STORAGE_DEBT_KEY = "finance_mvp_debts_v1";

// ---------- 期末報告預設測試資料 ----------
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

function getDemoStocks() {
  return [
    { id: "s1", market: "TW", symbol: "2330", name: "台積電", buyDate: "2026-11-26", shares: 10, buyPrice: 2150, refPrice: 2150 },
    { id: "s2", market: "TW", symbol: "0050", name: "元大台灣50", buyDate: "2026-11-06", shares: 650, buyPrice: 93, refPrice: 93 },
    { id: "s3", market: "TW", symbol: "0050", name: "元大台灣50", buyDate: "2026-12-15", shares: 175, buyPrice: 86, refPrice: 93 },
    { id: "s4", market: "US", symbol: "MU", name: "美光", buyDate: "2026-07-29", shares: 70, buyPrice: 770, refPrice: 770 },
    { id: "s5", market: "US", symbol: "MU", name: "美光", buyDate: "2026-11-05", shares: 50, buyPrice: 660, refPrice: 770 }
  ];
}

function getDemoFx() {
  return {
    holdings: { USD: 1850, JPY: 250000, EUR: 5000 },
    rates: { USD: 32.0, JPY: 0.215, EUR: 34.5 },
    updatedAt: "預設參考匯率（2026-12-30）",
    isFallback: true
  };
}

function getDemoDebts() {
  return [];
}

function loadJson(key, fallbackFn) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn(`讀取 ${key} 失敗，改用預設資料`, err);
  }
  return fallbackFn();
}

let transactions = loadJson(STORAGE_TX_KEY, getDemoTransactions);
let stocks = loadJson(STORAGE_STOCK_KEY, getDemoStocks);
let fxState = loadJson(STORAGE_FX_KEY, getDemoFx);
let debts = loadJson(STORAGE_DEBT_KEY, getDemoDebts);

let pieChart = null;
let barChart = null;

function saveAll() {
  localStorage.setItem(STORAGE_TX_KEY, JSON.stringify(transactions));
  localStorage.setItem(STORAGE_STOCK_KEY, JSON.stringify(stocks));
  localStorage.setItem(STORAGE_FX_KEY, JSON.stringify(fxState));
  localStorage.setItem(STORAGE_DEBT_KEY, JSON.stringify(debts));
}

// ---------- 即時匯率 API（失敗自動降級） ----------
async function refreshExchangeRates() {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/TWD");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.rates && data.rates.USD && data.rates.JPY && data.rates.EUR) {
      fxState.rates = {
        USD: Number((1 / data.rates.USD).toFixed(2)),
        JPY: Number((1 / data.rates.JPY).toFixed(4)),
        EUR: Number((1 / data.rates.EUR).toFixed(2))
      };
      fxState.updatedAt = `API 更新：${new Date().toLocaleDateString("zh-Hant")}`;
      fxState.isFallback = false;
      saveAll();
      renderRoute();
    }
  } catch {
    fxState.isFallback = true;
  }
}

// ---------- 格式化與核心計算 ----------
function fmtTwd(n) {
  return `NT$ ${Math.round(n).toLocaleString("zh-Hant")}`;
}

function fmtNum(n, digits = 0) {
  return Number(n).toLocaleString("zh-Hant", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function getCashSummary() {
  let income = 0;
  let expense = 0;
  const catExpense = {};
  transactions.forEach((t) => {
    if (t.type === "income") income += t.amount;
    else {
      expense += t.amount;
      catExpense[t.category] = (catExpense[t.category] || 0) + t.amount;
    }
  });
  return { income, expense, balance: income - expense, catExpense };
}

function getStockPositions() {
  const map = {};
  stocks.forEach((s) => {
    const key = `${s.market}:${s.symbol}`;
    if (!map[key]) {
      map[key] = {
        market: s.market,
        symbol: s.symbol,
        name: s.name,
        shares: 0,
        totalCostOrig: 0,
        refPrice: s.refPrice || s.buyPrice,
        lots: []
      };
    }
    map[key].shares += s.shares;
    map[key].totalCostOrig += s.shares * s.buyPrice;
    map[key].refPrice = s.refPrice || map[key].refPrice;
    map[key].lots.push(s);
  });

  return Object.values(map).map((p) => {
    const avgPrice = p.shares > 0 ? p.totalCostOrig / p.shares : 0;
    const marketValueOrig = p.shares * p.refPrice;
    const fxRate = p.market === "US" ? fxState.rates.USD : 1;
    const totalCostTwd = Math.round(p.totalCostOrig * fxRate);
    const marketValueTwd = Math.round(marketValueOrig * fxRate);
    const pnlTwd = marketValueTwd - totalCostTwd;
    const pnlPct = totalCostTwd > 0 ? (pnlTwd / totalCostTwd) * 100 : 0;
    return { ...p, avgPrice, marketValueOrig, totalCostTwd, marketValueTwd, pnlTwd, pnlPct };
  });
}

function getPortfolioSummary() {
  const cash = getCashSummary();
  const positions = getStockPositions();
  const twStockTwd = positions
    .filter((p) => p.market === "TW")
    .reduce((sum, p) => sum + p.marketValueTwd, 0);
  const usStockTwd = positions
    .filter((p) => p.market === "US")
    .reduce((sum, p) => sum + p.marketValueTwd, 0);
  const fxTwd =
    Math.round(fxState.holdings.USD * fxState.rates.USD) +
    Math.round(fxState.holdings.JPY * fxState.rates.JPY) +
    Math.round(fxState.holdings.EUR * fxState.rates.EUR);
  const totalDebt = debts.reduce((sum, d) => sum + d.remainingBalance, 0);
  const totalAssets = cash.balance + twStockTwd + usStockTwd + fxTwd;
  const netWorth = totalAssets - totalDebt;

  return { cash, positions, twStockTwd, usStockTwd, fxTwd, totalDebt, totalAssets, netWorth };
}

function calcInstallment(principal, months, annualRatePct) {
  if (principal <= 0 || months <= 0) return { monthly: 0, totalPaid: 0, totalInterest: 0 };
  if (annualRatePct <= 0) {
    const monthly = Math.round(principal / months);
    return { monthly, totalPaid: principal, totalInterest: 0 };
  }
  const r = annualRatePct / 100 / 12;
  const monthlyRaw = (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  const monthly = Math.round(monthlyRaw);
  const totalPaid = monthly * months;
  return { monthly, totalPaid, totalInterest: totalPaid - principal };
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
  "/accounts": { title: "資產總覽與分期試算", render: renderAccounts },
  "/portfolio": { title: "投資與外幣", render: renderPortfolio },
  "/settings": { title: "設定與更多", render: renderSettings },
  "/login": { title: "登入與隱私聲明", render: renderLogin }
};

function renderHome(container) {
  const p = getPortfolioSummary();
  const grid = createEl("div", { className: "grid-2" });

  // 卡片 1：淨資產（可展開公式）
  const nwCard = makeCard(
    "淨資產",
    fmtTwd(p.netWorth),
    `總資產 ${fmtTwd(p.totalAssets)} − 總負債 ${fmtTwd(p.totalDebt)}`,
    p.netWorth >= 0 ? "num-pos" : "num-neg"
  );
  const details = createEl("details", { className: "formula-box" });
  details.appendChild(createEl("summary", {}, "展開計算公式"));
  details.appendChild(
    createEl(
      "p",
      {},
      `現金結餘 ${fmtTwd(p.cash.balance)} + 台股 ${fmtTwd(p.twStockTwd)} + 美股 ${fmtTwd(p.usStockTwd)} + 外幣 ${fmtTwd(p.fxTwd)} − 負債 ${fmtTwd(p.totalDebt)}`
    )
  );
  nwCard.appendChild(details);
  grid.appendChild(nwCard);

  // 卡片 2：本月收支
  grid.appendChild(
    makeCard("本月收支", fmtTwd(p.cash.balance), `收入 ${fmtTwd(p.cash.income)} ｜ 支出 ${fmtTwd(p.cash.expense)}`)
  );

  // 卡片 3：資產配置摘要
  const stockTotal = p.twStockTwd + p.usStockTwd;
  grid.appendChild(
    makeCard(
      "資產配置摘要",
      `${p.positions.length} 檔持股`,
      `股票 ${fmtTwd(stockTotal)} ｜ 外幣 ${fmtTwd(p.fxTwd)} ｜ 現金 ${fmtTwd(p.cash.balance)}`
    )
  );

  // 卡片 4：提醒與匯率來源
  grid.appendChild(
    makeCard(
      "匯率與提醒",
      fxState.isFallback ? "參考匯率" : "即時匯率",
      `${fxState.updatedAt}（點擊「投資」查看明細）`
    )
  );

  container.appendChild(grid);
}

function renderTransactions(container) {
  const { income, expense, balance, catExpense } = getCashSummary();

  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("總收入", fmtTwd(income), "收入合計", "num-pos"));
  strip.appendChild(makeCard("總支出", fmtTwd(expense), "支出合計", "num-neg"));
  strip.appendChild(makeCard("本期現金結餘", fmtTwd(balance), "總收入 − 總支出"));
  container.appendChild(strip);

  const chartGrid = createEl("div", { className: "grid-2 section-gap" });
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

  const listCard = createEl("section", { className: "card" });
  const header = createEl("div", { className: "card-header-flex" });
  header.appendChild(createEl("h3", { style: "margin:0;" }, "收支明細列表"));

  const btnGroup = createEl("div", { className: "btn-group" });
  const btnLoadDemo = createEl("button", { type: "button", className: "btn btn-outline btn-sm" }, "重設為 8 筆測試資料");
  btnLoadDemo.addEventListener("click", () => {
    if (confirm("確定要重設為期末報告的 8 筆收支測試資料嗎？")) {
      transactions = getDemoTransactions();
      saveAll();
      renderRoute();
    }
  });
  const btnClear = createEl("button", { type: "button", className: "btn btn-outline btn-sm" }, "清空全部");
  btnClear.addEventListener("click", () => {
    if (confirm("確定要清空所有收支紀錄嗎？")) {
      transactions = [];
      saveAll();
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
        saveAll();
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

// ---------- 第 3 步：投資與外幣 ----------
function renderPortfolio(container) {
  const { positions, twStockTwd, usStockTwd, fxTwd } = getPortfolioSummary();

  // 摘要列
  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("台股市值", fmtTwd(twStockTwd), "2330、0050 等台股合計"));
  strip.appendChild(makeCard("美股市值 (折合 TWD)", fmtTwd(usStockTwd), `匯率 1 USD = ${fxState.rates.USD} TWD`));
  strip.appendChild(makeCard("外幣總市值 (折合 TWD)", fmtTwd(fxTwd), "USD / JPY / EUR 合計"));
  container.appendChild(strip);

  // 持股彙總表（加權平均成本）
  const stockCard = createEl("section", { className: "card section-gap" });
  const header = createEl("div", { className: "card-header-flex" });
  header.appendChild(createEl("h3", { style: "margin:0;" }, "股票持股彙總（加權平均法）"));
  const btnResetStock = createEl("button", { type: "button", className: "btn btn-outline btn-sm" }, "重設為測試持股");
  btnResetStock.addEventListener("click", () => {
    if (confirm("確定重設為期末報告的 2330、0050、MU 持股嗎？")) {
      stocks = getDemoStocks();
      saveAll();
      renderRoute();
    }
  });
  header.appendChild(btnResetStock);
  stockCard.appendChild(header);

  const wrap = createEl("div", { className: "table-wrap" });
  const table = createEl("table", { className: "data-table" });
  const thead = createEl("thead");
  const hr = createEl("tr");
  ["市場", "代號 / 名稱", "總股數", "加權平均價", "總成本(原幣)", "參考市價", "市值(TWD)", "未實現損益(TWD)"].forEach((h) =>
    hr.appendChild(createEl("th", {}, h))
  );
  thead.appendChild(hr);
  const tbody = createEl("tbody");

  positions.forEach((pos) => {
    const unit = pos.market === "US" ? "USD" : "TWD";
    const tr = createEl("tr");
    tr.appendChild(createEl("td", {}, pos.market === "US" ? "美股" : "台股"));
    tr.appendChild(createEl("td", {}, `${pos.symbol} ${pos.name}`));
    tr.appendChild(createEl("td", {}, `${fmtNum(pos.shares)} 股`));
    tr.appendChild(createEl("td", {}, `${fmtNum(pos.avgPrice, 2)} ${unit}`));
    tr.appendChild(createEl("td", {}, `${fmtNum(pos.totalCostOrig, 0)} ${unit}`));
    tr.appendChild(createEl("td", {}, `${fmtNum(pos.refPrice, 2)} ${unit}`));
    tr.appendChild(createEl("td", {}, fmtTwd(pos.marketValueTwd)));

    const pnlCls = pos.pnlTwd > 0 ? "num-pos" : pos.pnlTwd < 0 ? "num-neg" : "";
    const prefix = pos.pnlTwd > 0 ? "+" : "";
    tr.appendChild(createEl("td", { className: pnlCls }, `${prefix}${fmtTwd(pos.pnlTwd)} (${prefix}${pos.pnlPct.toFixed(1)}%)`));
    tbody.appendChild(tr);
  });

  table.appendChild(thead);
  table.appendChild(tbody);
  wrap.appendChild(table);
  stockCard.appendChild(wrap);
  stockCard.appendChild(
    createEl("p", { className: "hint-text", style: "margin-top:8px;" }, "※ 績效僅由交易紀錄計算且不可手改；參考市價與買入紀錄用於試算，不構成任何投資建議。")
  );
  container.appendChild(stockCard);

  // 新增股票買入紀錄表單
  const addStockCard = createEl("section", { className: "card section-gap" });
  addStockCard.appendChild(createEl("h3", {}, "新增分批買入紀錄"));
  const form = createEl("form", { className: "inline-form-grid" });

  const marketSel = createEl("select", { id: "stMarket" });
  marketSel.appendChild(createEl("option", { value: "TW" }, "台股 (TWD)"));
  marketSel.appendChild(createEl("option", { value: "US" }, "美股 (USD)"));

  const lMarket = createEl("label", {}, "市場");
  lMarket.appendChild(marketSel);
  const lSym = createEl("label", {}, "代號");
  lSym.appendChild(createEl("input", { type: "text", id: "stSymbol", placeholder: "如 2330", required: "required" }));
  const lName = createEl("label", {}, "名稱");
  lName.appendChild(createEl("input", { type: "text", id: "stName", placeholder: "如 台積電", required: "required" }));
  const lDate = createEl("label", {}, "買入日期");
  lDate.appendChild(createEl("input", { type: "date", id: "stDate", value: "2026-12-30", required: "required" }));
  const lShares = createEl("label", {}, "股數");
  lShares.appendChild(createEl("input", { type: "number", id: "stShares", min: "1", step: "1", placeholder: "10", required: "required" }));
  const lPrice = createEl("label", {}, "買入價(原幣)");
  lPrice.appendChild(createEl("input", { type: "number", id: "stPrice", min: "0.01", step: "0.01", placeholder: "2150", required: "required" }));
  const lRef = createEl("label", {}, "目前參考價");
  lRef.appendChild(createEl("input", { type: "number", id: "stRef", min: "0.01", step: "0.01", placeholder: "選填" }));

  const submitBtn = createEl("button", { type: "submit", className: "btn btn-primary" }, "加入持股");
  form.append(lMarket, lSym, lName, lDate, lShares, lPrice, lRef, submitBtn);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const buyPrice = parseFloat(document.getElementById("stPrice").value);
    const refVal = parseFloat(document.getElementById("stRef").value);
    stocks.push({
      id: `s${Date.now()}`,
      market: marketSel.value,
      symbol: document.getElementById("stSymbol").value.trim().toUpperCase(),
      name: document.getElementById("stName").value.trim(),
      buyDate: document.getElementById("stDate").value,
      shares: parseInt(document.getElementById("stShares").value, 10),
      buyPrice,
      refPrice: isNaN(refVal) ? buyPrice : refVal
    });
    saveAll();
    renderRoute();
  });
  addStockCard.appendChild(form);
  container.appendChild(addStockCard);

  // 外幣資產與匯率換算
  const fxCard = createEl("section", { className: "card" });
  const fxHead = createEl("div", { className: "card-header-flex" });
  fxHead.appendChild(createEl("h3", { style: "margin:0;" }, "外幣持有資產與匯率換算"));

  const badge = createEl(
    "span",
    { className: fxState.isFallback ? "warn-pill" : "rate-pill" },
    fxState.updatedAt
  );
  fxHead.appendChild(badge);
  fxCard.appendChild(fxHead);

  const fxGrid = createEl("div", { className: "currency-grid" });
  [
    { code: "USD", label: "美元 (USD)", rate: fxState.rates.USD },
    { code: "JPY", label: "日幣 (JPY)", rate: fxState.rates.JPY },
    { code: "EUR", label: "歐元 (EUR)", rate: fxState.rates.EUR }
  ].forEach((c) => {
    const amt = fxState.holdings[c.code] || 0;
    const twd = Math.round(amt * c.rate);
    const box = createEl("div", { className: "card" });
    box.appendChild(createEl("h3", {}, c.label));
    box.appendChild(createEl("div", { className: "metric-value" }, `${fmtNum(amt)}`));
    box.appendChild(createEl("p", { className: "hint-text" }, `匯率：${c.rate}｜折合 ${fmtTwd(twd)}`));
    fxGrid.appendChild(box);
  });
  fxCard.appendChild(fxGrid);
  container.appendChild(fxCard);
}

// ---------- 第 3 步：資產總覽與分期試算 ----------
function renderAccounts(container) {
  const p = getPortfolioSummary();

  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("總資產", fmtTwd(p.totalAssets), "現金結餘 + 台股 + 美股 + 外幣"));
  strip.appendChild(makeCard("總負債", fmtTwd(p.totalDebt), `共 ${debts.length} 筆分期／負債`));
  strip.appendChild(makeCard("淨資產", fmtTwd(p.netWorth), "總資產 − 總負債", p.netWorth >= 0 ? "num-pos" : "num-neg"));
  container.appendChild(strip);

  // 分期付款試算工具
  const calcCard = createEl("section", { className: "card section-gap" });
  calcCard.appendChild(createEl("h3", {}, "分期付款試算工具（本息平均攤還）"));
  const form = createEl("form", { className: "inline-form-grid" });

  const lTitle = createEl("label", {}, "項目名稱");
  lTitle.appendChild(createEl("input", { type: "text", id: "debtTitle", placeholder: "如 筆電分期", required: "required" }));
  const lPrincipal = createEl("label", {}, "總金額 (TWD)");
  lPrincipal.appendChild(createEl("input", { type: "number", id: "debtPrincipal", min: "1", step: "1", value: "36000", required: "required" }));
  const lMonths = createEl("label", {}, "期數 (月)");
  lMonths.appendChild(createEl("input", { type: "number", id: "debtMonths", min: "1", step: "1", value: "12", required: "required" }));
  const lRate = createEl("label", {}, "年利率 (%)");
  lRate.appendChild(createEl("input", { type: "number", id: "debtRate", min: "0", step: "0.1", value: "0", required: "required" }));

  form.append(lTitle, lPrincipal, lMonths, lRate);
  calcCard.appendChild(form);

  const resultText = createEl("p", { className: "hint-text", style: "margin: 10px 0; font-weight: 600;" }, "");
  const btnRow = createEl("div", { className: "btn-group" });
  const btnAddDebt = createEl("button", { type: "button", className: "btn btn-primary btn-sm" }, "將此筆加入總負債");
  btnRow.appendChild(btnAddDebt);
  calcCard.appendChild(resultText);
  calcCard.appendChild(btnRow);

  function updateCalc() {
    const principal = parseInt(document.getElementById("debtPrincipal").value, 10) || 0;
    const months = parseInt(document.getElementById("debtMonths").value, 10) || 1;
    const rate = parseFloat(document.getElementById("debtRate").value) || 0;
    const res = calcInstallment(principal, months, rate);
    resultText.textContent = `試算結果：每期應繳 ${fmtTwd(res.monthly)}｜總利息 ${fmtTwd(res.totalInterest)}｜總還款 ${fmtTwd(res.totalPaid)}`;
    return { principal, months, rate, ...res };
  }

  ["debtPrincipal", "debtMonths", "debtRate"].forEach((id) =>
    document.getElementById(id).addEventListener("input", updateCalc)
  );
  updateCalc();

  btnAddDebt.addEventListener("click", () => {
    const title = document.getElementById("debtTitle").value.trim() || "分期負債";
    const info = updateCalc();
    if (info.principal <= 0) return;
    debts.push({
      id: `d${Date.now()}`,
      title,
      principal: info.principal,
      months: info.months,
      rate: info.rate,
      monthly: info.monthly,
      remainingBalance: info.totalPaid
    });
    saveAll();
    renderRoute();
  });

  container.appendChild(calcCard);

  // 負債明細
  const debtListCard = createEl("section", { className: "card" });
  debtListCard.appendChild(createEl("h3", {}, "目前負債與分期清單"));
  if (debts.length === 0) {
    debtListCard.appendChild(createEl("p", { className: "hint-text" }, "目前沒有負債紀錄。"));
  } else {
    const wrap = createEl("div", { className: "table-wrap" });
    const table = createEl("table", { className: "data-table" });
    const thead = createEl("thead");
    const hr = createEl("tr");
    ["項目", "本金", "期數", "年利率", "每期應繳", "剩餘應付總額", "操作"].forEach((h) =>
      hr.appendChild(createEl("th", {}, h))
    );
    thead.appendChild(hr);
    const tbody = createEl("tbody");
    debts.forEach((d) => {
      const tr = createEl("tr");
      tr.appendChild(createEl("td", {}, d.title));
      tr.appendChild(createEl("td", {}, fmtTwd(d.principal)));
      tr.appendChild(createEl("td", {}, `${d.months} 期`));
      tr.appendChild(createEl("td", {}, `${d.rate}%`));
      tr.appendChild(createEl("td", {}, fmtTwd(d.monthly)));
      tr.appendChild(createEl("td", {}, fmtTwd(d.remainingBalance)));
      const tdOp = createEl("td");
      const delBtn = createEl("button", { type: "button", className: "btn btn-danger" }, "移除");
      delBtn.addEventListener("click", () => {
        debts = debts.filter((x) => x.id !== d.id);
        saveAll();
        renderRoute();
      });
      tdOp.appendChild(delBtn);
      tr.appendChild(tdOp);
      tbody.appendChild(tr);
    });
    table.appendChild(thead);
    table.appendChild(tbody);
    wrap.appendChild(table);
    debtListCard.appendChild(wrap);
  }
  container.appendChild(debtListCard);
}

function renderSettings(container) {
  const card = makeCard("設定與隱私", null, "可在此切換深淺色主題、管理資料，第 4–5 步將加入 Firebase 登入與 CSV/JSON 匯出。");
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

  transactions.push({ id: `t${Date.now()}`, date, type, category, title, amount });
  saveAll();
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
refreshExchangeRates();