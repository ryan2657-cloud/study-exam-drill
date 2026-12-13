import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeSubjectData,
  normalizeSubjectsIndex,
} from '../public/js/dataLoader.js';
import {
  buildExamPaper,
  filterQuestionsByChapters,
  gradeExamPaper,
  gradeQuestion,
  shuffleArray,
} from '../public/js/quizEngine.js';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_LEGACY_SUBJECT_ID,
  normalizeStorageState,
} from '../public/js/storage.js';
import {
  detectPatternSignal,
  splitFactSubhead,
  tokenizePatternText,
  tokenizeStudyText,
} from '../public/js/studyFormatter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SAMPLE_PATH = path.join(__dirname, 'legacy_sample.json');

function createDeterministicRng(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function testLegacyStorageMigration() {
  const rawText = fs.readFileSync(SAMPLE_PATH, 'utf8');
  const parsed = JSON.parse(rawText);
  const migrated = normalizeStorageState(parsed);

  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.selectedSubjectId, 'satellite-nav-2026');

  const progress = migrated.subjects['satellite-nav-2026'];
  assert.ok(progress, 'Legacy flat payload must migrate under subject map');
  assert.deepEqual(progress.selectedChapterIds, ['ch09', 'ch10']);
  assert.deepEqual(progress.wrongIds, ['e-09-01', 'e-11-01']);
  assert.deepEqual(progress.bookmarkIds, ['c-10-01', 'e-13-01']);
  assert.deepEqual(progress.hintIds, []);
  assert.deepEqual(progress.completedConceptIds, ['c-09-01']);
  assert.deepEqual(progress.completedNoteIds, []);

  // hintIds / completedNoteIds 구버전 별칭(hints, checkedNotes) 및 중복 제거 호환 검증
  const hintMigrated = normalizeStorageState({
    selectedSubjectId: 'satellite-nav-2026',
    hints: ['exam-001', 'exam-002', 'exam-001'],
    checkedNotes: ['note-ch09-1', 'note-ch09-1'],
  });
  assert.deepEqual(hintMigrated.subjects['satellite-nav-2026'].hintIds, ['exam-001', 'exam-002']);
  assert.deepEqual(hintMigrated.subjects['satellite-nav-2026'].completedNoteIds, ['note-ch09-1']);

  // 초기 템플릿 형태({ items: [{ id, text }] }) 호환 방어
  const templateLegacy = normalizeStorageState({
    title: 'Legacy Sample Data',
    items: [{ id: 'legacy-1', text: 'Sample item saved before schemaVersion existed' }],
  });
  assert.equal(templateLegacy.schemaVersion, 1);
  assert.deepEqual(
    templateLegacy.subjects[DEFAULT_LEGACY_SUBJECT_ID].bookmarkIds,
    ['legacy-1']
  );

  // 손상된 JSON 문자열 및 null 폴백 방어
  for (const invalid of [null, undefined, '{broken json', 123, []]) {
    const fallback = normalizeStorageState(invalid);
    assert.equal(fallback.schemaVersion, 1);
    assert.equal(fallback.selectedSubjectId, null);
    assert.deepEqual(fallback.subjects, {});
  }
}

function testDataLoadersAndQuizEngine() {
  const subjectsRaw = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'subjects.json'), 'utf8')
  );
  const subjectsIndex = normalizeSubjectsIndex(subjectsRaw);
  assert.equal(subjectsIndex.subjects.length >= 1, true);
  assert.equal(subjectsIndex.subjects[0].id, 'satellite-nav-2026');
  assert.equal(subjectsIndex.subjects[0].examConfig.totalQuestions, 20);

  const subjectRaw = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'satellite-nav.json'), 'utf8')
  );
  const subjectData = normalizeSubjectData(subjectRaw);
  assert.equal(subjectData.chapters.length, 5);
  assert.equal(subjectData.diagrams.length, 0);
  assert.equal(subjectData.studyNotes.length, 6);
  assert.equal(subjectData.conceptQuestions.length, 80);
  assert.equal(subjectData.examQuestions.length, 20);

  // studyNotes 미포함 타 과목 JSON 폴백 방어 검증
  const withoutNotes = normalizeSubjectData({
    schemaVersion: 1,
    subjectId: 'other-subject',
    title: '타 과목 샘플',
    chapters: [{ id: 'c1', title: '1장' }],
    diagrams: [],
    conceptQuestions: [],
    examQuestions: [],
  });
  assert.deepEqual(withoutNotes.studyNotes, []);

  // 참조 무결성 검증 (chapterId, diagramId, 고유 ID, CAS 용어 통일)
  const chapterIdSet = new Set(subjectData.chapters.map((c) => c.id));
  const diagramIdSet = new Set(subjectData.diagrams.map((d) => d.id));

  for (const diagram of subjectData.diagrams) {
    assert.ok(chapterIdSet.has(diagram.chapterId), `Invalid diagram chapterId: ${diagram.id}`);
  }

  const noteIds = new Set();
  for (const note of subjectData.studyNotes) {
    assert.ok(!noteIds.has(note.id), `Duplicate studyNote id: ${note.id}`);
    noteIds.add(note.id);
    assert.ok(chapterIdSet.has(note.chapterId), `Invalid studyNote chapterId: ${note.id}`);
    if (note.diagramId !== null) {
      assert.ok(diagramIdSet.has(note.diagramId), `Invalid studyNote diagramId: ${note.id} -> ${note.diagramId}`);
    }
  }

  const questionIds = new Set();
  for (const q of [...subjectData.conceptQuestions, ...subjectData.examQuestions]) {
    assert.ok(!questionIds.has(q.id), `Duplicate question id: ${q.id}`);
    questionIds.add(q.id);
    assert.ok(chapterIdSet.has(q.chapterId), `Invalid question chapterId: ${q.id}`);
    if (q.diagramId !== null && q.diagramId !== undefined) {
      assert.ok(diagramIdSet.has(q.diagramId), `Invalid question diagramId: ${q.id} -> ${q.diagramId}`);
    }
    if (q.type === 'ox') {
      assert.ok(q.answer === 'O' || q.answer === 'X', `Invalid OX answer: ${q.id}`);
    } else if (q.type === 'single_choice' || q.type === 'single_negative') {
      const correctCount = q.choices.filter((c) => c.isCorrect === true).length;
      assert.equal(correctCount, 1, `Expected 1 correct choice for ${q.id}, got ${correctCount}`);
    } else if (q.type === 'multi_correct') {
      const correctCount = q.choices.filter((c) => c.isCorrect === true).length;
      assert.equal(
        /\(정답\s*\d+개\)/.test(String(q.prompt)),
        false,
        `multi_correct prompt must not reveal answer count: ${q.id}`
      );
      assert.ok(
        correctCount >= 2 && correctCount <= 3,
        `Expected 2 or 3 correct choices for ${q.id}, got ${correctCount}`
      );
    }
    if (q.noteId !== undefined && q.noteId !== null) {
      assert.ok(noteIds.has(q.noteId), `Invalid noteId reference: ${q.id} -> ${q.noteId}`);
    }
  }

  // 모든 개념 드릴 및 실전 문항에 유효한 핵심 개념(noteId)이 1:1 연결되어 있는지 검증
  for (const cq of subjectData.conceptQuestions) {
    assert.ok(noteIds.has(cq.noteId), `Missing valid noteId for concept question: ${cq.id}`);
  }
  for (const eq of subjectData.examQuestions) {
    assert.ok(noteIds.has(eq.noteId), `Missing valid noteId for exam question: ${eq.id}`);
  }

  // 1단계 O/X 전용 80선지 + 고오답/고정답률 태깅 + 0단계 6장 초압축 구조 검증
  assert.equal(
    subjectData.conceptQuestions.every((q) => q.type === 'ox'),
    true,
    'All stage-1 conceptQuestions must be O/X'
  );
  const priorityConceptQuestions = subjectData.conceptQuestions.filter(
    (q) => q.priorityTag === 'high_miss' || q.priorityTag === 'high_hit'
  );
  assert.ok(priorityConceptQuestions.length >= 40, 'Expected priority O/X subset');

  // 2026 실제 기말고사 20문항 비율(복수정답 11 / 단일부정 9, 복수정답은 모두 정답 2개) 검증
  const multiExamQuestions = subjectData.examQuestions.filter((q) => q.type === 'multi_correct');
  const singleNegExamQuestions = subjectData.examQuestions.filter((q) => q.type === 'single_negative');
  assert.equal(multiExamQuestions.length, 11);
  assert.equal(singleNegExamQuestions.length, 9);
  for (const mq of multiExamQuestions) {
    assert.equal(mq.choices.filter((c) => c.isCorrect).length, 2, `Expected 2 correct choices for ${mq.id}`);
  }

  const midtermSingleNeg = subjectData.examQuestions.filter(
    (q) => q.chapterId === 'theme-midterm' && q.type === 'single_negative'
  );
  assert.ok(midtermSingleNeg.length >= 1, 'Expected at least 1 single_negative question in theme-midterm');

  const rawJsonString = JSON.stringify(subjectRaw);
  assert.equal(rawJsonString.includes('상업 인증'), false, 'Legacy term "상업 인증" must be unified to "상업용 초정밀 서비스(CAS)"');

  // 단원 필터링 검증 (테마 1 + 테마 2 = 10문항)
  const gpsAndGnss = filterQuestionsByChapters(subjectData.examQuestions, ['theme-gps', 'theme-gnss']);
  assert.equal(gpsAndGnss.length, 10);

  // 셔플 불변성 검증
  const originalIds = subjectData.chapters.map((c) => c.id);
  const shuffledIds = shuffleArray(originalIds, createDeterministicRng(7));
  assert.deepEqual(originalIds, ['theme-gps', 'theme-gnss', 'theme-dgnss', 'theme-sonar', 'theme-midterm']);
  assert.deepEqual([...shuffledIds].sort(), [...originalIds].sort());

  // 55/45 비율 출제 검증 (20문항 미만 풀 → 가능한 최대치 근사 추출)
  const smallPool = subjectData.examQuestions.slice(0, 6);
  const smallPaper = buildExamPaper(
    smallPool,
    subjectsIndex.subjects[0].examConfig,
    createDeterministicRng(11)
  );
  assert.equal(smallPaper.length, smallPool.length);

  // 20문항 전체 풀에서 정확히 11 multi_correct + 9 single_negative 추출 검증
  const fullPaper = buildExamPaper(
    subjectData.examQuestions,
    subjectsIndex.subjects[0].examConfig,
    createDeterministicRng(99)
  );
  assert.equal(fullPaper.length, 20);
  assert.equal(fullPaper.filter((q) => q.type === 'multi_correct').length, 11);
  assert.equal(fullPaper.filter((q) => q.type === 'single_negative').length, 9);

  // 채점 규칙 검증: multi_correct (정답 2개형 부분 점수 없음) 및 patternSignal 전달 검증
  const multiQ = subjectData.examQuestions.find(
    (q) => q.type === 'multi_correct' && q.choices.filter((c) => c.isCorrect).length === 2
  );
  const multiCorrectIds = multiQ.choices.filter((c) => c.isCorrect).map((c) => c.id);
  const multiWrongId = multiQ.choices.find((c) => !c.isCorrect).id;
  assert.equal(multiCorrectIds.length, 2);
  const multiGraded = gradeQuestion(multiQ, multiCorrectIds);
  assert.equal(multiGraded.isCorrect, true);
  assert.equal(gradeQuestion(multiQ, [multiCorrectIds[0]]).isCorrect, false);
  assert.equal(gradeQuestion(multiQ, [...multiCorrectIds, multiWrongId]).isCorrect, false);
  assert.ok(multiGraded.choiceReviews.some((c) => c.patternSignal === 'likely_false' || c.patternSignal === 'likely_true'));

  // 출제 패턴 토큰화 무손실 및 자동 감지 검증
  for (const eq of subjectData.examQuestions) {
    for (const ch of eq.choices) {
      assert.equal(tokenizePatternText(ch.text).map((t) => t.value).join(''), ch.text);
    }
  }
  assert.equal(detectPatternSignal('전송 데이터 용량을 최소화하기 위해 반송파 위상 정보를 제외하도록 개편되었다.').signal, 'likely_false');
  assert.equal(detectPatternSignal('측위뿐만 아니라 GNSS 전파 교란 시 정밀 시각 동기 백업 시스템으로도 활용된다.').signal, 'likely_true');

  // 채점 규칙 검증: single_negative 단일 정답
  const singleQ = subjectData.examQuestions.find((q) => q.type === 'single_negative');
  const singleCorrectId = singleQ.choices.find((c) => c.isCorrect).id;
  const singleWrongId = singleQ.choices.find((c) => !c.isCorrect).id;
  assert.equal(gradeQuestion(singleQ, [singleCorrectId]).isCorrect, true);
  assert.equal(gradeQuestion(singleQ, [singleWrongId]).isCorrect, false);
  assert.equal(gradeQuestion(singleQ, [singleCorrectId, singleWrongId]).isCorrect, false);

  // 채점 규칙 검증: ox
  const oxQ = subjectData.conceptQuestions.find((q) => q.type === 'ox');
  const oxWrong = oxQ.answer === 'O' ? 'X' : 'O';
  assert.equal(gradeQuestion(oxQ, oxQ.answer).isCorrect, true);
  assert.equal(gradeQuestion(oxQ, oxWrong).isCorrect, false);

  // studyFormatter 무손실 토큰화(summary/fact/table/trap) 및 오답 키워드 단독 강조 검증
  for (const note of subjectData.studyNotes) {
    const summaryRound = tokenizeStudyText(note.summary, 'summary').map((t) => t.value).join('');
    assert.equal(summaryRound, note.summary, `summary round-trip mismatch in ${note.id}`);
    for (const fact of note.keyFacts) {
      assert.equal(tokenizeStudyText(fact, 'fact').map((t) => t.value).join(''), fact);
    }
    for (const trap of note.examTraps) {
      assert.equal(tokenizeStudyText(trap, 'trap').map((t) => t.value).join(''), trap);
    }
  }

  const factSub = splitFactSubhead('공기저항 무시 고도: 약 160 km 이상');
  assert.equal(factSub.subhead, '공기저항 무시 고도: ');
  assert.equal(factSub.body, '약 160 km 이상');

  const trapTokens = tokenizeStudyText(
    "탈출속력은 제1우주속도의 '2배'가 아니라 '√2배(약 11.2 km/s)'이다.",
    'trap'
  );
  const wrongTrapWords = trapTokens.filter((t) => t.type === 'trap_wrong').map((t) => t.value);
  assert.deepEqual(wrongTrapWords, ["'2배'"]);

  const trapMidtermTokens = tokenizeStudyText(
    'eLoran 펄스 변조를 진폭 변조로 치환하거나 32개 상태의 비트 수(2⁵ → 5bit)를 4bit 등으로 바꾸는 함정 주의.',
    'trap'
  );
  const midtermWrongWords = trapMidtermTokens
    .filter((t) => t.type === 'trap_wrong')
    .map((t) => t.value);
  assert.deepEqual(midtermWrongWords, ['진폭 변조', '4bit']);

  // 전체 시험지 채점 검증
  const graded = gradeExamPaper([multiQ, singleQ], {
    [multiQ.id]: multiCorrectIds,
    [singleQ.id]: [singleWrongId],
  });
  assert.equal(graded.total, 2);
  assert.equal(graded.correctCount, 1);
  assert.equal(graded.wrongCount, 1);
  assert.equal(graded.scorePercent, 50);
  assert.deepEqual(graded.wrongIds, [singleQ.id]);
  assert.equal(graded.results[0].choiceReviews.length, 4);
}

function main() {
  testLegacyStorageMigration();
  testDataLoadersAndQuizEngine();
  console.log('[check-legacy] Legacy storage & M1 engine checks passed.');
}

main();
