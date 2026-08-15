const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const statusEl = document.getElementById("supabase-status");

async function checkConnection() {
  // coin_news 테이블은 아직 없을 수 있음 — 연결 자체만 확인
  const { error } = await supabaseClient.from("coin_news").select("id").limit(1);

  if (!error) {
    setStatus("연결됨 · coin_news 테이블 확인", "ok");
    loadNews();
    return;
  }

  if (error.code === "42P01" || error.code === "PGRST205") {
    // relation does not exist -> 연결은 성공, 테이블만 없음
    setStatus("Supabase 연결됨 · coin_news 테이블 없음 (schema.sql 실행 필요)", "warn");
    return;
  }

  setStatus(`연결 실패: ${error.message}`, "error");
}

function setStatus(text, kind) {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.className = `supabase-status ${kind}`;
}

async function loadNews() {
  const { data, error } = await supabaseClient
    .from("coin_news")
    .select("*")
    .order("published_at", { ascending: false })
    .limit(6);

  if (error || !data || data.length === 0) return;

  const grid = document.querySelector(".coin-grid");
  grid.innerHTML = data
    .map(
      (item) => `
    <article class="coin-card">
      <div class="coin-top">
        <span class="coin-symbol">${item.coin_symbol}</span>
        <span class="coin-name">${item.coin_name}</span>
      </div>
      <p class="coin-headline">${item.headline}</p>
      <span class="coin-tag">${new Date(item.published_at).toLocaleDateString("ko-KR")}</span>
    </article>
  `
    )
    .join("");
}

checkConnection();
