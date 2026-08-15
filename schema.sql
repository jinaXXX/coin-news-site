-- Supabase SQL Editor에서 실행하세요.
create table if not exists coin_news (
  id bigint generated always as identity primary key,
  coin_symbol text not null,        -- 예: BTC, ETH
  coin_name text not null,          -- 예: 비트코인, 이더리움
  headline text not null,           -- 한국어로 번역된 제목
  source_url text,                  -- 원문 뉴스 링크
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table coin_news enable row level security;

-- 사이트 방문자는 읽기만 가능 (누구나 접근 가능한 publishable key 기준)
create policy "coin_news is readable by everyone"
  on coin_news for select
  using (true);

-- 샘플 데이터 (테스트용)
insert into coin_news (coin_symbol, coin_name, headline, source_url) values
  ('BTC', '비트코인', '비트코인, 기관 매수세에 힘입어 강세 지속 전망', null),
  ('ETH', '이더리움', '이더리움 업그레이드 소식, 커뮤니티 반응은?', null);
