# Rebound Pick

미국 나스닥100 종목 중 데이트레이딩에 유리한 종목 5개를 매일 아침(한국 시간) 근거와 함께 추천하는 개인용 데이트레이딩 보조 웹앱입니다. 하락장에서는 5일 이상 연속 하락한 종목을, 상승장에서는 3일 이상 연속 상승한 종목을 우선 추천합니다.

> 투자 판단 보조용이며 수익을 보장하지 않습니다.

## 목적

- 매일 종목을 고르는 고민을 줄입니다.
- 차트, 뉴스, 업종 자금 흐름 근거를 한국어로 보여줍니다.
- 종목별로 유리한 매수·매도 시간대를 한국 시간으로 알려줍니다.
- 추천 적중률을 기록해 무작위로 골랐을 때와 비교합니다.

## 화면

1. **오늘의 추천** — 추천 5종목, 근거, 업종 자금 흐름
2. **종목 상세** — 차트, 뉴스, 시간대별 움직임
3. **적중 기록** — 누적 적중률, 무작위 대비 비교, 일별 기록

## 기술 스택

Next.js (TypeScript) · Tailwind CSS · GitHub Actions + JSON 파일 저장 (DB 없음) · Yahoo Finance · Finnhub · Google Gemini API (모두 무료)

## 실행 방법

1. 저장소를 받고 패키지를 설치합니다.
   ```
   npm install
   ```
2. `.env.example`을 복사해 `.env.local`을 만들고 값을 채웁니다.
   - `GEMINI_API_KEY` — Google AI Studio(https://aistudio.google.com)에서 무료 발급
   - `GEMINI_MODEL` — 사용할 Gemini 모델명 (비우면 `gemini-flash-latest`)
   - `FINNHUB_API_KEY` — Finnhub 무료 키
3. 개발 서버를 실행합니다.
   ```
   npm run dev
   ```
4. 추천을 로컬에서 한 번 생성해 봅니다. 결과는 `data/history/`에 저장됩니다.
   ```
   npm run daily
   ```
5. 예시 데이터로 화면만 보고 싶으면 다음을 실행합니다(`data/sample/` 사용).
   ```
   npm run sample
   npm run dev:sample
   ```

## 확인 명령

- `npm test` — 계산 로직 테스트
- `npm run typecheck` — 타입 검사
- `npm run lint` — 린트
- `npm run build` — 배포용 빌드

## 배포와 자동 실행

- GitHub 저장소를 Vercel에 연결합니다. 저장소에 커밋될 때마다 Vercel이 자동으로 다시 배포합니다.
- GitHub 저장소 Settings → Secrets and variables → Actions에 `GEMINI_API_KEY`, `FINNHUB_API_KEY`를 등록합니다. 모델을 바꾸려면 Variables에 `GEMINI_MODEL`을 등록합니다.
- `.github/workflows/daily.yml`에 따라 GitHub Actions가 매일 한국 시간 06:30에 추천을 만들고 `data/history/`에 커밋합니다. Actions 탭에서 수동으로 실행할 수도 있습니다.
- DB는 쓰지 않습니다. 모든 기록은 저장소의 JSON 파일입니다.

## 문서

- `PRD.md` — 제품 요구사항
- `CLAUDE.md` — 개발 원칙
- `current_status.md` — 진행 상황
