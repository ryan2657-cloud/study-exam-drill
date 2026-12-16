<!-- 규칙: 누적 금지. 매번 50줄 이내로 전체 덮어쓰기 갱신한다. -->
# HANDOFF

## 1. 목표 및 현재 상태
- 기존 위성항법 시험 정보(과목 데이터, 강의 스크립트, 강의 음성 MP3) 일괄 삭제 완료
- `public/data/subjects.json`을 빈 과목 목록(`[]`)으로 초기화하고 `npm run check` 통과

## 2. 핵심 결정 사항
- `public/sw.js` 프리캐시 목록에서 삭제된 `satellite-nav.json` 제거 및 캐시 버전 `v17` 갱신
- `public/lecture.html`에서 `satellite-nav.json` 하드코딩을 제거하고 `subjects.json` 기반으로 로드(과목 부재 시 안내)
- `tests/check-legacy.mjs`를 범용화하여 과목이 비어 있을 때도 내장 샘플 fixture로 엔진·포맷터·마이그레이션 검증 통과, 과목 추가 시 자동 무결성 검증

## 3. 변경된 파일
- 삭제: `public/data/satellite-nav.json`, `public/data/lecture-scripts.json`, `public/audio/lecture/*.mp3`
- 수정: `public/data/subjects.json`, `public/sw.js`, `public/lecture.html`, `tests/check-legacy.mjs`, `HANDOFF.md`

## 4. 막힌 문제 / 주의사항
- 현재 등록된 과목이 0개이므로 앱 실행 시 "등록된 과목이 없습니다" 안내가 표시됨 (정상 동작)
- `main` 브랜치에는 미반영 상태 (`feat/lecture-audio-revamp` 브랜치 유지)

## 5. 다음 할 일 (우선순위 순)
1. 새 시험 과목 JSON 데이터 파일 생성 및 `public/data/subjects.json`에 등록
2. `npm run check` 및 `앱실행.bat`으로 새 과목 로드·퀴즈 동작 확인
