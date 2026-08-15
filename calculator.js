function getNumericValue(input) {
  return parseFloat(String(input.value).replace(/,/g, "")) || 0;
}

function formatNumberInput(input) {
  const digitsOnly = String(input.value).replace(/[^\d]/g, "");
  input.value = digitsOnly === "" ? "" : Number(digitsOnly).toLocaleString("ko-KR");
}

function setupThousandsFormatting(id) {
  const input = document.getElementById(id);
  input.addEventListener("input", () => formatNumberInput(input));
  formatNumberInput(input);
}

function renderEtfSelector() {
  const wrap = document.getElementById("etf-selector");
  wrap.innerHTML = ETF_DATA.map(
    (etf) => `
    <div class="etf-tile" data-ticker="${etf.ticker}">
      <label class="etf-tile-head">
        <input type="checkbox" class="etf-check" data-ticker="${etf.ticker}">
        <span class="etf-row-ticker">${etf.ticker}</span>
        <span class="etf-row-dividend-badge" title="예상 배당수익률">배당 ${(etf.dividendYield * 100).toFixed(1)}%</span>
      </label>
      <div class="etf-tile-sub">${etf.name} · ${etf.category}</div>
      <div class="etf-tile-controls">
        <div class="etf-row-cagr">
          <span>연수익률</span>
          <input type="number" class="etf-cagr" data-ticker="${etf.ticker}" min="-20" max="50" step="0.1" value="${(etf.cagr * 100).toFixed(1)}" disabled>
          <span>%</span>
        </div>
        <div class="etf-row-weight">
          <span>비중</span>
          <input type="number" class="etf-weight" data-ticker="${etf.ticker}" min="0" max="100" step="1" value="0" disabled>
          <span>%</span>
        </div>
      </div>
    </div>
  `
  ).join("");

  wrap.querySelectorAll(".etf-check").forEach((cb) => {
    cb.addEventListener("change", (e) => {
      const ticker = e.target.dataset.ticker;
      const tile = wrap.querySelector(`.etf-tile[data-ticker="${ticker}"]`);
      const weightInput = wrap.querySelector(`.etf-weight[data-ticker="${ticker}"]`);
      const cagrInput = wrap.querySelector(`.etf-cagr[data-ticker="${ticker}"]`);
      weightInput.disabled = !e.target.checked;
      cagrInput.disabled = !e.target.checked;
      tile.classList.toggle("checked", e.target.checked);
      if (!e.target.checked) weightInput.value = 0;
      updateWeightSum();
    });
  });

  wrap.querySelectorAll(".etf-weight").forEach((input) => {
    input.addEventListener("input", updateWeightSum);
  });
}

function getSelectedEtfs() {
  const wrap = document.getElementById("etf-selector");
  const selected = [];
  wrap.querySelectorAll(".etf-check:checked").forEach((cb) => {
    const ticker = cb.dataset.ticker;
    const weightInput = wrap.querySelector(`.etf-weight[data-ticker="${ticker}"]`);
    const cagrInput = wrap.querySelector(`.etf-cagr[data-ticker="${ticker}"]`);
    const weight = parseFloat(weightInput.value) || 0;
    const etf = ETF_DATA.find((e) => e.ticker === ticker);
    if (!etf || weight <= 0) return;
    const customCagr = parseFloat(cagrInput.value);
    const cagr = isNaN(customCagr) ? etf.cagr : customCagr / 100;
    selected.push({ ...etf, weight: weight / 100, cagr });
  });
  return selected;
}

function updateWeightSum() {
  const selected = getSelectedEtfs();
  const sum = selected.reduce((acc, e) => acc + e.weight * 100, 0);
  const sumEl = document.getElementById("weight-sum");
  sumEl.textContent = `선택한 비중 합계: ${sum.toFixed(0)}%`;
  sumEl.className = Math.round(sum) === 100 ? "weight-sum ok" : "weight-sum warn";
}

function formatWon(num) {
  return Math.round(num).toLocaleString("ko-KR") + "원";
}

let taxMode = "pretax"; // "pretax" | "posttax"
let accountType = "direct"; // "direct" | "isa"
let selectedAmountMultiplier = 1;
let tableBaseMonthly = 0;
let lastCalc = null;

function setupToggle(groupId, onChange) {
  const group = document.getElementById(groupId);
  group.querySelectorAll(".toggle-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      group.querySelectorAll(".toggle-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      onChange(btn.dataset.value);
    });
  });
}

// 세금 적용 (근사치)
// 직투: 시세차익 22% 양도소득세(연 250만원 공제) + 배당 15.4% 배당소득세
// ISA: 전체 순이익(시세차익+배당) 200만원 비과세, 초과분 9.9% 분리과세
function applyTaxFor(mode, account, totalFV, totalPrincipal, capitalGainCash, dividendCash) {
  if (mode === "pretax") {
    return { afterTax: totalFV, taxPaid: 0 };
  }

  if (account === "direct") {
    const taxableCapitalGain = Math.max(capitalGainCash - 2500000, 0);
    const capitalGainsTax = taxableCapitalGain * 0.22;
    const dividendTax = Math.max(dividendCash, 0) * 0.154;
    const taxPaid = capitalGainsTax + dividendTax;
    return { afterTax: totalFV - taxPaid, taxPaid };
  }

  // ISA
  const totalProfit = totalFV - totalPrincipal;
  const taxableProfit = Math.max(totalProfit - 2000000, 0);
  const taxPaid = taxableProfit * 0.099;
  return { afterTax: totalFV - taxPaid, taxPaid };
}

function afterTaxDividendFor(mode, account, totalDividend) {
  if (mode === "pretax") return totalDividend;
  if (account === "direct") return totalDividend * (1 - 0.154);
  return totalDividend; // ISA는 인출 전까지 비과세 재투자, 연간 배당 시점엔 세금 없음
}

// 배당 재투자 없이 현금으로만 받는 경우: 원금은 가격상승분(총수익률-배당수익률)만큼만 복리로 불어나고,
// 배당금은 매달 잔고에 배당수익률을 적용해 현금으로 쌓기만 함 (재투자 X, 단순 합산)
function simulateCashDividend(contribution, initial, priceCagr, dividendYield, n) {
  const monthlyPriceRate = Math.pow(1 + priceCagr, 1 / 12) - 1;
  const monthlyDivRate = dividendYield / 12;
  let balance = initial;
  let cashDividends = 0;

  for (let m = 0; m < n; m++) {
    balance += contribution;
    cashDividends += balance * monthlyDivRate;
    balance *= 1 + monthlyPriceRate;
  }

  return { endingBalance: balance, cashDividends };
}

// 환율 변동을 총수익률에 곱복리로 반영 (원화 기준 실질 수익률)
function applyFxRate(cagr, fxRate) {
  return (1 + cagr) * (1 + fxRate / 100) - 1;
}

function calculate() {
  const initialAmount = getNumericValue(document.getElementById("initial-amount"));
  const monthly = getNumericValue(document.getElementById("monthly-amount"));
  const years = parseInt(document.getElementById("target-years").value) || 0;
  const inflationRate = parseFloat(document.getElementById("inflation-rate").value) || 0;
  const fxRate = parseFloat(document.getElementById("fx-rate").value) || 0;
  const rawSelected = getSelectedEtfs();
  const selected = rawSelected.map((etf) => ({
    ...etf,
    baseCagr: etf.cagr,
    cagr: applyFxRate(etf.cagr, fxRate),
  }));
  const weightSum = selected.reduce((acc, e) => acc + e.weight * 100, 0);

  const errorEl = document.getElementById("calc-error");

  if (monthly <= 0 && initialAmount <= 0) {
    errorEl.textContent = "월 적립금액 또는 초기 투자금액 중 하나는 입력해주세요.";
    return;
  }
  if (years <= 0) {
    errorEl.textContent = "목표 기간(년)을 입력해주세요.";
    return;
  }
  if (selected.length === 0) {
    errorEl.textContent = "ETF를 1개 이상 선택해주세요.";
    return;
  }
  if (Math.round(weightSum) !== 100) {
    errorEl.textContent = `선택한 ETF 비중 합계가 100%가 되어야 합니다. (현재 ${weightSum.toFixed(0)}%)`;
    return;
  }

  errorEl.textContent = "";

  const n = years * 12;
  let totalFV = 0;
  let totalPrincipal = 0;
  let totalDividend = 0;
  let totalCashModeValue = 0;
  let totalCapitalGainCash = 0;
  let totalDividendCash = 0;
  // 목돈(거치) 부분만 별도로 누적 — 목돈은 고정, 월 적립액만 표에서 실시간으로 조정할 수 있게 하기 위함
  let totalFVLump = 0;
  let totalCapitalGainCashLump = 0;
  let totalDividendCashLump = 0;
  let totalDividendLump = 0;
  const breakdown = [];

  selected.forEach((etf) => {
    const contribution = monthly * etf.weight;
    const initialForEtf = initialAmount * etf.weight;
    const monthlyRate = Math.pow(1 + etf.cagr, 1 / 12) - 1;
    const fvDca = contribution * ((Math.pow(1 + monthlyRate, n) - 1) / monthlyRate);
    const fvLump = initialForEtf * Math.pow(1 + monthlyRate, n);
    const fv = fvDca + fvLump;
    const principal = contribution * n + initialForEtf;
    const dividend = fv * etf.dividendYield;

    totalFV += fv;
    totalPrincipal += principal;
    totalDividend += dividend;
    totalFVLump += fvLump;
    totalDividendLump += fvLump * etf.dividendYield;

    const priceCagr = Math.max(etf.cagr - etf.dividendYield, -0.99);
    const cashSimLump = simulateCashDividend(0, initialForEtf, priceCagr, etf.dividendYield, n);
    const cashSimDca = simulateCashDividend(contribution, 0, priceCagr, etf.dividendYield, n);
    totalCashModeValue += cashSimLump.endingBalance + cashSimLump.cashDividends + cashSimDca.endingBalance + cashSimDca.cashDividends;
    totalCapitalGainCash += cashSimLump.endingBalance - initialForEtf + (cashSimDca.endingBalance - contribution * n);
    totalDividendCash += cashSimLump.cashDividends + cashSimDca.cashDividends;
    totalCapitalGainCashLump += cashSimLump.endingBalance - initialForEtf;
    totalDividendCashLump += cashSimLump.cashDividends;

    breakdown.push({ ...etf, fv, principal });
  });

  const profit = totalFV - totalPrincipal;
  const profitRate = (profit / totalPrincipal) * 100;

  const { afterTax: afterTaxTotal, taxPaid } = applyTaxFor(
    taxMode,
    accountType,
    totalFV,
    totalPrincipal,
    totalCapitalGainCash,
    totalDividendCash
  );
  const afterTaxProfit = afterTaxTotal - totalPrincipal;
  const afterTaxProfitRate = (afterTaxProfit / totalPrincipal) * 100;
  const afterTaxDividend = afterTaxDividendFor(taxMode, accountType, totalDividend);

  document.getElementById("result-total").textContent = formatWon(afterTaxTotal);
  document.getElementById("result-principal").textContent = formatWon(totalPrincipal);
  document.getElementById("result-profit").textContent =
    `${formatWon(afterTaxProfit)} (+${afterTaxProfitRate.toFixed(1)}%)`;
  document.getElementById("result-dividend").textContent = formatWon(afterTaxDividend) + " / 년";

  const resultSubEl = document.getElementById("result-sub");
  const taxNoteEl = document.getElementById("tax-note");
  if (taxMode === "pretax") {
    resultSubEl.textContent = "과거 평균 수익률 기준 추정치 · 세전";
    taxNoteEl.classList.add("hidden");
  } else {
    const accountLabel = accountType === "direct" ? "해외주식 직접투자" : "ISA 계좌";
    resultSubEl.textContent = `과거 평균 수익률 기준 추정치 · 세후 (${accountLabel})`;
    taxNoteEl.classList.remove("hidden");
    if (accountType === "direct") {
      taxNoteEl.textContent = `예상 세금 약 ${formatWon(taxPaid)} (양도소득세 22%, 연 250만원 공제 · 배당소득세 15.4% 근사 적용). 실제 세금은 매매 시점과 보유 기간에 따라 달라집니다.`;
    } else {
      taxNoteEl.textContent = `예상 세금 약 ${formatWon(taxPaid)} (ISA 계좌 만기 인출 기준, 순이익 200만원 비과세 후 9.9% 분리과세 근사 적용).`;
    }
  }

  const inflationDiscount = Math.pow(1 + inflationRate / 100, years);
  const realTotal = afterTaxTotal / inflationDiscount;
  const realDividend = afterTaxDividend / inflationDiscount;

  document.getElementById("inflation-sub").textContent = `물가상승률 ${inflationRate}% 반영`;
  document.getElementById("result-real-total").textContent = formatWon(realTotal);
  document.getElementById("result-real-dividend").textContent = formatWon(realDividend) + " / 년";

  const compoundGain = totalFV - totalCashModeValue;
  document.getElementById("result-reinvest").textContent = formatWon(totalFV);
  document.getElementById("result-cash").textContent = formatWon(totalCashModeValue);
  document.getElementById("result-compound-gain").textContent =
    (compoundGain >= 0 ? "+" : "") + formatWon(compoundGain);

  const scenarios = [
    { label: "세전", mode: "pretax", account: "direct" },
    { label: "세후 · 해외주식 직접투자", mode: "posttax", account: "direct" },
    { label: "세후 · ISA 계좌", mode: "posttax", account: "isa" },
  ];
  const compareEl = document.getElementById("tax-compare-table");
  compareEl.innerHTML = scenarios
    .map((s) => {
      const r = applyTaxFor(s.mode, s.account, totalFV, totalPrincipal, totalCapitalGainCash, totalDividendCash);
      const div = afterTaxDividendFor(s.mode, s.account, totalDividend);
      const isCurrent = s.mode === taxMode && (s.mode === "pretax" || s.account === accountType);
      return `
    <tr class="${isCurrent ? "current-scenario" : ""}">
      <td>${s.label}${isCurrent ? " <span class=\"dim\">(선택됨)</span>" : ""}</td>
      <td>${formatWon(r.afterTax)}</td>
      <td>${formatWon(r.afterTax - totalPrincipal)}</td>
      <td>${formatWon(div)} / 년</td>
    </tr>
  `;
    })
    .join("");

  lastCalc = {
    monthly,
    initialAmount,
    years,
    selected,
    totalFV,
    totalPrincipal,
    totalCapitalGainCash,
    totalDividendCash,
    totalDividend,
    totalFVLump,
    totalCapitalGainCashLump,
    totalDividendCashLump,
    totalDividendLump,
  };

  tableBaseMonthly = monthly;
  renderAmountTable();
  renderForMultiplier(1);

  const breakdownEl = document.getElementById("result-breakdown");
  breakdownEl.innerHTML = breakdown
    .map(
      (b) => `
    <tr>
      <td>${b.ticker} <span class="dim">(${b.name})</span></td>
      <td>${(b.weight * 100).toFixed(0)}%</td>
      <td>${formatWon(b.fv)}</td>
      <td>연 ${(b.cagr * 100).toFixed(1)}% 가정${fxRate !== 0 ? ` <span class="dim">(ETF ${(b.baseCagr * 100).toFixed(1)}% + 환율 ${fxRate > 0 ? "+" : ""}${fxRate}%)</span>` : ""}</td>
    </tr>
  `
    )
    .join("");

  document.getElementById("results").classList.remove("hidden");
  document.getElementById("results").scrollIntoView({ behavior: "smooth", block: "start" });

  updateUrlState(monthly, initialAmount, years, inflationRate, fxRate, selected);
}

function updateUrlState(monthly, initialAmount, years, inflationRate, fxRate, selected) {
  const params = new URLSearchParams();
  params.set("m", monthly);
  params.set("ia", initialAmount);
  params.set("y", years);
  params.set("i", inflationRate);
  params.set("fx", fxRate);
  params.set("tm", taxMode);
  params.set("at", accountType);
  params.set("e", selected.map((etf) => `${etf.ticker}:${(etf.weight * 100).toFixed(0)}:${(etf.baseCagr * 100).toFixed(1)}`).join("|"));
  history.replaceState(null, "", "?" + params.toString());
}

function applyStateFromParams(params) {
  const monthly = params.get("m");
  const initialAmount = params.get("ia");
  const years = params.get("y");
  const inflationRate = params.get("i");
  const fxRate = params.get("fx");
  const tm = params.get("tm");
  const at = params.get("at");
  const e = params.get("e");
  if (!years || !e) return false;

  const monthlyInput = document.getElementById("monthly-amount");
  monthlyInput.value = monthly || 0;
  formatNumberInput(monthlyInput);

  const initialInput = document.getElementById("initial-amount");
  initialInput.value = initialAmount || 0;
  formatNumberInput(initialInput);
  document.getElementById("target-years").value = years;
  document.getElementById("inflation-rate").value = inflationRate || 3;
  document.getElementById("fx-rate").value = fxRate || 0;

  if (tm === "posttax" || tm === "pretax") {
    document.querySelector(`#tax-mode-toggle .toggle-btn[data-value="${tm}"]`)?.click();
  }
  if (at === "direct" || at === "isa") {
    document.querySelector(`#account-type-toggle .toggle-btn[data-value="${at}"]`)?.click();
  }

  const wrap = document.getElementById("etf-selector");
  e.split("|").forEach((entry) => {
    const [ticker, weight, cagr] = entry.split(":");
    const check = wrap.querySelector(`.etf-check[data-ticker="${ticker}"]`);
    if (!check) return;
    check.checked = true;
    check.dispatchEvent(new Event("change"));
    const weightInput = wrap.querySelector(`.etf-weight[data-ticker="${ticker}"]`);
    weightInput.value = weight;
    const cagrInput = wrap.querySelector(`.etf-cagr[data-ticker="${ticker}"]`);
    if (cagr) cagrInput.value = cagr;
  });
  updateWeightSum();
  return true;
}

// 월 적립액만 임의 금액으로 계산 (목돈은 포함하지 않음) — 금액별 비교 표에서 재사용
function computeDcaComponents(selected, monthlyAmt, years) {
  const n = years * 12;
  let totalFVDca = 0;
  let totalCapitalGainCashDca = 0;
  let totalDividendCashDca = 0;
  let totalDividendDca = 0;
  selected.forEach((etf) => {
    const contribution = monthlyAmt * etf.weight;
    const monthlyRate = Math.pow(1 + etf.cagr, 1 / 12) - 1;
    const fvDca = contribution * ((Math.pow(1 + monthlyRate, n) - 1) / monthlyRate);
    totalFVDca += fvDca;
    totalDividendDca += fvDca * etf.dividendYield;
    const priceCagr = Math.max(etf.cagr - etf.dividendYield, -0.99);
    const cashSimDca = simulateCashDividend(contribution, 0, priceCagr, etf.dividendYield, n);
    totalCapitalGainCashDca += cashSimDca.endingBalance - contribution * n;
    totalDividendCashDca += cashSimDca.cashDividends;
  });
  return { totalFVDca, totalCapitalGainCashDca, totalDividendCashDca, totalDividendDca };
}

function renderForMultiplier(k) {
  if (!lastCalc) return;
  selectedAmountMultiplier = k;
  const { initialAmount, years, selected, totalFVLump, totalCapitalGainCashLump, totalDividendCashLump, totalDividendLump } = lastCalc;
  const displayedMonthly = tableBaseMonthly * k;
  const dca = computeDcaComponents(selected, displayedMonthly, years);
  const scaledFV = totalFVLump + dca.totalFVDca;
  const scaledPrincipal = initialAmount + displayedMonthly * years * 12;
  const scaledCapGain = totalCapitalGainCashLump + dca.totalCapitalGainCashDca;
  const scaledDivCash = totalDividendCashLump + dca.totalDividendCashDca;
  const scaledDividend = totalDividendLump + dca.totalDividendDca;

  const amountLabel = initialAmount > 0 ? `월 ${formatWon(displayedMonthly)} + 목돈 ${formatWon(initialAmount)}` : `월 ${formatWon(displayedMonthly)}`;
  document.getElementById("chart-sub").textContent = `연도별 원금 대비 평가금액 · ${amountLabel} 기준 · 세전`;
  const growthSeries = computeGrowthSeries(selected, displayedMonthly, initialAmount, years);
  renderGrowthChart(document.getElementById("growth-chart"), growthSeries);

  document.getElementById("tax-compare-sub").textContent = `${amountLabel} 기준`;
  const scenarios = [
    { label: "세전", mode: "pretax", account: "direct" },
    { label: "세후 · 해외주식 직접투자", mode: "posttax", account: "direct" },
    { label: "세후 · ISA 계좌", mode: "posttax", account: "isa" },
  ];
  const compareEl = document.getElementById("tax-compare-table");
  compareEl.innerHTML = scenarios
    .map((s) => {
      const r = applyTaxFor(s.mode, s.account, scaledFV, scaledPrincipal, scaledCapGain, scaledDivCash);
      const div = afterTaxDividendFor(s.mode, s.account, scaledDividend);
      const isCurrent = s.mode === taxMode && (s.mode === "pretax" || s.account === accountType);
      return `
    <tr class="${isCurrent ? "current-scenario" : ""}">
      <td>${s.label}${isCurrent ? " <span class=\"dim\">(선택됨)</span>" : ""}</td>
      <td>${formatWon(r.afterTax)}</td>
      <td>${formatWon(r.afterTax - scaledPrincipal)}</td>
      <td>${formatWon(div)} / 년</td>
    </tr>
  `;
    })
    .join("");

  updateAmountTableCells();
}

// 금액별 비교 표의 "입력값" 행을 실시간 입력 가능한 필드로 렌더링 (전체 재생성은 계산 시에만)
function renderAmountTable() {
  const amountEl = document.getElementById("amount-compare-table");
  const multipliers = [0.5, 1, 1.5, 2];
  amountEl.innerHTML = multipliers
    .map((k) => {
      const idSafe = String(k).replace(".", "");
      const isBase = k === 1;
      const labelCell = isBase
        ? `월 <input type="text" inputmode="numeric" id="amount-base-input" class="amount-inline-input" value="${tableBaseMonthly.toLocaleString("ko-KR")}">원${lastCalc.initialAmount > 0 ? ` + 목돈 ${formatWon(lastCalc.initialAmount)}` : ""} <span class="dim">(입력값, 직접 수정 가능)</span>`
        : `<span id="amount-row-${idSafe}-label"></span>`;
      return `
    <tr data-multiplier="${k}">
      <td>${labelCell}</td>
      <td id="amount-row-${idSafe}-total">-</td>
      <td id="amount-row-${idSafe}-profit">-</td>
      <td id="amount-row-${idSafe}-dividend">-</td>
    </tr>
  `;
    })
    .join("");

  const baseInput = document.getElementById("amount-base-input");
  baseInput.addEventListener("input", () => {
    formatNumberInput(baseInput);
    tableBaseMonthly = getNumericValue(baseInput);
    const monthlyInput = document.getElementById("monthly-amount");
    monthlyInput.value = baseInput.value;
    renderForMultiplier(1);
  });
  baseInput.addEventListener("click", (e) => e.stopPropagation());
}

// tableBaseMonthly·selectedAmountMultiplier 기준으로 표의 숫자 셀만 갱신 (입력 필드는 건드리지 않아 포커스 유지)
function updateAmountTableCells() {
  if (!lastCalc) return;
  const { initialAmount, years, selected, totalFVLump, totalCapitalGainCashLump, totalDividendCashLump, totalDividendLump } = lastCalc;
  const multipliers = [0.5, 1, 1.5, 2];
  multipliers.forEach((k) => {
    const displayedMonthly = tableBaseMonthly * k;
    const dca = computeDcaComponents(selected, displayedMonthly, years);
    const scaledFV = totalFVLump + dca.totalFVDca;
    const scaledPrincipal = initialAmount + displayedMonthly * years * 12;
    const scaledCapGain = totalCapitalGainCashLump + dca.totalCapitalGainCashDca;
    const scaledDivCash = totalDividendCashLump + dca.totalDividendCashDca;
    const scaledDividend = totalDividendLump + dca.totalDividendDca;
    const r = applyTaxFor(taxMode, accountType, scaledFV, scaledPrincipal, scaledCapGain, scaledDivCash);
    const div = afterTaxDividendFor(taxMode, accountType, scaledDividend);

    const idSafe = String(k).replace(".", "");
    if (k !== 1) {
      const label = initialAmount > 0 ? `월 ${formatWon(displayedMonthly)} + 목돈 ${formatWon(initialAmount)}` : formatWon(displayedMonthly);
      document.getElementById(`amount-row-${idSafe}-label`).textContent = label;
    }
    document.getElementById(`amount-row-${idSafe}-total`).textContent = formatWon(r.afterTax);
    document.getElementById(`amount-row-${idSafe}-profit`).textContent = formatWon(r.afterTax - scaledPrincipal);
    document.getElementById(`amount-row-${idSafe}-dividend`).textContent = formatWon(div) + " / 년";
  });

  document.querySelectorAll("#amount-compare-table tr").forEach((tr) => {
    tr.classList.toggle("current-scenario", parseFloat(tr.dataset.multiplier) === selectedAmountMultiplier);
  });
}

function setupAmountTableClicks() {
  document.getElementById("amount-compare-table").addEventListener("click", (e) => {
    if (e.target.closest("input")) return;
    const tr = e.target.closest("tr");
    if (!tr || !tr.dataset.multiplier) return;
    renderForMultiplier(parseFloat(tr.dataset.multiplier));
  });
}

function fillExample() {
  const initialInput = document.getElementById("initial-amount");
  initialInput.value = 0;
  formatNumberInput(initialInput);

  const monthlyInput = document.getElementById("monthly-amount");
  monthlyInput.value = 500000;
  formatNumberInput(monthlyInput);

  document.getElementById("target-years").value = 10;
  document.getElementById("inflation-rate").value = 3;
  document.getElementById("fx-rate").value = 0;

  const wrap = document.getElementById("etf-selector");
  wrap.querySelectorAll(".etf-check").forEach((cb) => {
    cb.checked = false;
    cb.dispatchEvent(new Event("change"));
  });

  const exampleWeights = { SPY: 70, SCHD: 30 };
  Object.entries(exampleWeights).forEach(([ticker, weight]) => {
    const check = wrap.querySelector(`.etf-check[data-ticker="${ticker}"]`);
    check.checked = true;
    check.dispatchEvent(new Event("change"));
    const weightInput = wrap.querySelector(`.etf-weight[data-ticker="${ticker}"]`);
    weightInput.value = weight;
  });
  updateWeightSum();

  calculate();
}

function setupCopyLink() {
  const btn = document.getElementById("copy-link-button");
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      btn.textContent = "✅ 복사됨!";
      btn.classList.add("copied");
    } catch (err) {
      btn.textContent = "복사 실패, 주소창에서 직접 복사해주세요";
    }
    setTimeout(() => {
      btn.textContent = "🔗 결과 링크 복사";
      btn.classList.remove("copied");
    }, 2000);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderEtfSelector();
  setupThousandsFormatting("monthly-amount");
  setupThousandsFormatting("initial-amount");
  document.getElementById("example-fill-button").addEventListener("click", fillExample);
  setupToggle("tax-mode-toggle", (value) => {
    taxMode = value;
    document.getElementById("account-type-group").classList.toggle("disabled", value === "pretax");
  });
  setupToggle("account-type-toggle", (value) => {
    accountType = value;
  });
  document.getElementById("calc-button").addEventListener("click", calculate);
  setupCopyLink();
  setupAmountTableClicks();

  const params = new URLSearchParams(location.search);
  if (params.has("m")) {
    applyStateFromParams(params);
    calculate();
  }
});
