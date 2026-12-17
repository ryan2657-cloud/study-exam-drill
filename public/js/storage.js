export const STORAGE_KEY = 'exam-drill-app:state:v1';
export const CURRENT_SCHEMA_VERSION = 1;
export const DEFAULT_LEGACY_SUBJECT_ID = 'satellite-nav-2026';

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeStringIdList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of value) {
    let id = null;
    if (typeof entry === 'string') {
      id = entry.trim();
    } else if (isPlainObject(entry) && typeof entry.id === 'string') {
      id = entry.id.trim();
    }
    if (id && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function normalizeWrongCounts(value) {
  if (!isPlainObject(value)) return {};
  const result = {};
  for (const [k, v] of Object.entries(value)) {
    const cleanKey = typeof k === 'string' ? k.trim() : '';
    const count = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
    if (cleanKey && count > 0) {
      result[cleanKey] = count;
    }
  }
  return result;
}

export function createEmptySubjectProgress() {
  return {
    selectedChapterIds: null,
    wrongIds: [],
    wrongCounts: {},
    bookmarkIds: [],
    hintIds: [],
    completedConceptIds: [],
    completedNoteIds: [],
    updatedAt: null,
  };
}

export function createDefaultState() {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    selectedSubjectId: null,
    subjects: {},
    updatedAt: null,
  };
}

function normalizeSubjectProgress(rawProgress) {
  if (!isPlainObject(rawProgress)) {
    return createEmptySubjectProgress();
  }

  const rawSelectedChapters =
    rawProgress.selectedChapterIds ??
    rawProgress.selectedChapters ??
    rawProgress.chapters;

  const selectedChapterIds = Array.isArray(rawSelectedChapters)
    ? normalizeStringIdList(rawSelectedChapters)
    : null;

  const wrongIds = normalizeStringIdList(
    rawProgress.wrongIds ?? rawProgress.wrongQuestions ?? rawProgress.wrongs
  );
  const bookmarkIds = normalizeStringIdList(
    rawProgress.bookmarkIds ?? rawProgress.bookmarks ?? rawProgress.starredIds
  );
  const hintIds = normalizeStringIdList(
    rawProgress.hintIds ?? rawProgress.hints ?? rawProgress.hintQuestions
  );
  const completedConceptIds = normalizeStringIdList(
    rawProgress.completedConceptIds ?? rawProgress.completedIds ?? rawProgress.completedConcepts
  );
  const completedNoteIds = normalizeStringIdList(
    rawProgress.completedNoteIds ?? rawProgress.checkedNotes
  );
  const wrongCounts = normalizeWrongCounts(rawProgress.wrongCounts);

  return {
    selectedChapterIds,
    wrongIds,
    wrongCounts,
    bookmarkIds,
    hintIds,
    completedConceptIds,
    completedNoteIds,
    updatedAt: typeof rawProgress.updatedAt === 'string' ? rawProgress.updatedAt : null,
  };
}

/**
 * 구버전(v0 / 스키마 버전 누락 / 평탄 구조 / 손상 페이로드) 로컬 저장 데이터를
 * 현재 v1 다과목 스키마로 안전하게 정규화(폴백/마이그레이션)한다.
 */
export function normalizeStorageState(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createDefaultState();
    }
  }

  if (!isPlainObject(parsed)) {
    return createDefaultState();
  }

  const subjects = {};

  // 1) 현재 v1 다과목 구조 파싱
  if (isPlainObject(parsed.subjects)) {
    for (const [subjectId, rawProgress] of Object.entries(parsed.subjects)) {
      const cleanId = typeof subjectId === 'string' ? subjectId.trim() : '';
      if (!cleanId) continue;
      subjects[cleanId] = normalizeSubjectProgress(rawProgress);
    }
  }

  // 2) 구버전(v0) 평탄 구조 감지 및 마이그레이션
  const hasFlatLegacyFields =
    Array.isArray(parsed.wrongIds) ||
    Array.isArray(parsed.wrongQuestions) ||
    Array.isArray(parsed.bookmarkIds) ||
    Array.isArray(parsed.bookmarks) ||
    Array.isArray(parsed.hintIds) ||
    Array.isArray(parsed.hints) ||
    Array.isArray(parsed.completedConceptIds) ||
    Array.isArray(parsed.completedIds) ||
    Array.isArray(parsed.completedNoteIds) ||
    Array.isArray(parsed.selectedChapterIds) ||
    Array.isArray(parsed.selectedChapters) ||
    Array.isArray(parsed.items);

  const legacySubjectId =
    (typeof parsed.selectedSubjectId === 'string' && parsed.selectedSubjectId.trim()) ||
    (typeof parsed.subjectId === 'string' && parsed.subjectId.trim()) ||
    DEFAULT_LEGACY_SUBJECT_ID;

  if (hasFlatLegacyFields && !subjects[legacySubjectId]) {
    const legacyProgress = normalizeSubjectProgress(parsed);
    // 초기 템플릿 형태({ items: [{ id, text }] })가 남아 있는 경우 북마크로 안전 보존
    if (legacyProgress.bookmarkIds.length === 0 && Array.isArray(parsed.items)) {
      legacyProgress.bookmarkIds = normalizeStringIdList(parsed.items);
    }
    subjects[legacySubjectId] = legacyProgress;
  }

  const selectedSubjectId =
    (typeof parsed.selectedSubjectId === 'string' && parsed.selectedSubjectId.trim()) ||
    (typeof parsed.subjectId === 'string' && parsed.subjectId.trim()) ||
    (Object.keys(subjects)[0] ?? null);

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    selectedSubjectId,
    subjects,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
  };
}

function resolveStorageArea(storageArea) {
  if (storageArea && typeof storageArea.getItem === 'function') {
    return storageArea;
  }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadAppState(storageArea) {
  const area = resolveStorageArea(storageArea);
  if (!area) {
    return createDefaultState();
  }

  try {
    const raw = area.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultState();
    }
    return normalizeStorageState(raw);
  } catch {
    return createDefaultState();
  }
}

export function saveAppState(state, storageArea) {
  const normalized = normalizeStorageState(state);
  normalized.updatedAt = new Date().toISOString();

  const area = resolveStorageArea(storageArea);
  if (!area || typeof area.setItem !== 'function') {
    return normalized;
  }

  try {
    area.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // 저장 공간 초과 또는 프라이빗 모드 예외 시 앱 동작을 중단하지 않음
  }
  return normalized;
}

export function getSubjectProgress(state, subjectId) {
  const normalized = normalizeStorageState(state);
  if (!subjectId || typeof subjectId !== 'string') {
    return createEmptySubjectProgress();
  }
  return normalized.subjects[subjectId]
    ? { ...normalized.subjects[subjectId] }
    : createEmptySubjectProgress();
}

export function updateSubjectProgress(state, subjectId, updater) {
  const normalized = normalizeStorageState(state);
  if (!subjectId || typeof subjectId !== 'string') {
    return normalized;
  }

  const current = normalized.subjects[subjectId] ?? createEmptySubjectProgress();
  const nextRaw = typeof updater === 'function' ? updater({ ...current }) : { ...current, ...updater };
  const next = normalizeSubjectProgress(nextRaw);
  next.updatedAt = new Date().toISOString();

  return {
    ...normalized,
    selectedSubjectId: normalized.selectedSubjectId ?? subjectId,
    subjects: {
      ...normalized.subjects,
      [subjectId]: next,
    },
    updatedAt: next.updatedAt,
  };
}
