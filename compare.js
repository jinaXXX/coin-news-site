function formatWonSimple(num) {
  return Math.round(num).toLocaleString("ko-KR") + "원";
}

document.addEventListener("DOMContentLoaded", () => {
  const grid = document.getElementById("etf-compare-grid");
  grid.innerHTML = ETF_DATA.map(
    (etf) => `
    <article class="etf-compare-card">
      <div class="etf-compare-top">
        <span class="coin-symbol">${etf.ticker}</span>
        <div>
          <div class="etf-compare-name">${etf.name}</div>
          <div class="etf-compare-category">${etf.category}</div>
        </div>
      </div>
      <p class="etf-compare-desc">${etf.desc}</p>
      <div class="etf-compare-stats">
        <div>
          <span class="stat-label">연평균 수익률 (추정)</span>
          <span class="stat-value">${(etf.cagr * 100).toFixed(1)}%</span>
        </div>
        <div>
          <span class="stat-label">배당수익률 (추정)</span>
          <span class="stat-value">${(etf.dividendYield * 100).toFixed(1)}%</span>
        </div>
      </div>
      <div class="etf-compare-holdings">
        <span class="stat-label">배당 지급</span>
        <p>${etf.dividendFrequency} · 1,000만원 투자 시 1회 지급 약 ${formatWonSimple((10000000 * etf.dividendYield) / etf.paymentsPerYear)}</p>
      </div>
      <div class="etf-compare-holdings">
        <span class="stat-label">주요 구성</span>
        <p>${etf.holdings}</p>
      </div>
    </article>
  `
  ).join("");
});
