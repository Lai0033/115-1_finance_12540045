// ========================================================
// 個人金融與資產管理系統 - 第 1 步：Hash Router 與介面骨架
// 安全守則：所有動態文字皆以 textContent 建立，避免 XSS
// ========================================================

const ROUTES = {
  "/": { title: "首頁儀表板", render: renderHome },
  "/transactions": { title: "記帳與交易列表", render: renderTransactions },
  "/accounts": { title: "帳戶與資產總覽", render: renderAccounts },
  "/portfolio": { title: "投資與外幣", render: renderPortfolio },
  "/allocation": { title: "資產配置", render: renderAllocation },
  "/settings": { title: "設定與更多", render: renderSettings },
  "/login": { title: "登入與隱私聲明", render: renderLogin }
};

function createEl(tag, attrs = {}, text = "") {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "className") node.className = v;
    else node.setAttribute(k, v);
  });
  if (text !== "") node.textContent = text;
  return node;
}

function makeCard(title, value, hint) {
  const card = createEl("section", { className: "card" });
  card.appendChild(createEl("h3", {}, title));
  if (value !== null) card.appendChild(createEl("div", { className: "metric-value" }, value));
  if (hint) card.appendChild(createEl("p", { className: "hint-text" }, hint));
  return card;
}

function renderHome(container) {
  // 首頁原則：最多 4 張卡片（淨資產、本月收支、資產配置、提醒）
  const grid = createEl("div", { className: "grid-2" });
  grid.appendChild(makeCard("淨資產", "NT$ 0", "總資產 − 總負債（將於第 2–3 步連動）"));
  grid.appendChild(makeCard("本月收支", "NT$ 0", "收入 0 ｜ 支出 0（第 2 步匯入 8 筆測試資料）"));
  grid.appendChild(makeCard("資產配置", "尚未設定", "點擊前往「資產」或「資產配置」設定目標比例"));
  grid.appendChild(makeCard("提醒", "首次使用引導", "1. 建立帳戶 → 2. 記第一筆 → 3. 設定目標配置"));
  container.appendChild(grid);
}

function renderTransactions(container) {
  container.appendChild(
    makeCard("交易列表（第 2 步實作）", null, "這裡將顯示月報表圖表、篩選器，並支援期末報告 8 筆收支測試資料驗收。")
  );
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

function renderAllocation(container) {
  container.appendChild(
    makeCard("資產配置與再平衡", null, "比較實際配置與目標比例，顯示偏離度與再平衡金額。")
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
    const isActive = link.getAttribute("data-route") === routeKey;
    link.classList.toggle("active", isActive);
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

// 快速記帳面板
const modal = document.getElementById("quickModal");
function openModal() {
  modal.classList.remove("hidden");
  document.getElementById("quickAmount").focus();
}
function closeModal() {
  modal.classList.add("hidden");
}

document.getElementById("fabAdd").addEventListener("click", openModal);
document.getElementById("btnCloseModal").addEventListener("click", closeModal);
document.getElementById("btnQuickClose").addEventListener("click", closeModal);
document.getElementById("btnToggleTheme").addEventListener("click", toggleTheme);

window.addEventListener("hashchange", renderRoute);
initTheme();
renderRoute();