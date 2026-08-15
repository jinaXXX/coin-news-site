function formatWonCompact(num) {
  const abs = Math.abs(num);
  if (abs >= 100000000) {
    const eok = num / 100000000;
    return (Number.isInteger(eok) ? eok.toString() : eok.toFixed(1)) + "억";
  }
  if (abs >= 10000) {
    return Math.round(num / 10000).toLocaleString("ko-KR") + "만";
  }
  return Math.round(num).toLocaleString("ko-KR");
}

function computeGrowthSeries(selected, monthly, initial, years) {
  const series = [];
  for (let y = 0; y <= years; y++) {
    const n = y * 12;
    let principal = 0;
    let total = 0;
    selected.forEach((etf) => {
      const contribution = monthly * etf.weight;
      const initialForEtf = initial * etf.weight;
      principal += initialForEtf + contribution * n;
      const monthlyRate = Math.pow(1 + etf.cagr, 1 / 12) - 1;
      total += initialForEtf * Math.pow(1 + monthlyRate, n);
      if (n > 0) {
        total += contribution * ((Math.pow(1 + monthlyRate, n) - 1) / monthlyRate);
      }
    });
    series.push({ year: y, principal, total });
  }
  return series;
}

function renderGrowthChart(containerEl, series, startYear) {
  containerEl.innerHTML = "";
  startYear = startYear || new Date().getFullYear();

  const width = 640;
  const height = 300;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(...series.map((d) => d.total), 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const niceMax = Math.ceil(maxVal / (magnitude / 2)) * (magnitude / 2);

  const years = series[series.length - 1].year;
  const x = (i) => padL + (years === 0 ? 0 : (i / years) * plotW);
  const y = (v) => padT + plotH - (v / niceMax) * plotH;

  const gridSteps = 4;
  let gridLines = "";
  let gridLabels = "";
  for (let g = 0; g <= gridSteps; g++) {
    const val = (niceMax / gridSteps) * g;
    const gy = y(val);
    gridLines += `<line x1="${padL}" y1="${gy}" x2="${width - padR}" y2="${gy}" stroke="var(--chart-grid)" stroke-width="1" />`;
    gridLabels += `<text x="${padL - 8}" y="${gy + 4}" text-anchor="end" class="chart-axis-label">${formatWonCompact(val)}</text>`;
  }

  let xLabels = "";
  const xTickEvery = years > 20 ? 5 : years > 10 ? 2 : 1;
  for (let i = 0; i <= years; i += xTickEvery) {
    xLabels += `<text x="${x(i)}" y="${height - padB + 20}" text-anchor="middle" class="chart-axis-label">${startYear + i}</text>`;
  }

  const totalPath = series.map((d, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(d.total).toFixed(1)}`).join(" ");
  const principalPath = series.map((d, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(d.principal).toFixed(1)}`).join(" ");
  const areaPath = `${totalPath} L ${x(years).toFixed(1)} ${y(0).toFixed(1)} L ${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`;

  const last = series[series.length - 1];

  const svg = `
    <svg viewBox="0 0 ${width} ${height}" class="growth-chart-svg" preserveAspectRatio="xMidYMid meet">
      ${gridLines}
      <path d="${areaPath}" fill="var(--chart-total)" fill-opacity="0.1" stroke="none" />
      <path d="${principalPath}" fill="none" stroke="var(--chart-principal)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <path d="${totalPath}" fill="none" stroke="var(--chart-total)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx="${x(years)}" cy="${y(last.total)}" r="4" fill="var(--chart-total)" stroke="var(--surface)" stroke-width="2" />
      <circle cx="${x(years)}" cy="${y(last.principal)}" r="4" fill="var(--chart-principal)" stroke="var(--surface)" stroke-width="2" />
      ${gridLabels}
      ${xLabels}
      <line class="chart-crosshair" x1="0" y1="${padT}" x2="0" y2="${height - padB}" stroke="var(--chart-crosshair)" stroke-width="1" style="opacity:0" />
    </svg>
    <div class="chart-legend">
      <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:var(--chart-total)"></span>총 평가금액</span>
      <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:var(--chart-principal)"></span>누적 원금</span>
    </div>
    <div class="chart-tooltip" style="opacity:0"></div>
  `;

  containerEl.innerHTML = svg;

  const svgEl = containerEl.querySelector(".growth-chart-svg");
  const crosshair = containerEl.querySelector(".chart-crosshair");
  const tooltip = containerEl.querySelector(".chart-tooltip");

  function handleMove(clientX) {
    const rect = svgEl.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * width;
    const rawYear = years === 0 ? 0 : ((relX - padL) / plotW) * years;
    const idx = Math.max(0, Math.min(years, Math.round(rawYear)));
    const d = series[idx];

    crosshair.setAttribute("x1", x(idx));
    crosshair.setAttribute("x2", x(idx));
    crosshair.style.opacity = "1";

    tooltip.style.opacity = "1";
    tooltip.innerHTML = "";
    const title = document.createElement("div");
    title.className = "chart-tooltip-title";
    title.textContent = `${startYear + idx}년`;
    const row1 = document.createElement("div");
    row1.className = "chart-tooltip-row";
    row1.innerHTML = `<span class="chart-tooltip-key" style="background:var(--chart-total)"></span>`;
    const row1val = document.createElement("strong");
    row1val.textContent = formatWon(d.total);
    row1.appendChild(row1val);
    row1.appendChild(document.createTextNode(" 총 평가금액"));
    const row2 = document.createElement("div");
    row2.className = "chart-tooltip-row";
    row2.innerHTML = `<span class="chart-tooltip-key" style="background:var(--chart-principal)"></span>`;
    const row2val = document.createElement("strong");
    row2val.textContent = formatWon(d.principal);
    row2.appendChild(row2val);
    row2.appendChild(document.createTextNode(" 누적 원금"));
    tooltip.appendChild(title);
    tooltip.appendChild(row1);
    tooltip.appendChild(row2);

    const leftPct = (x(idx) / width) * 100;
    tooltip.style.left = leftPct > 60 ? "auto" : `${leftPct}%`;
    tooltip.style.right = leftPct > 60 ? `${100 - leftPct}%` : "auto";
  }

  svgEl.addEventListener("pointermove", (e) => handleMove(e.clientX));
  svgEl.addEventListener("pointerleave", () => {
    crosshair.style.opacity = "0";
    tooltip.style.opacity = "0";
  });
  svgEl.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX);
    },
    { passive: true }
  );
}
