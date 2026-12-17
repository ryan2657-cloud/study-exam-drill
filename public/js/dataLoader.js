const DEFAULT_EXAM_CONFIG = Object.freeze({
  totalQuestions: 20,
  multiCorrectRatio: 0.6,
  singleNegativeRatio: 0.4,
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toFiniteNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function normalizeExamConfig(rawConfig) {
  const src = isPlainObject(rawConfig) ? rawConfig : {};
  const totalQuestions = Math.max(
    1,
    Math.floor(toFiniteNumber(src.totalQuestions, DEFAULT_EXAM_CONFIG.totalQuestions))
  );
  const multiCorrectRatio = Math.max(
    0,
    Math.min(1, toFiniteNumber(src.multiCorrectRatio, DEFAULT_EXAM_CONFIG.multiCorrectRatio))
  );
  const singleNegativeRatio = Math.max(
    0,
    Math.min(1, toFiniteNumber(src.singleNegativeRatio, DEFAULT_EXAM_CONFIG.singleNegativeRatio))
  );

  return {
    totalQuestions,
    multiCorrectRatio,
    singleNegativeRatio,
  };
}

export function normalizeSubjectsIndex(raw) {
  if (!isPlainObject(raw) || !Array.isArray(raw.subjects)) {
    throw new Error('Invalid subjects.json format: "subjects" array is required.');
  }

  const subjects = raw.subjects
    .filter((entry) => isPlainObject(entry) && typeof entry.id === 'string' && entry.id.trim())
    .map((entry) => ({
      id: entry.id.trim(),
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : entry.id.trim(),
      description: typeof entry.description === 'string' ? entry.description.trim() : '',
      dataPath:
        typeof entry.dataPath === 'string' && entry.dataPath.trim()
          ? entry.dataPath.trim()
          : `./data/${entry.id.trim()}.json`,
      examConfig: normalizeExamConfig(entry.examConfig),
    }));

  return {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    subjects,
  };
}

export function normalizeSubjectData(raw) {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid subject data: expected a JSON object.');
  }

  const chapters = Array.isArray(raw.chapters)
    ? raw.chapters
        .filter((ch) => isPlainObject(ch) && typeof ch.id === 'string' && ch.id.trim())
        .map((ch) => ({
          id: ch.id.trim(),
          code: typeof ch.code === 'string' ? ch.code.trim() : '',
          title: typeof ch.title === 'string' && ch.title.trim() ? ch.title.trim() : ch.id.trim(),
        }))
    : [];

  const studyNotes = Array.isArray(raw.studyNotes)
    ? raw.studyNotes
        .filter((note) => isPlainObject(note) && typeof note.id === 'string' && note.id.trim())
        .map((note) => ({
          id: note.id.trim(),
          chapterId: typeof note.chapterId === 'string' ? note.chapterId.trim() : '',
          title: typeof note.title === 'string' ? note.title.trim() : '',
          summary: typeof note.summary === 'string' ? note.summary.trim() : '',
          keyFacts: Array.isArray(note.keyFacts)
            ? note.keyFacts.filter((item) => typeof item === 'string' && item.trim())
            : [],
          comparisonTable:
            isPlainObject(note.comparisonTable) &&
            Array.isArray(note.comparisonTable.headers) &&
            Array.isArray(note.comparisonTable.rows)
              ? {
                  headers: note.comparisonTable.headers.map((header) => String(header ?? '')),
                  rows: note.comparisonTable.rows
                    .filter(Array.isArray)
                    .map((row) => row.map((cell) => String(cell ?? ''))),
                }
              : null,
          examTraps: Array.isArray(note.examTraps)
            ? note.examTraps.filter((item) => typeof item === 'string' && item.trim())
            : [],
          diagramId:
            typeof note.diagramId === 'string' && note.diagramId.trim()
              ? note.diagramId.trim()
              : null,
        }))
    : [];

  const blankQuestions = Array.isArray(raw.blankQuestions)
    ? raw.blankQuestions
        .filter((q) => isPlainObject(q) && typeof q.id === 'string' && q.id.trim())
        .map((q) => ({
          ...q,
          id: q.id.trim(),
          chapterId: typeof q.chapterId === 'string' ? q.chapterId.trim() : '',
          prompt: typeof q.prompt === 'string' ? q.prompt.trim() : '',
          answer: typeof q.answer === 'string' ? q.answer.trim() : '',
          aliases: Array.isArray(q.aliases)
            ? q.aliases.filter((a) => typeof a === 'string' && a.trim()).map((a) => a.trim())
            : [],
          choices: Array.isArray(q.choices) ? q.choices.filter(isPlainObject) : [],
          explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
          sourceHint: typeof q.sourceHint === 'string' ? q.sourceHint.trim() : '',
          priority: q.priority === 'high' ? 'high' : 'normal',
        }))
    : [];

  const essayQuestions = Array.isArray(raw.essayQuestions)
    ? raw.essayQuestions
        .filter((q) => isPlainObject(q) && typeof q.id === 'string' && q.id.trim())
        .map((q) => ({
          ...q,
          id: q.id.trim(),
          chapterId: typeof q.chapterId === 'string' ? q.chapterId.trim() : '',
          prompt: typeof q.prompt === 'string' ? q.prompt.trim() : '',
          modelAnswer: typeof q.modelAnswer === 'string' ? q.modelAnswer.trim() : '',
          keywords: Array.isArray(q.keywords)
            ? q.keywords.filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim())
            : [],
          explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
          sourceHint: typeof q.sourceHint === 'string' ? q.sourceHint.trim() : '',
          priority: q.priority === 'high' ? 'high' : 'normal',
        }))
    : [];

  const formulaBlocks = Array.isArray(raw.formulaBlocks)
    ? raw.formulaBlocks
        .filter((q) => isPlainObject(q) && typeof q.id === 'string' && q.id.trim())
        .map((q) => ({
          id: q.id.trim(),
          chapterId: typeof q.chapterId === 'string' ? q.chapterId.trim() : '',
          title: typeof q.title === 'string' ? q.title.trim() : '',
          prompt: typeof q.prompt === 'string' ? q.prompt.trim() : '',
          prefix: typeof q.prefix === 'string' ? q.prefix.trim() : '',
          answerBlocks: Array.isArray(q.answerBlocks)
            ? q.answerBlocks.filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim())
            : [],
          distractors: Array.isArray(q.distractors)
            ? q.distractors.filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim())
            : [],
          joiner: typeof q.joiner === 'string' ? q.joiner : ' ',
          explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
          sourceHint: typeof q.sourceHint === 'string' ? q.sourceHint.trim() : '',
          priority: q.priority === 'high' ? 'high' : 'normal',
        }))
    : [];

  return {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    subjectId: typeof raw.subjectId === 'string' ? raw.subjectId.trim() : '',
    title: typeof raw.title === 'string' ? raw.title.trim() : '',
    chapters,
    diagrams: Array.isArray(raw.diagrams) ? raw.diagrams.filter(isPlainObject) : [],
    studyNotes,
    conceptQuestions: Array.isArray(raw.conceptQuestions) ? raw.conceptQuestions.filter(isPlainObject) : [],
    examQuestions: Array.isArray(raw.examQuestions) ? raw.examQuestions.filter(isPlainObject) : [],
    blankQuestions,
    essayQuestions,
    formulaBlocks,
  };
}

export async function loadSubjects(subjectsUrl = './data/subjects.json', fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch API is not available in this environment.');
  }

  const response = await fetchImpl(subjectsUrl, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Failed to load subjects index (${response.status}): ${subjectsUrl}`);
  }

  const raw = await response.json();
  return normalizeSubjectsIndex(raw);
}

export async function loadSubjectData(dataPath, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch API is not available in this environment.');
  }
  if (typeof dataPath !== 'string' || !dataPath.trim()) {
    throw new Error('Invalid subject dataPath.');
  }

  const response = await fetchImpl(dataPath, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Failed to load subject data (${response.status}): ${dataPath}`);
  }

  const raw = await response.json();
  return normalizeSubjectData(raw);
}
