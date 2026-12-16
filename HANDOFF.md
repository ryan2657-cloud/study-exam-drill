<!-- 규칙: 누적 금지. 매번 50줄 이내로 전체 덮어쓰기 갱신한다. -->
# HANDOFF

## 1. 목표 및 현재 상태
- [공학도를 위한 세계문화] 기말고사 대비 **4대 모드 웹앱**(빈칸 선택 · 빈칸 직접 채우기 · 서술형 답안·설명 · 오답노트) 개편 및 문제 DB 구축 완료
- `public/data/world-culture-2026.json` 탑재 완료 (빈칸 68문항 + 서술형 5문항, 4개 단원) 및 `npm run check` 통과

## 2. 핵심 결정 사항
- **수업 제외 슬라이드 철저 배제**: 중국 13개(21~23, 26, 31~32, 36, 40, 43~45, 47~48), 중동 8개 영역(3~4 지도, 6, 오만 이바디파, 14, PA, 34 한자풀이·아부바크르, 38, 39 하단~44) 제외
- **특수 자료 처리**: `음성 006 대부분 잘못녹음함.m4a`는 앞 13:02 수업 구간만 컷오프 전사, 11/12 유튜브(`Iedqm2Ws_to` 06:17 이후) 핵심 3문항 반영
- **UI/엔진 확장**: `quizEngine.js`에 `gradeBlankInput`(공백·구두점 무시, 동의어 `aliases` 매칭) 추가, 빈칸 직접 채우기 자가 판정 버튼 및 서술형 모범답안/키워드 펼치기 구현

## 3. 변경된 파일
- `public/index.html`, `public/styles.css`, `public/js/app.js`, `public/js/dataLoader.js`, `public/js/quizEngine.js`, `public/sw.js`
- `public/data/subjects.json`, `public/data/world-culture-2026.json`, `tests/check-legacy.mjs`, `HANDOFF.md`

## 4. 막힌 문제 / 주의사항
- 답안 작성 주의: 이슬람 유일신은 반드시 `알라`(`알라신` 감점), 기독교 성지는 `성묘교회`(`성모교회` 오답), 중국 국민성은 `꽌시`·`미엔쯔` 본토 발음 사용
- `main` 브랜치에는 미반영 상태 (`feat/lecture-audio-revamp` 브랜치 유지)

## 5. 다음 할 일 (우선순위 순)
1. `앱실행.bat`으로 로컬 서버 실행 후 4대 모드 실제 학습 진행
2. 필요 시 GitHub Pages 배포를 위해 `main` 브랜치 병합 및 푸시
