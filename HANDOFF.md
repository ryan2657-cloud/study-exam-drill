<!-- 규칙: 누적 금지. 매번 50줄 이내로 전체 덮어쓰기 갱신한다. -->
# HANDOFF

## 1. 목표 및 현재 상태
- 2026 실제 위성항법 기말고사 20문항 기반 전면 개편 완료: 5대 출제 테마 · 0단계 6장 초압축 · 1단계 기출 80선지 O/X(주제 명시·고오답/고정답률 필터) · `⚡ 패턴 스피드 찍기`(37선지) 구현 및 `npm run check` 통과

## 2. 핵심 결정 사항
- 외부 배포 앱(`pages.yml`) 보호를 위해 `main` 직푸시 금지(`feat/lecture-audio-revamp` 브랜치 유지)
- 기존 도표 뷰어·SVG 이미지 제거 후 `⚡ 패턴 스피드 찍기` 탭 신설(진한 핵심 특징 보고 O/X 판별 → 채점 시 파랑=참/빨강=거짓 점등)
- `"항상"`은 참/거짓 혼재로 오답 패턴에서 제외하고 `"실제 거리보다 짧은"`·`"실제보다 짧게"`만 거짓 특징으로 유지
- 서비스 워커 캐시 `v16` 갱신(`public/sw.js`)

## 3. 변경된 파일
- `public/data/satellite-nav.json`, `public/data/subjects.json`
- `public/index.html`, `public/js/app.js`, `public/js/quizEngine.js`, `public/js/studyFormatter.js`
- `public/styles.css`, `public/sw.js`, `tests/check-legacy.mjs`, `HANDOFF.md`

## 4. 막힌 문제 / 주의사항
- 외부 배포 앱 보호 원칙에 따라 `main` 브랜치에는 미반영 상태 (사용자 확인 및 병합 승인 대기)

## 5. 다음 할 일 (우선순위 순)
1. `앱실행.bat`으로 0·1·2단계 및 `⚡ 패턴 스피드 찍기` 화면·채점 동작 최종 확인
2. 사용자 승인 후 `feat/lecture-audio-revamp` → `main` PR 병합 및 GitHub Pages 배포
