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
  gradeBlankInput,
  gradeExamPaper,
  gradeQuestion,
  normalizeBlankAnswer,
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

function createSampleSubjectFixture() {
  return {
    schemaVersion: 1,
    subjectId: 'sample-subject',
    title: '샘플 과목',
    description: '테스트용 샘플 과목',
    chapters: [
      { id: 'ch1', code: '1장', title: '1장 기초' },
      { id: 'ch2', code: '2장', title: '2장 응용' },
    ],
    diagrams: [],
    studyNotes: [
      {
        id: 'note-1',
        chapterId: 'ch1',
        title: '핵심 원리',
        summary: '기초 원리 요약',
        keyFacts: ['공기저항 무시 고도: 약 160 km 이상'],
        comparisonTable: null,
        examTraps: ["탈출속력은 제1우주속도의 '2배'가 아니라 '√2배(약 11.2 km/s)'이다."],
        diagramId: null,
      },
    ],
    conceptQuestions: [
      {
        id: 'c-1',
        chapterId: 'ch1',
        type: 'ox',
        prompt: '샘플 O/X 문항',
        answer: 'O',
        explanation: '해설',
        keyPoint: '핵심',
        noteId: 'note-1',
        diagramId: null,
      },
    ],
    examQuestions: [
      {
        id: 'e-1',
        chapterId: 'ch1',
        type: 'multi_correct',
        prompt: '샘플 복수정답 문항',
        noteId: 'note-1',
        diagramId: null,
        choices: [
          {
            id: 'a',
            text: '전송 데이터 용량을 최소화하기 위해 반송파 위상 정보를 제외하도록 개편되었다.',
            isCorrect: false,
            rationale: '오답',
            patternSignal: 'likely_false',
          },
          {
            id: 'b',
            text: '측위뿐만 아니라 GNSS 전파 교란 시 정밀 시각 동기 백업 시스템으로도 활용된다.',
            isCorrect: true,
            rationale: '정답',
            patternSignal: 'likely_true',
          },
          { id: 'c', text: '옳은 선지 2', isCorrect: true, rationale: '정답' },
          { id: 'd', text: '틀린 선지 2', isCorrect: false, rationale: '오답' },
        ],
      },
      {
        id: 'e-2',
        chapterId: 'ch2',
        type: 'single_negative',
        prompt: '샘플 단일부정 문항',
        noteId: 'note-1',
        diagramId: null,
        choices: [
          { id: 'a', text: '옳은 설명 1', isCorrect: false, rationale: '참' },
          { id: 'b', text: '틀린 설명 (정답)', isCorrect: true, rationale: '거짓' },
          { id: 'c', text: '옳은 설명 2', isCorrect: false, rationale: '참' },
          { id: 'd', text: '옳은 설명 3', isCorrect: false, rationale: '참' },
        ],
      },
    ],
  };
}

function validateSubjectIntegrity(subjectData) {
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

  for (const bq of subjectData.blankQuestions ?? []) {
    assert.ok(!questionIds.has(bq.id), `Duplicate blankQuestion id: ${bq.id}`);
    questionIds.add(bq.id);
    assert.ok(chapterIdSet.has(bq.chapterId), `Invalid blankQuestion chapterId: ${bq.id}`);
    assert.ok(typeof bq.answer === 'string' && bq.answer.trim().length > 0, `blankQuestion missing answer: ${bq.id}`);
    if (Array.isArray(bq.choices) && bq.choices.length > 0) {
      const correctCount = bq.choices.filter((c) => c.isCorrect === true).length;
      assert.equal(correctCount, 1, `Expected 1 correct choice for blankQuestion ${bq.id}, got ${correctCount}`);
    }
  }

  for (const eq of subjectData.essayQuestions ?? []) {
    assert.ok(!questionIds.has(eq.id), `Duplicate essayQuestion id: ${eq.id}`);
    questionIds.add(eq.id);
    assert.ok(chapterIdSet.has(eq.chapterId), `Invalid essayQuestion chapterId: ${eq.id}`);
    assert.ok(typeof eq.modelAnswer === 'string' && eq.modelAnswer.trim().length > 0, `essayQuestion missing modelAnswer: ${eq.id}`);
  }
}

function testDataLoadersAndQuizEngine() {
  const subjectsRaw = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'subjects.json'), 'utf8')
  );
  const subjectsIndex = normalizeSubjectsIndex(subjectsRaw);
  assert.ok(Array.isArray(subjectsIndex.subjects), 'subjects.json must normalize subjects array');

  // 등록된 과목이 있으면 각 과목 파일 무결성 검증
  for (const subjectMeta of subjectsIndex.subjects) {
    const relPath = subjectMeta.dataPath.replace(/^\.\//, '');
    const fullPath = path.join(ROOT_DIR, 'public', relPath);
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const normalized = normalizeSubjectData(raw);
    validateSubjectIntegrity(normalized);
  }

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

  // 엔진/포맷터 검증 (등록 과목 유무와 무관하게 샘플 fixture로 항상 실행)
  const sampleData = normalizeSubjectData(createSampleSubjectFixture());
  validateSubjectIntegrity(sampleData);

  const ch1Questions = filterQuestionsByChapters(sampleData.examQuestions, ['ch1']);
  assert.equal(ch1Questions.length, 1);

  const originalIds = sampleData.chapters.map((c) => c.id);
  const shuffledIds = shuffleArray(originalIds, createDeterministicRng(7));
  assert.deepEqual(originalIds, ['ch1', 'ch2']);
  assert.deepEqual([...shuffledIds].sort(), [...originalIds].sort());

  const paper = buildExamPaper(
    sampleData.examQuestions,
    { totalQuestions: 20, multiCorrectRatio: 0.55, singleNegativeRatio: 0.45 },
    createDeterministicRng(11)
  );
  assert.equal(paper.length, sampleData.examQuestions.length);

  // 채점 규칙 검증: multi_correct 및 patternSignal 전달 검증
  const multiQ = sampleData.examQuestions.find((q) => q.type === 'multi_correct');
  const multiCorrectIds = multiQ.choices.filter((c) => c.isCorrect).map((c) => c.id);
  const multiWrongId = multiQ.choices.find((c) => !c.isCorrect).id;
  assert.equal(multiCorrectIds.length, 2);
  const multiGraded = gradeQuestion(multiQ, multiCorrectIds);
  assert.equal(multiGraded.isCorrect, true);
  assert.equal(gradeQuestion(multiQ, [multiCorrectIds[0]]).isCorrect, false);
  assert.equal(gradeQuestion(multiQ, [...multiCorrectIds, multiWrongId]).isCorrect, false);
  assert.ok(multiGraded.choiceReviews.some((c) => c.patternSignal === 'likely_false' || c.patternSignal === 'likely_true'));

  // 출제 패턴 토큰화 무손실 및 자동 감지 검증
  for (const eq of sampleData.examQuestions) {
    for (const ch of eq.choices) {
      assert.equal(tokenizePatternText(ch.text).map((t) => t.value).join(''), ch.text);
    }
  }
  assert.equal(detectPatternSignal('전송 데이터 용량을 최소화하기 위해 반송파 위상 정보를 제외하도록 개편되었다.').signal, 'likely_false');
  assert.equal(detectPatternSignal('측위뿐만 아니라 GNSS 전파 교란 시 정밀 시각 동기 백업 시스템으로도 활용된다.').signal, 'likely_true');

  // 채점 규칙 검증: single_negative 단일 정답
  const singleQ = sampleData.examQuestions.find((q) => q.type === 'single_negative');
  const singleCorrectId = singleQ.choices.find((c) => c.isCorrect).id;
  const singleWrongId = singleQ.choices.find((c) => !c.isCorrect).id;
  assert.equal(gradeQuestion(singleQ, [singleCorrectId]).isCorrect, true);
  assert.equal(gradeQuestion(singleQ, [singleWrongId]).isCorrect, false);
  assert.equal(gradeQuestion(singleQ, [singleCorrectId, singleWrongId]).isCorrect, false);

  // 채점 규칙 검증: ox
  const oxQ = sampleData.conceptQuestions.find((q) => q.type === 'ox');
  const oxWrong = oxQ.answer === 'O' ? 'X' : 'O';
  assert.equal(gradeQuestion(oxQ, oxQ.answer).isCorrect, true);
  assert.equal(gradeQuestion(oxQ, oxWrong).isCorrect, false);

  // 채점 규칙 검증: blank_input (공백·대소문자 무시 및 aliases 매칭)
  const sampleBlank = {
    id: 'b-test-1',
    chapterId: 'ch1',
    type: 'blank_input',
    prompt: '마오쩌둥의 농촌 중심 혁명 이후 ____이 개혁개방을 추진했다.',
    answer: '덩샤오핑',
    aliases: ['등소평', 'Deng Xiaoping'],
  };
  assert.equal(normalizeBlankAnswer(' Deng  Xiaoping '), 'dengxiaoping');
  assert.equal(gradeBlankInput(sampleBlank, '덩 샤오핑').isCorrect, true);
  assert.equal(gradeBlankInput(sampleBlank, '등소평').isCorrect, true);
  assert.equal(gradeBlankInput(sampleBlank, 'deng xiaoping').isCorrect, true);
  assert.equal(gradeBlankInput(sampleBlank, '마오쩌둥').isCorrect, false);
  assert.equal(gradeQuestion(sampleBlank, '덩샤오핑').isCorrect, true);

  // studyFormatter 무손실 토큰화(summary/fact/table/trap) 및 오답 키워드 단독 강조 검증
  for (const note of sampleData.studyNotes) {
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
