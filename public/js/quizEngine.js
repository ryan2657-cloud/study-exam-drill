const DEFAULT_EXAM_CONFIG = Object.freeze({
  totalQuestions: 20,
  multiCorrectRatio: 0.6,
  singleNegativeRatio: 0.4,
});

/**
 * Fisher-Yates 셔플 순수 함수 (원본 배열 불변).
 */
export function shuffleArray(items, rng = Math.random) {
  if (!Array.isArray(items)) return [];
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const raw = typeof rng === 'function' ? rng() : Math.random();
    const bounded = Math.max(0, Math.min(0.999999999999, Number.isFinite(raw) ? raw : 0));
    const j = Math.floor(bounded * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 문항의 선지 순서를 무작위로 섞은 새 문항 객체를 반환한다.
 */
export function shuffleQuestionChoices(question, rng = Math.random) {
  if (!question || typeof question !== 'object') return question;
  if (!Array.isArray(question.choices)) return { ...question };
  return {
    ...question,
    choices: shuffleArray(question.choices, rng).map((choice) => ({ ...choice })),
  };
}

/**
 * 선택된 단원 ID 목록에 해당하는 문항만 필터링한다.
 */
export function filterQuestionsByChapters(questions, selectedChapterIds) {
  if (!Array.isArray(questions)) return [];
  if (!Array.isArray(selectedChapterIds)) return questions.slice();
  const allowed = new Set(selectedChapterIds);
  return questions.filter((q) => q && typeof q.chapterId === 'string' && allowed.has(q.chapterId));
}

/**
 * 과목별 examConfig 비율(기본 복수정답 60% / 단일부정 40%)에 맞춰
 * 무작위 시험지를 생성하고 각 문항의 선지를 셔플한다.
 * 보유 문항이 목표 수량보다 적으면 가능한 최대 수량으로 비율을 근사해 추출한다.
 */
export function buildExamPaper(examQuestions, examConfig = DEFAULT_EXAM_CONFIG, rng = Math.random) {
  const pool = Array.isArray(examQuestions) ? examQuestions : [];
  if (pool.length === 0) return [];

  const targetTotal = Math.max(
    1,
    Math.floor(
      typeof examConfig?.totalQuestions === 'number' && Number.isFinite(examConfig.totalQuestions)
        ? examConfig.totalQuestions
        : DEFAULT_EXAM_CONFIG.totalQuestions
    )
  );
  const multiRatio =
    typeof examConfig?.multiCorrectRatio === 'number' && Number.isFinite(examConfig.multiCorrectRatio)
      ? Math.max(0, Math.min(1, examConfig.multiCorrectRatio))
      : DEFAULT_EXAM_CONFIG.multiCorrectRatio;

  const multiPool = shuffleArray(
    pool.filter((q) => q && q.type === 'multi_correct'),
    rng
  );
  const singlePool = shuffleArray(
    pool.filter((q) => q && q.type === 'single_negative'),
    rng
  );

  const maxAvailable = multiPool.length + singlePool.length;
  if (maxAvailable === 0) return [];

  const finalTotal = Math.min(targetTotal, maxAvailable);
  const idealMulti = Math.round(finalTotal * multiRatio);
  const idealSingle = finalTotal - idealMulti;

  let multiCount = Math.min(multiPool.length, idealMulti);
  let singleCount = Math.min(singlePool.length, idealSingle);

  // 한쪽 유형이 부족하면 남은 슬롯을 다른 유형으로 보충
  let remaining = finalTotal - (multiCount + singleCount);
  if (remaining > 0 && multiCount < multiPool.length) {
    const addMulti = Math.min(remaining, multiPool.length - multiCount);
    multiCount += addMulti;
    remaining -= addMulti;
  }
  if (remaining > 0 && singleCount < singlePool.length) {
    const addSingle = Math.min(remaining, singlePool.length - singleCount);
    singleCount += addSingle;
  }

  const picked = [
    ...multiPool.slice(0, multiCount),
    ...singlePool.slice(0, singleCount),
  ];

  return shuffleArray(picked, rng).map((question) => shuffleQuestionChoices(question, rng));
}

function normalizeSelectionArray(selected) {
  if (Array.isArray(selected)) {
    return Array.from(new Set(selected.filter((id) => typeof id === 'string' && id.trim())));
  }
  if (typeof selected === 'string' && selected.trim()) {
    return [selected.trim()];
  }
  return [];
}

/**
 * 빈칸 직접 입력 채점을 위한 문자열 정규화 (소문자화 + 공백·괄호·구두점 제거).
 */
export function normalizeBlankAnswer(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s()[\]{}<>·ㆍ\-_.,'"`~!?/\\:;]+/g, '')
    .trim();
}

/**
 * 빈칸 직접 입력 문항 채점 순수 함수.
 */
export function gradeBlankInput(question, userInput) {
  if (!question || typeof question !== 'object') {
    throw new Error('Invalid question object.');
  }
  const rawInput = String(Array.isArray(userInput) ? userInput[0] ?? '' : userInput ?? '').trim();
  const normalizedInput = normalizeBlankAnswer(rawInput);
  const candidates = [question.answer, ...(Array.isArray(question.aliases) ? question.aliases : [])]
    .filter((item) => typeof item === 'string' && item.trim())
    .map((item) => item.trim());

  const isCorrect =
    Boolean(normalizedInput) &&
    candidates.some((candidate) => normalizeBlankAnswer(candidate) === normalizedInput);

  return {
    questionId: question.id ?? '',
    type: 'blank_input',
    isCorrect,
    userInput: rawInput,
    expectedAnswer: typeof question.answer === 'string' ? question.answer.trim() : '',
    acceptedAnswers: candidates,
    selectedChoiceIds: rawInput ? [rawInput] : [],
    correctChoiceIds: candidates.slice(0, 1),
    choiceReviews: [],
  };
}

/**
 * 단일 문항 채점 순수 함수.
 * - multi_correct: 모든 정답 선지를 정확히 일치하게 선택해야 정답 (부분 점수 없음)
 * - single_negative / single_choice / blank_choice: 정답 선지 1개를 정확히 선택해야 정답
 * - blank_input: answer 및 aliases 기준 정규화 일치 여부 채점
 * - ox: 'O' 또는 'X' 일치 여부 채점
 */
export function gradeQuestion(question, selectedInput) {
  if (!question || typeof question !== 'object') {
    throw new Error('Invalid question object.');
  }

  if (question.type === 'blank_input') {
    return gradeBlankInput(question, selectedInput);
  }

  if (question.type === 'ox') {
    const expected = String(question.answer ?? '').trim().toUpperCase();
    const actual = String(Array.isArray(selectedInput) ? selectedInput[0] ?? '' : selectedInput ?? '')
      .trim()
      .toUpperCase();
    return {
      questionId: question.id ?? '',
      type: 'ox',
      isCorrect: Boolean(expected) && actual === expected,
      selectedChoiceIds: actual ? [actual] : [],
      correctChoiceIds: expected ? [expected] : [],
      choiceReviews: [],
    };
  }

  const choices = Array.isArray(question.choices) ? question.choices : [];
  const selectedIds = normalizeSelectionArray(selectedInput);
  const selectedSet = new Set(selectedIds);

  const correctChoiceIds = choices
    .filter((choice) => choice && choice.isCorrect === true && typeof choice.id === 'string')
    .map((choice) => choice.id);
  const correctSet = new Set(correctChoiceIds);

  let isCorrect = false;
  if (question.type === 'multi_correct') {
    isCorrect =
      correctSet.size > 0 &&
      selectedSet.size === correctSet.size &&
      correctChoiceIds.every((id) => selectedSet.has(id));
  } else {
    isCorrect =
      correctSet.size === 1 &&
      selectedSet.size === 1 &&
      correctSet.has(selectedIds[0]);
  }

  const choiceReviews = choices.map((choice) => ({
    id: choice.id,
    text: choice.text ?? '',
    isCorrect: Boolean(choice.isCorrect),
    isSelected: selectedSet.has(choice.id),
    rationale: typeof choice.rationale === 'string' ? choice.rationale : '',
    trapTag: typeof choice.trapTag === 'string' ? choice.trapTag : '',
    patternSignal:
      choice.patternSignal === 'likely_true' || choice.patternSignal === 'likely_false'
        ? choice.patternSignal
        : null,
    patternHint: typeof choice.patternHint === 'string' ? choice.patternHint : '',
  }));

  return {
    questionId: question.id ?? '',
    type: question.type ?? 'single_choice',
    isCorrect,
    selectedChoiceIds: selectedIds,
    correctChoiceIds,
    choiceReviews,
  };
}

/**
 * 시험지 전체 채점 순수 함수.
 */
export function gradeExamPaper(questions, answersByQuestionId = {}) {
  const list = Array.isArray(questions) ? questions : [];
  const answerMap = answersByQuestionId && typeof answersByQuestionId === 'object' ? answersByQuestionId : {};

  const results = list.map((question) => gradeQuestion(question, answerMap[question.id]));
  const correctCount = results.filter((r) => r.isCorrect).length;
  const total = results.length;
  const wrongIds = results.filter((r) => !r.isCorrect && r.questionId).map((r) => r.questionId);
  const scorePercent = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  return {
    total,
    correctCount,
    wrongCount: total - correctCount,
    scorePercent,
    wrongIds,
    results,
  };
}
