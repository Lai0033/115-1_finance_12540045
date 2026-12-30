// ========================================================
// 個人金融與資產管理系統 - 第 4 步完整版 app.js
// 包含：Firebase Google 登入、Firestore 權限控管、記帳、圖表、投資外幣、分期試算
// 安全守則：所有動態文字皆以 textContent 建立，避免 XSS
// ========================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

// ---------- 1. Firebase 專案設定（請填入你自己的設定值） ----------
const firebaseConfig = {
  apiKey: "AIzaSyBngfHJHMOZKRSUK8QqGeWLuDytjEXYcF8",
  authDomain: "my-finance-9058b.firebaseapp.com",
  projectId: "my-finance-9058b",
  storageBucket: "my-finance-9058b.firebasestorage.app",
  messagingSenderId: "534781756644",
  appId: "1:534781756644:web:ac5a54e3c9a0131aa298f1"
};

// 允許「可讀／可寫」的授權信箱清單（務必保留老師測試帳號）
const ALLOWED_WRITERS = [
  "willy117@gmail.com",
  "你的Google信箱@gmail.com"
].map((e) => e.toLowerCase());

const STORAGE_TX_KEY = "finance_mvp_transactions_v1";
const STORAGE_STOCK_KEY = "finance_mvp_stocks_v1";
const STORAGE_FX_KEY = "finance_mvp_fx_v1";
const STORAGE_DEBT_KEY = "finance_mvp_debts_v1";

// ---------- 2. 期末報告預設測試資料 ----------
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

function loadJson(key, fallbackFn) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn("讀取 localStorage 失敗，改用預設資料", err);
  }
  return fallbackFn();
}

let transactions = loadJson(STORAGE_TX_KEY, getDemoTransactions);
let stocks = loadJson(STORAGE_STOCK_KEY, getDemoStocks);
let fxState = loadJson(STORAGE_FX_KEY, getDemoFx);
let debts = loadJson(STORAGE_DEBT_KEY, () => []);

let pieChart = null;
let barChart = null;

// ---------- 3. Firebase 初始化與權限狀態 ----------
const isFirebaseConfigured = Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
let auth = null;
let db = null;
let currentUser = null;
let authErrorMsg = "";
let syncStatusText = isFirebaseConfigured ? "等待登入（唯讀）" : "本機模式（尚未填入 Firebase 設定）";

if (isFirebaseConfigured) {
  try {
    const app = initializeApp(FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (err) {
    authErrorMsg = "Firebase 初始化失敗：" + err.message;
  }
}

function isAuthorizedWriter(user) {
  if (!user || !user.email) return false;
  return ALLOWED_WRITERS.includes(user.email.toLowerCase());
}

function canWrite() {
  if (!isFirebaseConfigured) return true; // 本機模式允許操作
  return Boolean(currentUser && isAuthorizedWriter(currentUser));
}

function updateTopBarAuthUI() {
  const badge = document.querySelector(".status-badge");
  const loginLink = document.querySelector('.top-actions a[href="#/login"]');
  if (badge) {
    badge.classList.remove("ok", "readonly");
    if (!isFirebaseConfigured) {
      badge.textContent = "本機模式（localStorage）";
    } else if (currentUser && canWrite()) {
      badge.textContent = `雲端可寫：${currentUser.email}`;
      badge.classList.add("ok");
    } else if (currentUser) {
      badge.textContent = `雲端唯讀：${currentUser.email}`;
      badge.classList.add("readonly");
    } else {
      badge.textContent = "未登入（唯讀示範）";
      badge.classList.add("readonly");
    }
  }
  if (loginLink) {
    loginLink.textContent = currentUser ? "帳號 / 登出" : "登入";
  }
}

async function loadCloudData() {
  if (!db || !currentUser) return;
  try {
    const ref = doc(db, "finance_data", "shared_portfolio");
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data.transactions)) transactions = data.transactions;
      if (Array.isArray(data.stocks)) stocks = data.stocks;
      if (data.fxState) fxState = data.fxState;
      if (Array.isArray(data.debts)) debts = data.debts;
      saveLocalOnly();
      syncStatusText = "已從 Firestore 同步雲端資料";
    } else if (canWrite()) {
      await saveCloudData();
      syncStatusText = "已建立雲端初始資料";
    }
    renderRoute();
  } catch (err) {
    authErrorMsg = "讀取 Firestore 失敗（請確認安全規則與授權帳號）：" + err.message;
    renderRoute();
  }
}

async function saveCloudData() {
  if (!db || !canWrite()) return;
  try {
    const ref = doc(db, "finance_data", "shared_portfolio");
    await setDoc(ref, {
      transactions,
      stocks,
      fxState,
      debts,
      updatedBy: currentUser.email,
      updatedAt: new Date().toISOString()
    });
    syncStatusText = `已同步至雲端（${new Date().toLocaleTimeString("zh-Hant")}）`;
  } catch (err) {
    authErrorMsg = "寫入 Firestore 失敗：" + err.message;
  }
}

function saveLocalOnly() {
  localStorage.setItem(STORAGE_TX_KEY, JSON.stringify(transactions));
  localStorage.setItem(STORAGE_STOCK_KEY, JSON.stringify(stocks));
  localStorage.setItem(STORAGE_FX_KEY, JSON.stringify(fxState));
  localStorage.setItem(STORAGE_DEBT_KEY, JSON.stringify(debts));
}

function saveAll() {
  saveLocalOnly();
  if (isFirebaseConfigured && canWrite()) {
    saveCloudData();
  }
}

async function handleGoogleLogin() {
  authErrorMsg = "";
  if (!isFirebaseConfigured || !auth) {
    authErrorMsg = "請先在 app.js 頂端的 FIREBASE_CONFIG 填入您的 Firebase 專案設定。";
    renderRoute();
    return;
  }
  if (window.location.protocol === "file:") {
    authErrorMsg = "Firebase Google 登入不支援 file:/// 本機檔案開啟，請改用 VS Code Live Server 或 GitHub Pages 網址測試。";
    renderRoute();
    return;
  }
  try {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  } catch (err) {
    authErrorMsg = "Google 登入失敗：" + err.message;
    renderRoute();
  }
}

async function handleLogout() {
  if (!auth) return;
  await signOut(auth);
  authErrorMsg = "";
  syncStatusText = "已登出（切換為唯讀示範）";
  renderRoute();
}

if (auth) {
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    authErrorMsg = "";
    updateTopBarAuthUI();
    if (user) {
      loadCloudData();
    } else {
      renderRoute();
    }
  });
}

// ---------- 4. 即時匯率 API（失敗自動降級） ----------
async function refreshExchangeRates() {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/TWD");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (data && data.rates && data.rates.USD && data.rates.JPY && data.rates.EUR) {
      fxState.rates = {
        USD: Number((1 / data.rates.USD).toFixed(2)),
        JPY: Number((1 / data.rates.JPY).toFixed(4)),
        EUR: Number((1 / data.rates.EUR).toFixed(2))
      };
      fxState.updatedAt = "API 更新：" + new Date().toLocaleDateString("zh-Hant");
      fxState.isFallback = false;
      saveLocalOnly();
      renderRoute();
    }
  } catch {
    fxState.isFallback = true;
  }
}

// ---------- 5. 格式化與核心計算 ----------
function fmtTwd(n) {
  return "NT$ " + Math.round(n).toLocaleString("zh-Hant");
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
        refPrice: s.refPrice || s.buyPrice
      };
    }
    map[key].shares += s.shares;
    map[key].totalCostOrig += s.shares * s.buyPrice;
    map[key].refPrice = s.refPrice || map[key].refPrice;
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
  const twStockTwd = positions.filter((p) => p.market === "TW").reduce((s, p) => s + p.marketValueTwd, 0);
  const usStockTwd = positions.filter((p) => p.market === "US").reduce((s, p) => s + p.marketValueTwd, 0);
  const fxTwd =
    Math.round(fxState.holdings.USD * fxState.rates.USD) +
    Math.round(fxState.holdings.JPY * fxState.rates.JPY) +
    Math.round(fxState.holdings.EUR * fxState.rates.EUR);
  const totalDebt = debts.reduce((s, d) => s + d.remainingBalance, 0);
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
  const factor = Math.pow(1 + r, months);
  const monthly = Math.round((principal * r * factor) / (factor - 1));
  const totalPaid = monthly * months;
  return { monthly, totalPaid, totalInterest: totalPaid - principal };
}

function createEl(tag, attrs = {}, text = "") {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "className") node.className = v;
    else if (k === "disabled") node.disabled = Boolean(v);
    else node.setAttribute(k, v);
  });
  if (text !== undefined && text !== null && text !== "") node.textContent = String(text);
  return node;
}

function makeCard(title, value, hint, valueClass = "") {
  const card = createEl("section", { className: "card" });
  card.appendChild(createEl("h3", {}, title));
  if (value !== null && value !== undefined) {
    card.appendChild(createEl("div", { className: `metric-value ${valueClass}`.trim() }, value));
  }
  if (hint) card.appendChild(createEl("p", { className: "hint-text" }, hint));
  return card;
}

function guardWriteOrAlert() {
  if (canWrite()) return true;
  alert("目前為唯讀模式，請先前往「登入」分頁使用授權 Google 帳號登入後再修改資料。");
  return false;
}

// ---------- 6. 頁面路由與畫面渲染 ----------
const ROUTES = {
  "/": { title: "首頁儀表板", render: renderHome },
  "/transactions": { title: "記帳與報表圖表", render: renderTransactions },
  "/accounts": { title: "資產總覽與分期試算", render: renderAccounts },
  "/portfolio": { title: "投資與外幣", render: renderPortfolio },
  "/settings": { title: "設定與更多", render: renderSettings },
  "/login": { title: "Google 登入與權限管理", render: renderLogin }
};

function renderHome(container) {
  const p = getPortfolioSummary();
  const grid = createEl("div", { className: "grid-2" });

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

  grid.appendChild(
    makeCard("本月收支", fmtTwd(p.cash.balance), `收入 ${fmtTwd(p.cash.income)} ｜ 支出 ${fmtTwd(p.cash.expense)}`)
  );

  const stockTotal = p.twStockTwd + p.usStockTwd;
  grid.appendChild(
    makeCard(
      "資產配置摘要",
      `${p.positions.length} 檔持股`,
      `股票 ${fmtTwd(stockTotal)} ｜ 外幣 ${fmtTwd(p.fxTwd)} ｜ 現金 ${fmtTwd(p.cash.balance)}`
    )
  );

  grid.appendChild(
    makeCard(
      "同步與匯率狀態",
      canWrite() ? "可讀／可寫" : "唯讀模式",
      `${syncStatusText}｜${fxState.updatedAt}`
    )
  );

  container.appendChild(grid);
}

function renderTransactions(container) {
  const cash = getCashSummary();
  const writable = canWrite();

  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("總收入", fmtTwd(cash.income), "收入合計", "num-pos"));
  strip.appendChild(makeCard("總支出", fmtTwd(cash.expense), "支出合計", "num-neg"));
  strip.appendChild(makeCard("本期現金結餘", fmtTwd(cash.balance), "總收入 − 總支出"));
  container.appendChild(strip);

  const chartGrid = createEl("div", { className: "grid-2 section-gap" });
  const pieCard = createEl("section", { className: "card" });
  pieCard.appendChild(createEl("h3", {}, "支出分類圓餅圖"));
  const pieBox = createEl("div", { className: "chart-box" });
  const pieCanvas = createEl("canvas", { id: "expensePieChart" });
  pieBox.appendChild(pieCanvas);
  pieCard.appendChild(pieBox);

  const barCard = createEl("section", { className: "card" });
  barCard.appendChild(createEl("h3", {}, "收支對比長條圖"));
  const barBox = createEl("div", { className: "chart-box" });
  const barCanvas = createEl("canvas", { id: "incomeExpenseBarChart" });
  barBox.appendChild(barCanvas);
  barCard.appendChild(barBox);

  chartGrid.append(pieCard, barCard);
  container.appendChild(chartGrid);

  const listCard = createEl("section", { className: "card" });
  const header = createEl("div", { className: "card-header-flex" });
  header.appendChild(createEl("h3", { style: "margin:0;" }, "收支明細列表"));

  const btnGroup = createEl("div", { className: "btn-group" });
  const btnLoadDemo = createEl("button", { type: "button", className: "btn btn-outline btn-sm", disabled: !writable }, "重設為 8 筆測試資料");
  btnLoadDemo.addEventListener("click", () => {
    if (!guardWriteOrAlert()) return;
    if (confirm("確定要重設為期末報告的 8 筆收支測試資料嗎？")) {
      transactions = getDemoTransactions();
      saveAll();
      renderRoute();
    }
  });
  const btnClear = createEl("button", { type: "button", className: "btn btn-outline btn-sm", disabled: !writable }, "清空全部");
  btnClear.addEventListener("click", () => {
    if (!guardWriteOrAlert()) return;
    if (confirm("確定要清空所有收支紀錄嗎？")) {
      transactions = [];
      saveAll();
      renderRoute();
    }
  });
  btnGroup.append(btnLoadDemo, btnClear);
  header.appendChild(btnGroup);
  listCard.appendChild(header);

  const filterBar = createEl("div", { className: "filter-bar" });
  const kwInput = createEl("input", { type: "text", placeholder: "搜尋項目關鍵字..." });
  const typeSelect = createEl("select");
  typeSelect.append(
    createEl("option", { value: "" }, "所有類型"),
    createEl("option", { value: "income" }, "僅收入"),
    createEl("option", { value: "expense" }, "僅支出")
  );
  filterBar.append(kwInput, typeSelect);
  listCard.appendChild(filterBar);

  const wrap = createEl("div", { className: "table-wrap" });
  const table = createEl("table", { className: "data-table" });
  const thead = createEl("thead");
  const headRow = createEl("tr");
  ["日期", "類型", "分類", "項目", "金額", "操作"].forEach((h) => headRow.appendChild(createEl("th", {}, h)));
  thead.appendChild(headRow);
  const tbody = createEl("tbody");
  table.append(thead, tbody);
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
      const delBtn = createEl("button", { type: "button", className: "btn btn-danger", disabled: !writable }, "刪除");
      delBtn.addEventListener("click", () => {
        if (!guardWriteOrAlert()) return;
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
    pieChart = new Chart(pieCanvas, {
      type: "pie",
      data: { labels: Object.keys(cash.catExpense), datasets: [{ data: Object.values(cash.catExpense) }] },
      options: { responsive: true, maintainAspectRatio: false }
    });

    if (barChart) barChart.destroy();
    barChart = new Chart(barCanvas, {
      type: "bar",
      data: {
        labels: ["總收入", "總支出", "結餘"],
        datasets: [{ label: "金額 (TWD)", data: [cash.income, cash.expense, cash.balance], backgroundColor: ["#dc2626", "#16a34a", "#2563eb"] }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
}

function renderPortfolio(container) {
  const p = getPortfolioSummary();
  const writable = canWrite();

  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("台股市值", fmtTwd(p.twStockTwd), "2330、0050 等台股合計"));
  strip.appendChild(makeCard("美股市值 (折合 TWD)", fmtTwd(p.usStockTwd), `匯率 1 USD = ${fxState.rates.USD} TWD`));
  strip.appendChild(makeCard("外幣總市值 (折合 TWD)", fmtTwd(p.fxTwd), "USD / JPY / EUR 合計"));
  container.appendChild(strip);

  const stockCard = createEl("section", { className: "card section-gap" });
  const header = createEl("div", { className: "card-header-flex" });
  header.appendChild(createEl("h3", { style: "margin:0;" }, "股票持股彙總（加權平均法）"));
  const btnResetStock = createEl("button", { type: "button", className: "btn btn-outline btn-sm", disabled: !writable }, "重設為測試持股");
  btnResetStock.addEventListener("click", () => {
    if (!guardWriteOrAlert()) return;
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

  p.positions.forEach((pos) => {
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

  table.append(thead, tbody);
  wrap.appendChild(table);
  stockCard.appendChild(wrap);
  stockCard.appendChild(
    createEl("p", { className: "hint-text", style: "margin-top:8px;" }, "※ 績效僅由交易紀錄計算且不可手改；不構成任何個股買賣建議。")
  );
  container.appendChild(stockCard);

  const addStockCard = createEl("section", { className: "card section-gap" });
  addStockCard.appendChild(createEl("h3", {}, "新增分批買入紀錄"));
  const form = createEl("form", { className: "inline-form-grid" });

  const marketSel = createEl("select");
  marketSel.append(createEl("option", { value: "TW" }, "台股 (TWD)"), createEl("option", { value: "US" }, "美股 (USD)"));
  const inputSym = createEl("input", { type: "text", placeholder: "如 2330", required: "required" });
  const inputName = createEl("input", { type: "text", placeholder: "如 台積電", required: "required" });
  const inputDate = createEl("input", { type: "date", value: "2026-12-30", required: "required" });
  const inputShares = createEl("input", { type: "number", min: "1", step: "1", placeholder: "10", required: "required" });
  const inputPrice = createEl("input", { type: "number", min: "0.01", step: "0.01", placeholder: "2150", required: "required" });
  const inputRef = createEl("input", { type: "number", min: "0.01", step: "0.01", placeholder: "選填" });
  const submitBtn = createEl("button", { type: "submit", className: "btn btn-primary", disabled: !writable }, "加入持股");

  const wrapField = (labelText, el) => {
    const l = createEl("label", {}, labelText);
    l.appendChild(el);
    return l;
  };

  form.append(
    wrapField("市場", marketSel),
    wrapField("代號", inputSym),
    wrapField("名稱", inputName),
    wrapField("買入日期", inputDate),
    wrapField("股數", inputShares),
    wrapField("買入價(原幣)", inputPrice),
    wrapField("目前參考價", inputRef),
    submitBtn
  );

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!guardWriteOrAlert()) return;
    const buyPrice = parseFloat(inputPrice.value);
    const refVal = parseFloat(inputRef.value);
    stocks.push({
      id: `s${Date.now()}`,
      market: marketSel.value,
      symbol: inputSym.value.trim().toUpperCase(),
      name: inputName.value.trim(),
      buyDate: inputDate.value,
      shares: parseInt(inputShares.value, 10),
      buyPrice,
      refPrice: isNaN(refVal) ? buyPrice : refVal
    });
    saveAll();
    renderRoute();
  });
  addStockCard.appendChild(form);
  container.appendChild(addStockCard);

  const fxCard = createEl("section", { className: "card" });
  const fxHead = createEl("div", { className: "card-header-flex" });
  fxHead.appendChild(createEl("h3", { style: "margin:0;" }, "外幣持有資產與匯率換算"));
  fxHead.appendChild(createEl("span", { className: fxState.isFallback ? "warn-pill" : "rate-pill" }, fxState.updatedAt));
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
    box.appendChild(createEl("div", { className: "metric-value" }, fmtNum(amt)));
    box.appendChild(createEl("p", { className: "hint-text" }, `匯率：${c.rate}｜折合 ${fmtTwd(twd)}`));
    fxGrid.appendChild(box);
  });
  fxCard.appendChild(fxGrid);
  container.appendChild(fxCard);
}

function renderAccounts(container) {
  const p = getPortfolioSummary();
  const writable = canWrite();

  const strip = createEl("div", { className: "summary-strip" });
  strip.appendChild(makeCard("總資產", fmtTwd(p.totalAssets), "現金結餘 + 台股 + 美股 + 外幣"));
  strip.appendChild(makeCard("總負債", fmtTwd(p.totalDebt), `共 ${debts.length} 筆分期／負債`));
  strip.appendChild(makeCard("淨資產", fmtTwd(p.netWorth), "總資產 − 總負債", p.netWorth >= 0 ? "num-pos" : "num-neg"));
  container.appendChild(strip);

  const calcCard = createEl("section", { className: "card section-gap" });
  calcCard.appendChild(createEl("h3", {}, "分期付款試算工具（本息平均攤還）"));
  const form = createEl("form", { className: "inline-form-grid" });

  const inputTitle = createEl("input", { type: "text", placeholder: "如 筆電分期", required: "required" });
  const inputPrincipal = createEl("input", { type: "number", min: "1", step: "1", value: "36000", required: "required" });
  const inputMonths = createEl("input", { type: "number", min: "1", step: "1", value: "12", required: "required" });
  const inputRate = createEl("input", { type: "number", min: "0", step: "0.1", value: "0", required: "required" });

  const wrapField = (labelText, el) => {
    const l = createEl("label", {}, labelText);
    l.appendChild(el);
    return l;
  };

  form.append(
    wrapField("項目名稱", inputTitle),
    wrapField("總金額 (TWD)", inputPrincipal),
    wrapField("期數 (月)", inputMonths),
    wrapField("年利率 (%)", inputRate)
  );
  calcCard.appendChild(form);

  const resultText = createEl("p", { className: "hint-text", style: "margin: 12px 0; font-weight: 600;" }, "");
  const btnAddDebt = createEl("button", { type: "button", className: "btn btn-primary btn-sm", disabled: !writable }, "將此筆加入總負債");
  calcCard.append(resultText, btnAddDebt);

  function updateCalc() {
    const principal = parseInt(inputPrincipal.value, 10) || 0;
    const months = parseInt(inputMonths.value, 10) || 1;
    const rate = parseFloat(inputRate.value) || 0;
    const res = calcInstallment(principal, months, rate);
    resultText.textContent = `試算結果：每期應繳 ${fmtTwd(res.monthly)}｜總利息 ${fmtTwd(res.totalInterest)}｜總還款 ${fmtTwd(res.totalPaid)}`;
    return { principal, months, rate, ...res };
  }

  [inputPrincipal, inputMonths, inputRate].forEach((el) => el.addEventListener("input", updateCalc));
  updateCalc();

  btnAddDebt.addEventListener("click", () => {
    if (!guardWriteOrAlert()) return;
    const title = inputTitle.value.trim() || "分期負債";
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

  const debtListCard = createEl("section", { className: "card" });
  debtListCard.appendChild(createEl("h3", {}, "目前負債與分期清單"));
  if (debts.length === 0) {
    debtListCard.appendChild(createEl("p", { className: "hint-text" }, "目前沒有負債紀錄。"));
  } else {
    const wrap = createEl("div", { className: "table-wrap" });
    const table = createEl("table", { className: "data-table" });
    const thead = createEl("thead");
    const hr = createEl("tr");
    ["項目", "本金", "期數", "年利率", "每期應繳", "剩餘應付總額", "操作"].forEach((h) => hr.appendChild(createEl("th", {}, h)));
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
      const delBtn = createEl("button", { type: "button", className: "btn btn-danger", disabled: !writable }, "移除");
      delBtn.addEventListener("click", () => {
        if (!guardWriteOrAlert()) return;
        debts = debts.filter((x) => x.id !== d.id);
        saveAll();
        renderRoute();
      });
      tdOp.appendChild(delBtn);
      tr.appendChild(tdOp);
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
    debtListCard.appendChild(wrap);
  }
  container.appendChild(debtListCard);
}

function exportCsv() {
  const rows = [["日期", "類型", "分類", "項目", "金額(TWD)"]];
  transactions.forEach((t) => {
    rows.push([t.date, t.type === "income" ? "收入" : "支出", t.category, t.title, t.amount]);
  });
  const csv = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "personal_finance_transactions.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function renderSettings(container) {
  const card = makeCard("設定、匯出與隱私", null, "所有資料預設僅供個人檢視與管理，無廣告、無第三方追蹤。");
  const btnGroup = createEl("div", { className: "btn-group", style: "margin-top: 12px;" });

  const btnTheme = createEl("button", { type: "button", className: "btn btn-outline" }, "切換深淺色主題");
  btnTheme.addEventListener("click", toggleTheme);

  const btnCsv = createEl("button", { type: "button", className: "btn btn-primary" }, "匯出收支 CSV");
  btnCsv.addEventListener("click", exportCsv);

  btnGroup.append(btnTheme, btnCsv);
  card.appendChild(btnGroup);
  container.appendChild(card);
}

function renderLogin(container) {
  const card = createEl("section", { className: "card" });
  card.appendChild(createEl("h3", {}, "Google 帳號登入與權限控制"));

  if (authErrorMsg) {
    card.appendChild(createEl("div", { className: "auth-banner error" }, authErrorMsg));
  }

  const infoText = !isFirebaseConfigured
    ? "目前為本機模式（尚未於 app.js 填入 FIREBASE_CONFIG）。填入後即可啟用 Google 登入與 Cloud Firestore 同步。"
    : currentUser
      ? `目前已登入：${currentUser.email}（權限：${canWrite() ? "可讀／可寫" : "唯讀"}）｜${syncStatusText}`
      : "目前為未登入狀態（唯讀示範）。請使用擁有者或授權測試帳號（willy117@gmail.com）登入以啟用雲端讀寫。";

  card.appendChild(createEl("div", { className: "auth-banner" }, infoText));

  const btnGroup = createEl("div", { className: "btn-group" });
  if (!currentUser) {
    const btnLogin = createEl("button", { type: "button", className: "btn btn-primary" }, "使用 Google 帳號登入");
    btnLogin.addEventListener("click", handleGoogleLogin);
    btnGroup.appendChild(btnLogin);
  } else {
    const btnSync = createEl("button", { type: "button", className: "btn btn-outline" }, "立即從雲端重新載入");
    btnSync.addEventListener("click", loadCloudData);
    const btnOut = createEl("button", { type: "button", className: "btn btn-danger" }, "登出");
    btnOut.addEventListener("click", handleLogout);
    btnGroup.append(btnSync, btnOut);
  }
  card.appendChild(btnGroup);

  card.appendChild(
    createEl(
      "p",
      { className: "hint-text", style: "margin-top: 14px;" },
      "個資與安全聲明：本系統僅透過 Google 帳號進行身分驗證，不索取網銀或券商密碼，不提供入金與下單功能，亦不提供任何個股買賣建議。"
    )
  );
  container.appendChild(card);
}

// ---------- 7. 路由、主題與快速記帳面板 ----------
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
  updateTopBarAuthUI();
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
  if (!guardWriteOrAlert()) return;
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
  if (!guardWriteOrAlert()) return;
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