# CLAUDE.md — 개발 원칙

이 파일은 작업을 시작하기 전에 항상 읽는다. 제품 요구사항은 `PRD.md`가 기준이다.

## 작업 시작·종료 규칙

- 개발을 다시 시작할 때마다 `current_status.md`를 먼저 읽고 시작한다.
- 업데이트가 필요할 때마다(작업 하나를 끝냈을 때, 이슈를 발견했을 때, 세션을 마칠 때) `current_status.md`를 업데이트한다.
- 이미 완료로 표시된 기능은 이유 없이 다시 만들거나 구조를 바꾸지 않는다.
- PRD의 개발 단계 (0)~(4)를 순서대로 진행한다. 한 단계를 끝내면 사용자 확인을 받고 다음으로 넘어간다.

## 기술 스택

| 영역 | 선택 |
|---|---|
| 프레임워크 | Next.js (App Router) + TypeScript |
| 스타일 | Tailwind CSS |
| 차트 | Recharts (캔들 차트는 Recharts로 직접 구성하거나 lightweight-charts 사용) |
| 데이터 저장 | DB 없음. 저장소의 `data/history/*.json` 파일 (GitHub Actions가 매일 커밋) |
| 주가 데이터 | `yahoo-finance2` |
| 뉴스 | Finnhub Company News API (fetch로 직접 호출) |
| AI | Google Gemini API (무료 요금제, REST를 fetch로 직접 호출) |
| 시간대 처리 | `date-fns` + `date-fns-tz` (미 동부 ↔ 한국, 서머타임 자동) |
| 자동 실행 | GitHub Actions (`.github/workflows/daily.yml`, 매일 `30 21 * * *` UTC) → `scripts/daily.ts` 실행 → 결과 JSON 커밋 |
| 배포 | GitHub → Vercel (커밋될 때마다 자동 재배포) |

## 환경변수 (.env.local, GitHub Actions Secrets)

```
GEMINI_API_KEY=
GEMINI_MODEL=gemini-flash-latest
FINNHUB_API_KEY=
```

- 키는 파이프라인(GitHub Actions)에서만 쓴다. GitHub 저장소 Settings → Secrets에 `GEMINI_API_KEY`, `FINNHUB_API_KEY`를 등록한다.

- `.env.example`에는 키 이름만 적고 값은 비워 커밋한다.
- `.env`, `.env.local`은 `.gitignore`에 넣는다.

## 폴더 구조

```
app/
  page.tsx                 # 화면 1 오늘의 추천
  stock/[ticker]/page.tsx  # 화면 2 종목 상세
  history/page.tsx         # 화면 3 적중 기록
  api/chart/[ticker]/route.ts  # 화면 2 캔들 차트 데이터 (Yahoo)
components/  # 화면 조각 (차트 등 클라이언트 컴포넌트)
scripts/
  daily.ts        # 매일 자동 실행 파이프라인 진입점 (GitHub Actions가 실행)
  make-sample.ts  # 화면 개발용 예시 데이터 생성 (data/sample)
lib/
  data/      # yahoo, finnhub 호출, 종목 목록
  calc/      # F1 지표, F2 업종 흐름, F4 시간대, F5 적중 판정 (순수 함수)
  ai/        # F3 프롬프트, 응답 검증
  pipeline/  # 매일 실행 순서 (F5→F1→F2→F3→F4→저장)
  store/     # JSON 저장 형식(zod), 읽기·쓰기, 화면용 캐시 조회
  view/      # 화면 표시용 가공 (순수 함수)
data/
  nasdaq100.json     # [{ ticker, name, sectorEtf }]
  sector_etfs.json   # [{ etf, sectorName }]
  history/
    daily/YYYY-MM-DD.json  # 한국 날짜별 추천 + 시장 상태 + 업종 흐름 + 적중 결과
    baselines.json         # 거래일별 무작위 기대 적중률
    job_runs.json          # 최근 실행 기록
  sample/    # 예시 데이터 (npm run sample → npm run dev:sample 로 화면 확인)
.github/workflows/daily.yml
```

## 코딩 규칙

- 계산 로직(`lib/calc`)은 외부 호출 없는 순수 함수로 작성하고, 지표 계산마다 간단한 테스트를 둔다.
- AI는 F3에서만 호출한다. 다른 기능에 AI를 쓰지 않는다.
- AI 응답은 JSON으로 받고 zod로 검증한다. 검증에 실패하면 PRD의 "AI 실패 시" 동작을 따른다.
- AI 프롬프트에는 입력으로 준 숫자만 쓰고 수치를 지어내지 말라고 명시한다.
- 모든 시각은 JSON에 UTC(ISO 8601, `Z`)로 저장하고, 화면에서만 한국 시간으로 바꿔 표시한다.
- `data/history/`는 화면에서는 읽기만 하고, 쓰기는 `scripts/daily.ts`만 한다. 쓸 때는 zod로 검증한다.
- 외부 API 호출에는 타임아웃과 1회 재시도를 둔다. Finnhub는 분당 60회 제한을 지킨다.
- 화면 문구는 한국어, 코드·변수명은 영어로 쓴다.
- 파일은 모두 BOM 없는 UTF-8로 저장한다. `.env`를 읽을 때 BOM이 있으면 무시한다.

## 가드레일

- PRD에 없는 기능을 임의로 추가하지 않는다. 필요해 보이면 먼저 사용자에게 묻는다.
- PRD의 "Not in v1" 항목(증권사 연동·자동 주문, 로그인·다중 사용자, 실시간 시세·알림)은 만들지 않는다.
- 화면은 3개를 넘기지 않는다.
- API 키 같은 민감정보를 코드, 로그, 커밋에 남기지 않는다.
- 저장소는 공개다. 추천 기록은 공개돼도 되지만, API 키는 GitHub Secrets에만 둔다.
- 모든 화면 하단에 "투자 판단 보조용이며 수익을 보장하지 않습니다." 문구를 유지한다.
- 임의로 정한 것은 숨기지 않고 `current_status.md`의 "결정 기록"에 남긴다.
