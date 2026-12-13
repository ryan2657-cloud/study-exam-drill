import { loadSubjectData, loadSubjects } from './dataLoader.js?v=20261206-10';
import {
  buildExamPaper,
  filterQuestionsByChapters,
  gradeExamPaper,
  gradeQuestion,
  shuffleArray,
  shuffleQuestionChoices,
} from './quizEngine.js?v=20261206-10';
import {
  getSubjectProgress,
  loadAppState,
  saveAppState,
  updateSubjectProgress,
} from './storage.js?v=20261206-10';
import {
  buildFormattedFactFragment,
  buildFormattedFragment,
  buildPatternClueFragment,
  buildPatternHighlightedFragment,
  createFormattedTrapElement,
  detectPatternSignal,
} from './studyFormatter.js?v=20261206-10';

const THEME_STORAGE_KEY = 'exam-drill-app:theme';

const ui = {
  subjectSelect: document.getElementById('subject-select'),
  subjectDescription: document.getElementById('subject-description'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  globalSearchInput: document.getElementById('global-search-input'),
  globalSearchClearBtn: document.getElementById('global-search-clear-btn'),
  globalSearchResults: document.getElementById('global-search-results'),
  chapterList: document.getElementById('chapter-filter-list'),
  selectAllBtn: document.getElementById('select-all-btn'),
  clearAllBtn: document.getElementById('clear-all-btn'),
  statChapters: document.getElementById('stat-chapters'),
  statConcepts: document.getElementById('stat-concepts'),
  statExams: document.getElementById('stat-exams'),
  statSaved: document.getElementById('stat-saved'),
  examConfigNote: document.getElementById('exam-config-note'),
  statusBanner: document.getElementById('status-banner'),
  modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
  reviewBadge: document.getElementById('review-badge'),
  stagePanels: {
    notes: document.getElementById('stage-notes'),
    concept: document.getElementById('stage-concept'),
    exam: document.getElementById('stage-exam'),
    review: document.getElementById('stage-review'),
    pattern: document.getElementById('stage-pattern'),
  },
  notesViewBtns: Array.from(document.querySelectorAll('[data-notes-view]')),
  notesExpandAllBtn: document.getElementById('notes-expand-all-btn'),
  notesCollapseAllBtn: document.getElementById('notes-collapse-all-btn'),
  notesBody: document.getElementById('notes-body'),
  conceptFilterBtns: Array.from(document.querySelectorAll('[data-concept-filter]')),
  conceptUnmasteredBtn: document.getElementById('concept-unmastered-btn'),
  conceptShuffleBtn: document.getElementById('concept-shuffle-btn'),
  conceptBody: document.getElementById('concept-body'),
  examModeBtns: Array.from(document.querySelectorAll('[data-exam-mode]')),
  toggleMultiCountBtn: document.getElementById('toggle-multi-count-btn'),
  newExamBtn: document.getElementById('new-exam-btn'),
  examBody: document.getElementById('exam-body'),
  reviewFilterBtns: Array.from(document.querySelectorAll('[data-review-filter]')),
  reviewViewBtns: Array.from(document.querySelectorAll('[data-review-view]')),
  reviewChapterSelect: document.getElementById('review-chapter-select'),
  reviewClearBtn: document.getElementById('review-clear-btn'),
  reviewWrongCount: document.getElementById('review-wrong-count'),
  reviewBookmarkCount: document.getElementById('review-bookmark-count'),
  reviewHintCount: document.getElementById('review-hint-count'),
  reviewBody: document.getElementById('review-body'),
  patternBody: document.getElementById('pattern-body'),
  patternFilterBtns: Array.from(document.querySelectorAll('[data-pattern-filter]')),
  patternShuffleBtn: document.getElementById('pattern-shuffle-btn'),
  patternResetBtn: document.getElementById('pattern-reset-btn'),
  noteModal: document.getElementById('note-modal'),
  noteModalTitle: document.getElementById('note-modal-title'),
  noteModalBody: document.getElementById('note-modal-body'),
  noteModalClose: document.getElementById('note-modal-close'),
};

let appState = loadAppState();
let subjectsIndex = [];
let currentSubjectMeta = null;
let currentSubjectData = null;

// UI 세션 상태
let activeMode = 'notes';
let notesViewMode = 'full'; // 'full' | 'traps'
let conceptFilter = 'all';
let conceptUnmasteredOnly = false;
let conceptShuffled = false;
let conceptDeck = [];
let conceptIndex = 0;
let conceptCurrentResult = null;

let examMode = 'instant'; // 'instant' (한 문제씩 바로 채점) | 'batch' (20문항 일괄 모의고사)
let examInstantDeck = [];
let examInstantIndex = 0;
let examInstantAnswers = {};
let examInstantResults = {};

let examPaper = [];
let examAnswers = {};
let examResult = null;
let showMultiCountHint = false;

let reviewFilter = 'wrong';
let reviewViewMode = 'single'; // 'single' | 'list'
let reviewChapterFilter = 'all';
let reviewIndex = 0;
let reviewSessions = {}; // { [questionId]: { question, selected: string[], result: object | null } }

// ⚡ 패턴 스피드 찍기 세션 상태
let patternFilter = 'all'; // 'all' | 'likely_false' | 'likely_true'
let patternDeck = [];
let patternIndex = 0;
let patternAnswered = null; // { pickedSignal, isCorrect }
let patternStats = { solved: 0, correct: 0, streak: 0, bestStreak: 0 };

// 문항별 비차단 개념/힌트 사이드 패널 상태: { [paneKey]: { showAll: boolean, title: string } }
let openInlineNotes = {};

function loadSavedTheme() {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  if (ui.themeToggleBtn) {
    ui.themeToggleBtn.textContent = normalized === 'dark' ? '☀️ 라이트 모드' : '🌙 다크 모드';
    ui.themeToggleBtn.setAttribute('aria-pressed', String(normalized === 'dark'));
  }
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // ignore storage errors
  }
}

function showError(message) {
  if (!ui.statusBanner) return;
  ui.statusBanner.textContent = message;
  ui.statusBanner.hidden = false;
}

function clearError() {
  if (!ui.statusBanner) return;
  ui.statusBanner.textContent = '';
  ui.statusBanner.hidden = true;
}

function getChapterLabel(chapterId) {
  if (!currentSubjectData) return chapterId;
  const found = currentSubjectData.chapters.find((ch) => ch.id === chapterId);
  if (!found) return chapterId;
  return found.code ? `${found.code} · ${found.title}` : found.title;
}

function getChapterDiagrams(chapterId) {
  if (!currentSubjectData) return [];
  return currentSubjectData.diagrams.filter((d) => d.chapterId === chapterId);
}

function getDiagramById(diagramId) {
  if (!currentSubjectData || !diagramId) return null;
  return currentSubjectData.diagrams.find((d) => d.id === diagramId) || null;
}

function getChapterStudyNotes(chapterId) {
  if (!currentSubjectData || !Array.isArray(currentSubjectData.studyNotes)) return [];
  return currentSubjectData.studyNotes.filter((note) => note.chapterId === chapterId);
}

function getStudyNoteById(noteId) {
  if (!currentSubjectData || !Array.isArray(currentSubjectData.studyNotes) || !noteId) return null;
  return currentSubjectData.studyNotes.find((note) => note.id === noteId) || null;
}

function getQuestionTypeLabel(questionOrType, { showCount = false } = {}) {
  const type = typeof questionOrType === 'string' ? questionOrType : questionOrType?.type;
  switch (type) {
    case 'ox':
      return 'O/X 퀴즈';
    case 'single_choice':
      return '개념 4지선다';
    case 'multi_correct': {
      if (showCount && Array.isArray(questionOrType?.choices)) {
        const correctCount = questionOrType.choices.filter((c) => c && c.isCorrect === true).length;
        if (correctCount > 0) return `복수정답형 (정답 ${correctCount}개)`;
      }
      return '복수정답형';
    }
    case 'single_negative':
      return '단일부정형 (정답 1개)';
    default:
      return type || '문항';
  }
}

function resolveSelectedChapterIds(subjectData, progress) {
  const validChapterIds = subjectData.chapters.map((ch) => ch.id);
  if (!Array.isArray(progress.selectedChapterIds)) {
    return validChapterIds;
  }
  const validSet = new Set(validChapterIds);
  const matched = progress.selectedChapterIds.filter((id) => validSet.has(id));
  if (matched.length === 0 && progress.selectedChapterIds.length > 0) {
    return validChapterIds;
  }
  return matched;
}

function getCurrentProgress() {
  if (!currentSubjectMeta) {
    return {
      selectedChapterIds: [],
      wrongIds: [],
      bookmarkIds: [],
      hintIds: [],
      completedConceptIds: [],
      completedNoteIds: [],
    };
  }
  return getSubjectProgress(appState, currentSubjectMeta.id);
}

function mutateCurrentProgress(updater) {
  if (!currentSubjectMeta) return;
  appState = updateSubjectProgress(appState, currentSubjectMeta.id, updater);
  appState = saveAppState(appState);
  renderSummary();
  updateReviewCounts();
}

function addWrongIds(ids) {
  const list = Array.isArray(ids) ? ids : [ids];
  if (list.length === 0) return;
  mutateCurrentProgress((prev) => ({
    ...prev,
    wrongIds: Array.from(new Set([...prev.wrongIds, ...list])),
  }));
}

function removeWrongId(questionId) {
  mutateCurrentProgress((prev) => ({
    ...prev,
    wrongIds: prev.wrongIds.filter((id) => id !== questionId),
  }));
}

function addHintId(questionId) {
  if (!questionId) return;
  mutateCurrentProgress((prev) => ({
    ...prev,
    hintIds: Array.from(new Set([...(prev.hintIds || []), questionId])),
  }));
}

function removeHintId(questionId) {
  mutateCurrentProgress((prev) => ({
    ...prev,
    hintIds: (prev.hintIds || []).filter((id) => id !== questionId),
  }));
}

function markConceptCompleted(questionId) {
  mutateCurrentProgress((prev) => ({
    ...prev,
    completedConceptIds: Array.from(new Set([...prev.completedConceptIds, questionId])),
  }));
}

function toggleNoteCompleted(noteId) {
  if (!noteId) return;
  mutateCurrentProgress((prev) => {
    const list = prev.completedNoteIds || [];
    const exists = list.includes(noteId);
    return {
      ...prev,
      completedNoteIds: exists ? list.filter((id) => id !== noteId) : [...list, noteId],
    };
  });
}

function toggleBookmark(questionId) {
  mutateCurrentProgress((prev) => {
    const exists = prev.bookmarkIds.includes(questionId);
    return {
      ...prev,
      bookmarkIds: exists
        ? prev.bookmarkIds.filter((id) => id !== questionId)
        : [...prev.bookmarkIds, questionId],
    };
  });
}

function createStudyNoteCardElement(note, { showCheck = false, onAfterCheck = null } = {}) {
  const card = document.createElement('article');
  card.className = 'note-card';
  card.dataset.noteId = note.id;

  const progress = getCurrentProgress();
  const isChecked = (progress.completedNoteIds || []).includes(note.id);
  if (showCheck && isChecked) {
    card.classList.add('is-checked');
  }

  if (showCheck) {
    const top = document.createElement('div');
    top.className = 'note-card-top';

    const title = document.createElement('h3');
    title.className = 'note-title';
    title.textContent = note.title || '핵심 개념';

    const checkLabel = document.createElement('label');
    checkLabel.className = 'note-check-label';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = isChecked;
    cb.addEventListener('change', () => {
      toggleNoteCompleted(note.id);
      if (typeof onAfterCheck === 'function') onAfterCheck();
    });
    const cbText = document.createElement('span');
    cbText.textContent = isChecked ? '암기 완료' : '암기 체크';
    checkLabel.appendChild(cb);
    checkLabel.appendChild(cbText);

    top.appendChild(title);
    top.appendChild(checkLabel);
    card.appendChild(top);
  } else {
    const title = document.createElement('h3');
    title.className = 'note-title';
    title.textContent = note.title || '핵심 개념';
    card.appendChild(title);
  }

  if (note.summary) {
    const summary = document.createElement('p');
    summary.className = 'note-summary';
    summary.appendChild(buildFormattedFragment(note.summary, 'summary'));
    card.appendChild(summary);
  }

  if (Array.isArray(note.keyFacts) && note.keyFacts.length > 0) {
    const factsWrap = document.createElement('div');
    const label = document.createElement('p');
    label.className = 'note-section-label';
    label.textContent = '필수 암기 포인트';
    factsWrap.appendChild(label);

    const list = document.createElement('ul');
    list.className = 'note-facts';
    for (const fact of note.keyFacts) {
      const li = document.createElement('li');
      li.className = 'fact-row';

      const bodyEl = document.createElement('div');
      bodyEl.className = 'fact-body';
      bodyEl.appendChild(buildFormattedFactFragment(fact));
      li.appendChild(bodyEl);

      list.appendChild(li);
    }
    factsWrap.appendChild(list);
    card.appendChild(factsWrap);
  }

  if (
    note.comparisonTable &&
    Array.isArray(note.comparisonTable.headers) &&
    Array.isArray(note.comparisonTable.rows) &&
    note.comparisonTable.headers.length > 0
  ) {
    const tableSection = document.createElement('div');
    const tableLabel = document.createElement('p');
    tableLabel.className = 'note-section-label';
    tableLabel.textContent = '핵심 비교표';
    tableSection.appendChild(tableLabel);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'note-table-wrap';

    const table = document.createElement('table');
    table.className = 'note-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const headerText of note.comparisonTable.headers) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = headerText;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const row of note.comparisonTable.rows) {
      const tr = document.createElement('tr');
      row.forEach((cellText, cellIdx) => {
        const td = document.createElement('td');
        if (cellIdx === 0) {
          td.textContent = cellText;
        } else {
          td.appendChild(buildFormattedFragment(cellText, 'table'));
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    tableSection.appendChild(tableWrap);
    card.appendChild(tableSection);
  }

  if (Array.isArray(note.examTraps) && note.examTraps.length > 0) {
    const callout = document.createElement('div');
    callout.className = 'note-traps-callout';

    const calloutTitle = document.createElement('p');
    calloutTitle.className = 'note-traps-title';
    calloutTitle.textContent = '시험 출제 함정 주의';
    callout.appendChild(calloutTitle);

    const trapList = document.createElement('ul');
    trapList.className = 'note-traps-list';
    for (const trap of note.examTraps) {
      trapList.appendChild(createFormattedTrapElement(trap));
    }
    callout.appendChild(trapList);
    card.appendChild(callout);
  }

  return card;
}

function openChapterNotesModal(chapterId, { focusNoteId = null, customTitle = null } = {}) {
  const chapterNotes = getChapterStudyNotes(chapterId);
  const focusedNote = focusNoteId ? getStudyNoteById(focusNoteId) : null;
  const displayNotes = focusedNote ? [focusedNote] : chapterNotes;
  if (!ui.noteModal || displayNotes.length === 0) return;

  ui.noteModalTitle.textContent =
    customTitle ||
    (focusedNote
      ? `관련 개념 · ${getChapterLabel(chapterId)}`
      : `${getChapterLabel(chapterId)} 핵심 개념 요약`);
  ui.noteModalBody.innerHTML = '';

  const list = document.createElement('div');
  list.className = 'note-chapter-list';
  for (const note of displayNotes) {
    list.appendChild(createStudyNoteCardElement(note));
  }
  ui.noteModalBody.appendChild(list);

  if (focusedNote && chapterNotes.length > 1) {
    const footer = document.createElement('div');
    footer.className = 'note-modal-footer';
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'btn btn-ghost';
    allBtn.textContent = `이 단원 전체 개념 보기 (${chapterNotes.length}주제)`;
    allBtn.addEventListener('click', () => {
      openChapterNotesModal(chapterId, { focusNoteId: null });
    });
    footer.appendChild(allBtn);
    ui.noteModalBody.appendChild(footer);
  }

  if (typeof ui.noteModal.showModal === 'function') {
    ui.noteModal.showModal();
  } else {
    ui.noteModal.setAttribute('open', 'open');
  }
}

function createInlineNotePane({ paneKey, chapterId, focusNoteId, onRefresh }) {
  const state = openInlineNotes[paneKey];
  if (!state) return null;

  const chapterNotes = getChapterStudyNotes(chapterId);
  const focusedNote = focusNoteId ? getStudyNoteById(focusNoteId) : null;
  const displayNotes = !state.showAll && focusedNote ? [focusedNote] : chapterNotes;
  if (displayNotes.length === 0) return null;

  const pane = document.createElement('aside');
  pane.className = 'inline-note-pane';
  pane.setAttribute('aria-label', state.title || '관련 핵심 개념');

  const header = document.createElement('div');
  header.className = 'inline-note-pane-header';

  const title = document.createElement('p');
  title.className = 'inline-note-pane-title';
  title.textContent = state.title || `관련 개념 · ${getChapterLabel(chapterId)}`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-ghost';
  closeBtn.textContent = '닫기';
  closeBtn.addEventListener('click', () => {
    delete openInlineNotes[paneKey];
    if (typeof onRefresh === 'function') onRefresh();
  });

  header.appendChild(title);
  header.appendChild(closeBtn);
  pane.appendChild(header);

  const body = document.createElement('div');
  body.className = 'inline-note-pane-body';

  for (const note of displayNotes) {
    body.appendChild(createStudyNoteCardElement(note, { showCheck: false }));
  }

  if (focusedNote && chapterNotes.length > 1) {
    const toggleAllBtn = document.createElement('button');
    toggleAllBtn.type = 'button';
    toggleAllBtn.className = 'btn btn-ghost';
    toggleAllBtn.textContent = state.showAll
      ? '이 문제 핵심 주제만 보기'
      : `이 단원 전체 개념 보기 (${chapterNotes.length}주제)`;
    toggleAllBtn.addEventListener('click', () => {
      openInlineNotes[paneKey] = {
        ...state,
        showAll: !state.showAll,
      };
      if (typeof onRefresh === 'function') onRefresh();
    });
    body.appendChild(toggleAllBtn);
  }

  pane.appendChild(body);
  return pane;
}

function createNoteQuickButton(chapterId, focusNoteId = null, paneKey = null, onRefresh = null) {
  const notes = getChapterStudyNotes(chapterId);
  if (notes.length === 0 && !getStudyNoteById(focusNoteId)) return null;
  const isOpen = paneKey ? Boolean(openInlineNotes[paneKey]) : false;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-secondary';
  btn.textContent = isOpen ? '관련 개념 닫기' : '관련 개념 보기';
  btn.addEventListener('click', () => {
    if (paneKey) {
      if (openInlineNotes[paneKey]) {
        delete openInlineNotes[paneKey];
      } else {
        openInlineNotes[paneKey] = {
          showAll: false,
          title: `관련 개념 · ${getChapterLabel(chapterId)}`,
        };
      }
      if (typeof onRefresh === 'function') onRefresh();
    } else {
      openChapterNotesModal(chapterId, { focusNoteId });
    }
  });
  return btn;
}

function createExamHintButton(question, paneKey, onAfterUse) {
  const hasConcept =
    Boolean(getStudyNoteById(question.noteId)) || getChapterStudyNotes(question.chapterId).length > 0;
  if (!hasConcept) return null;

  const progress = getCurrentProgress();
  const isUsed = (progress.hintIds || []).includes(question.id);
  const isOpen = paneKey ? Boolean(openInlineNotes[paneKey]) : false;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `hint-btn${isUsed ? ' is-used' : ''}`;
  btn.textContent = isOpen ? '💡 힌트 닫기' : isUsed ? '💡 힌트 사용됨' : '💡 힌트';
  btn.addEventListener('click', () => {
    if (paneKey && openInlineNotes[paneKey]) {
      delete openInlineNotes[paneKey];
    } else {
      addHintId(question.id);
      if (paneKey) {
        openInlineNotes[paneKey] = {
          showAll: false,
          title: `💡 힌트 · ${getChapterLabel(question.chapterId)}`,
        };
      }
    }
    if (typeof onAfterUse === 'function') onAfterUse();
  });
  return btn;
}

function createBookmarkButton(questionId, onAfterToggle) {
  const progress = getCurrentProgress();
  const isBookmarked = progress.bookmarkIds.includes(questionId);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `bookmark-btn${isBookmarked ? ' is-active' : ''}`;
  btn.setAttribute('aria-pressed', String(isBookmarked));
  btn.textContent = isBookmarked ? '★ 북마크됨' : '☆ 북마크';
  btn.addEventListener('click', () => {
    toggleBookmark(questionId);
    if (typeof onAfterToggle === 'function') onAfterToggle();
  });
  return btn;
}

function createDiagramQuickButton() {
  return null;
}

function renderChoiceReviews(choiceReviews, questionType = 'multi_correct') {
  const wrap = document.createElement('div');
  wrap.className = 'rationale-list';
  const isSingleNegative = questionType === 'single_negative';

  choiceReviews.forEach((choice, idx) => {
    const item = document.createElement('div');
    item.className = `rationale-item ${
      choice.isCorrect ? 'is-correct-choice' : 'is-wrong-choice'
    }`;

    const header = document.createElement('div');
    header.className = 'rationale-header';

    const num = document.createElement('span');
    num.className = 'rationale-choice-text';
    num.appendChild(document.createTextNode(`${idx + 1}. `));
    num.appendChild(buildPatternHighlightedFragment(choice.text || ''));
    header.appendChild(num);

    const truthBadge = document.createElement('span');
    truthBadge.className = `badge ${choice.isCorrect ? 'badge-success' : ''}`;
    truthBadge.textContent = choice.isCorrect ? '정답 선지' : '오답 선지';
    header.appendChild(truthBadge);

    if (choice.isSelected) {
      const pickedBadge = document.createElement('span');
      pickedBadge.className = 'badge badge-primary';
      pickedBadge.textContent = '내 선택';
      header.appendChild(pickedBadge);
    }

    const autoDetected = detectPatternSignal(choice.text || '');
    const signal = choice.patternSignal || autoDetected.signal;
    const hintText = choice.patternHint || autoDetected.defaultHint;

    if (signal === 'likely_true') {
      const patBadge = document.createElement('span');
      patBadge.className = 'badge badge-pattern-true';
      patBadge.textContent = isSingleNegative
        ? '🔵 참 패턴 (오답 소거 대상)'
        : '🔵 참 패턴 (정답 가능성↑)';
      header.appendChild(patBadge);
    } else if (signal === 'likely_false') {
      const patBadge = document.createElement('span');
      patBadge.className = 'badge badge-pattern-false';
      patBadge.textContent = isSingleNegative
        ? '🔴 거짓 패턴 (정답 가능성↑)'
        : '🔴 거짓 패턴 (오답 가능성↑)';
      header.appendChild(patBadge);
    }

    if (choice.trapTag) {
      const trapBadge = document.createElement('span');
      trapBadge.className = 'badge badge-warning';
      trapBadge.textContent = `함정: ${choice.trapTag}`;
      header.appendChild(trapBadge);
    }

    const rationale = document.createElement('p');
    rationale.className = 'feedback-text';
    rationale.textContent = choice.rationale || '해설 없음';

    item.appendChild(header);
    item.appendChild(rationale);

    if (hintText) {
      const hintLine = document.createElement('p');
      hintLine.className = `pattern-hint-line ${
        signal === 'likely_false' ? 'is-pattern-false' : 'is-pattern-true'
      }`;
      hintLine.textContent = hintText;
      item.appendChild(hintLine);
    }

    wrap.appendChild(item);
  });

  return wrap;
}

// =========================================================
// Header, Filter, Summary
// =========================================================
function renderSubjectDropdown() {
  ui.subjectSelect.innerHTML = '';
  for (const subject of subjectsIndex) {
    const option = document.createElement('option');
    option.value = subject.id;
    option.textContent = subject.title;
    option.selected = currentSubjectMeta?.id === subject.id;
    ui.subjectSelect.appendChild(option);
  }
  ui.subjectSelect.disabled = subjectsIndex.length === 0;
}

function renderChapterFilter() {
  if (!currentSubjectData || !currentSubjectMeta) return;

  const progress = getCurrentProgress();
  const selectedIds = resolveSelectedChapterIds(currentSubjectData, progress);
  const selectedSet = new Set(selectedIds);

  ui.chapterList.innerHTML = '';

  if (currentSubjectData.chapters.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = '등록된 단원이 없습니다.';
    ui.chapterList.appendChild(empty);
    return;
  }

  for (const chapter of currentSubjectData.chapters) {
    const noteCount = (currentSubjectData.studyNotes || []).filter(
      (n) => n.chapterId === chapter.id
    ).length;
    const conceptCount = currentSubjectData.conceptQuestions.filter(
      (q) => q.chapterId === chapter.id
    ).length;
    const examCount = currentSubjectData.examQuestions.filter(
      (q) => q.chapterId === chapter.id
    ).length;

    const label = document.createElement('label');
    label.className = 'chapter-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = chapter.id;
    checkbox.checked = selectedSet.has(chapter.id);
    checkbox.addEventListener('change', () => handleChapterToggle(chapter.id, checkbox.checked));

    const meta = document.createElement('div');
    meta.className = 'chapter-meta';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'chapter-title';
    titleSpan.textContent = chapter.code ? `${chapter.code}. ${chapter.title}` : chapter.title;

    const countsSpan = document.createElement('span');
    countsSpan.className = 'chapter-counts';
    countsSpan.textContent =
      noteCount > 0
        ? `정리 ${noteCount} · 개념 ${conceptCount} · 실전 ${examCount}`
        : `개념 ${conceptCount} · 실전 ${examCount}`;

    meta.appendChild(titleSpan);
    meta.appendChild(countsSpan);
    label.appendChild(checkbox);
    label.appendChild(meta);
    ui.chapterList.appendChild(label);
  }
}

function renderSummary() {
  if (!currentSubjectData || !currentSubjectMeta) return;

  const progress = getCurrentProgress();
  const selectedIds = resolveSelectedChapterIds(currentSubjectData, progress);

  const filteredConcepts = filterQuestionsByChapters(
    currentSubjectData.conceptQuestions,
    selectedIds
  );
  const filteredExams = filterQuestionsByChapters(
    currentSubjectData.examQuestions,
    selectedIds
  );

  const hintCount = (progress.hintIds || []).length;
  ui.statChapters.textContent = `${selectedIds.length} / ${currentSubjectData.chapters.length}`;
  ui.statConcepts.textContent = `${filteredConcepts.length}문항`;
  ui.statExams.textContent = `${filteredExams.length}문항`;
  ui.statSaved.textContent = `오답 ${progress.wrongIds.length} · 북마크 ${progress.bookmarkIds.length} · 힌트 ${hintCount}`;

  const cfg = currentSubjectMeta.examConfig;
  const multiPct = Math.round(cfg.multiCorrectRatio * 100);
  const singlePct = Math.round(cfg.singleNegativeRatio * 100);
  const filteredNotesCount = (currentSubjectData.studyNotes || []).filter((n) =>
    selectedIds.includes(n.chapterId)
  ).length;
  const patternDrillCount = (currentSubjectData.conceptQuestions || []).filter(
    (q) => Boolean(detectPatternSignal(q.prompt || '').signal)
  ).length;
  ui.examConfigNote.textContent =
    `실전 모의고사 설정: 목표 ${cfg.totalQuestions}문항 (복수정답 ${multiPct}% · 단일부정 ${singlePct}%), 선택 테마 초압축 요약 ${filteredNotesCount}장, ⚡ 패턴 스피드 찍기 ${patternDrillCount}선지 등록됨.`;
}

function updateReviewCounts() {
  const progress = getCurrentProgress();
  const hintIds = progress.hintIds || [];
  const uniqueTotal = new Set([...progress.wrongIds, ...progress.bookmarkIds, ...hintIds]).size;
  if (ui.reviewBadge) ui.reviewBadge.textContent = String(uniqueTotal);
  if (ui.reviewWrongCount) ui.reviewWrongCount.textContent = String(progress.wrongIds.length);
  if (ui.reviewBookmarkCount) ui.reviewBookmarkCount.textContent = String(progress.bookmarkIds.length);
  if (ui.reviewHintCount) ui.reviewHintCount.textContent = String(hintIds.length);
}

// =========================================================
// Global Keyword Search
// =========================================================
function ensureChapterSelected(chapterId) {
  if (!currentSubjectData || !chapterId) return;
  const current = resolveSelectedChapterIds(currentSubjectData, getCurrentProgress());
  if (current.includes(chapterId)) return;
  const nextSet = new Set([...current, chapterId]);
  const ordered = currentSubjectData.chapters.map((ch) => ch.id).filter((id) => nextSet.has(id));
  persistSelectedChapters(ordered);
}

function clearGlobalSearch() {
  if (ui.globalSearchInput) ui.globalSearchInput.value = '';
  if (ui.globalSearchClearBtn) ui.globalSearchClearBtn.hidden = true;
  if (ui.globalSearchResults) {
    ui.globalSearchResults.innerHTML = '';
    ui.globalSearchResults.hidden = true;
  }
}

function renderGlobalSearch() {
  if (!ui.globalSearchInput || !ui.globalSearchResults || !currentSubjectData) return;
  const query = ui.globalSearchInput.value.trim();
  if (ui.globalSearchClearBtn) ui.globalSearchClearBtn.hidden = query.length === 0;

  if (!query) {
    ui.globalSearchResults.innerHTML = '';
    ui.globalSearchResults.hidden = true;
    return;
  }

  const needle = query.toLowerCase();
  const matchesText = (str) => typeof str === 'string' && str.toLowerCase().includes(needle);

  const noteHits = (currentSubjectData.studyNotes || []).filter((n) => {
    if (matchesText(n.title) || matchesText(n.summary)) return true;
    if ((n.keyFacts || []).some(matchesText)) return true;
    if ((n.examTraps || []).some(matchesText)) return true;
    if (n.comparisonTable) {
      if ((n.comparisonTable.headers || []).some(matchesText)) return true;
      if ((n.comparisonTable.rows || []).some((row) => row.some(matchesText))) return true;
    }
    return false;
  });

  const conceptHits = currentSubjectData.conceptQuestions.filter(
    (q) =>
      matchesText(q.prompt) ||
      matchesText(q.explanation) ||
      matchesText(q.keyPoint) ||
      matchesText(q.trapPoint) ||
      (Array.isArray(q.choices) && q.choices.some((c) => matchesText(c.text) || matchesText(c.rationale)))
  );

  const examHits = currentSubjectData.examQuestions.filter(
    (q) =>
      matchesText(q.prompt) ||
      matchesText(q.summary) ||
      (Array.isArray(q.choices) && q.choices.some((c) => matchesText(c.text) || matchesText(c.rationale)))
  );

  ui.globalSearchResults.innerHTML = '';
  ui.globalSearchResults.hidden = false;

  const totalHits = noteHits.length + conceptHits.length + examHits.length;
  if (totalHits === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = `"${query}"에 일치하는 개념이나 문항이 없습니다.`;
    ui.globalSearchResults.appendChild(empty);
    return;
  }

  const MAX_PER_GROUP = 6;

  if (noteHits.length > 0) {
    const group = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'search-group-title';
    title.textContent = `0단계 핵심 개념 (${noteHits.length}건)`;
    group.appendChild(title);

    const list = document.createElement('div');
    list.className = 'search-hit-list';
    for (const note of noteHits.slice(0, MAX_PER_GROUP)) {
      const item = document.createElement('div');
      item.className = 'search-hit-item';

      const textBox = document.createElement('div');
      textBox.className = 'search-hit-text';
      const t = document.createElement('p');
      t.className = 'search-hit-title';
      t.textContent = `${getChapterLabel(note.chapterId)} · ${note.title}`;
      const sub = document.createElement('p');
      sub.className = 'search-hit-sub';
      sub.textContent = note.summary;
      textBox.appendChild(t);
      textBox.appendChild(sub);

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'btn btn-secondary';
      goBtn.textContent = '개념 보기';
      goBtn.addEventListener('click', () => {
        notesViewMode = 'full';
        for (const b of ui.notesViewBtns) {
          b.classList.toggle('is-active', b.dataset.notesView === 'full');
        }
        ensureChapterSelected(note.chapterId);
        setActiveMode('notes');
        const targetEl = ui.notesBody?.querySelector(`[data-note-id="${note.id}"]`);
        if (targetEl && typeof targetEl.scrollIntoView === 'function') {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });

      item.appendChild(textBox);
      item.appendChild(goBtn);
      list.appendChild(item);
    }
    group.appendChild(list);
    ui.globalSearchResults.appendChild(group);
  }

  if (conceptHits.length > 0) {
    const group = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'search-group-title';
    title.textContent = `1단계 개념 드릴 (${conceptHits.length}건)`;
    group.appendChild(title);

    const list = document.createElement('div');
    list.className = 'search-hit-list';
    for (const q of conceptHits.slice(0, MAX_PER_GROUP)) {
      const item = document.createElement('div');
      item.className = 'search-hit-item';

      const textBox = document.createElement('div');
      textBox.className = 'search-hit-text';
      const t = document.createElement('p');
      t.className = 'search-hit-title';
      t.textContent = q.prompt;
      const sub = document.createElement('p');
      sub.className = 'search-hit-sub';
      sub.textContent = `${getChapterLabel(q.chapterId)} · ${getQuestionTypeLabel(q)}`;
      textBox.appendChild(t);
      textBox.appendChild(sub);

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'btn btn-secondary';
      goBtn.textContent = '바로 풀기';
      goBtn.addEventListener('click', () => {
        conceptFilter = 'all';
        conceptUnmasteredOnly = false;
        for (const b of ui.conceptFilterBtns) {
          b.classList.toggle('is-active', b.dataset.conceptFilter === 'all');
        }
        if (ui.conceptUnmasteredBtn) {
          ui.conceptUnmasteredBtn.classList.remove('is-active');
          ui.conceptUnmasteredBtn.setAttribute('aria-pressed', 'false');
        }
        ensureChapterSelected(q.chapterId);
        rebuildConceptDeck();
        const foundIdx = conceptDeck.findIndex((itemQ) => itemQ.id === q.id);
        if (foundIdx >= 0) conceptIndex = foundIdx;
        conceptCurrentResult = null;
        clearGlobalSearch();
        setActiveMode('concept');
        ui.stagePanels.concept?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      item.appendChild(textBox);
      item.appendChild(goBtn);
      list.appendChild(item);
    }
    group.appendChild(list);
    ui.globalSearchResults.appendChild(group);
  }

  if (examHits.length > 0) {
    const group = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'search-group-title';
    title.textContent = `2단계 실전 문항 (${examHits.length}건)`;
    group.appendChild(title);

    const list = document.createElement('div');
    list.className = 'search-hit-list';
    for (const q of examHits.slice(0, MAX_PER_GROUP)) {
      const item = document.createElement('div');
      item.className = 'search-hit-item';

      const textBox = document.createElement('div');
      textBox.className = 'search-hit-text';
      const t = document.createElement('p');
      t.className = 'search-hit-title';
      t.textContent = q.prompt;
      const sub = document.createElement('p');
      sub.className = 'search-hit-sub';
      sub.textContent = `${getChapterLabel(q.chapterId)} · ${getQuestionTypeLabel(q)}`;
      textBox.appendChild(t);
      textBox.appendChild(sub);

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'btn btn-secondary';
      goBtn.textContent = '바로 풀기';
      goBtn.addEventListener('click', () => {
        ensureChapterSelected(q.chapterId);
        examMode = 'instant';
        for (const b of ui.examModeBtns) {
          b.classList.toggle('is-active', b.dataset.examMode === 'instant');
        }
        if (examInstantDeck.length === 0) generateNewExamPaper();
        let foundIdx = examInstantDeck.findIndex((itemQ) => itemQ.id === q.id);
        if (foundIdx < 0) {
          examInstantDeck.unshift(shuffleQuestionChoices(q));
          foundIdx = 0;
        }
        examInstantIndex = foundIdx;
        clearGlobalSearch();
        setActiveMode('exam');
        ui.stagePanels.exam?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      item.appendChild(textBox);
      item.appendChild(goBtn);
      list.appendChild(item);
    }
    group.appendChild(list);
    ui.globalSearchResults.appendChild(group);
  }
}

// =========================================================
// Stage 0: 핵심 개념 정리
// =========================================================
function startChapterConceptDrill(chapterId) {
  if (!currentSubjectData) return;
  conceptFilter = 'all';
  for (const item of ui.conceptFilterBtns) {
    item.classList.toggle('is-active', item.dataset.conceptFilter === 'all');
  }
  persistSelectedChapters([chapterId]);
  setActiveMode('concept');
  if (ui.stagePanels.concept && typeof ui.stagePanels.concept.scrollIntoView === 'function') {
    ui.stagePanels.concept.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderNotesStage() {
  if (!ui.notesBody) return;
  ui.notesBody.innerHTML = '';

  if (!currentSubjectData) return;

  const allNotes = Array.isArray(currentSubjectData.studyNotes)
    ? currentSubjectData.studyNotes
    : [];

  if (allNotes.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const msg = document.createElement('p');
    msg.textContent = '이 과목에는 아직 핵심 개념 정리 데이터가 등록되지 않았습니다.';
    empty.appendChild(msg);

    const goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'btn btn-primary';
    goBtn.textContent = '1단계 개념 암기 드릴로 이동';
    goBtn.addEventListener('click', () => setActiveMode('concept'));
    empty.appendChild(goBtn);

    ui.notesBody.appendChild(empty);
    return;
  }

  const selectedIds = resolveSelectedChapterIds(currentSubjectData, getCurrentProgress());
  const selectedSet = new Set(selectedIds);
  const visibleChapters = currentSubjectData.chapters.filter((ch) => selectedSet.has(ch.id));

  if (visibleChapters.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '선택한 단원이 없습니다. 상단 단원별 학습 범위 필터에서 단원을 체크하세요.';
    ui.notesBody.appendChild(empty);
    return;
  }

  const listWrap = document.createElement('div');
  listWrap.className = 'note-chapter-list';
  let renderedSections = 0;

  const progress = getCurrentProgress();
  const checkedNoteSet = new Set(progress.completedNoteIds || []);

  for (const chapter of visibleChapters) {
    const chapterNotes = allNotes.filter((n) => n.chapterId === chapter.id);
    if (chapterNotes.length === 0) continue;

    if (notesViewMode === 'traps') {
      const notesWithTraps = chapterNotes.filter(
        (n) => Array.isArray(n.examTraps) && n.examTraps.length > 0
      );
      if (notesWithTraps.length === 0) continue;
    }

    renderedSections += 1;

    const details = document.createElement('details');
    details.className = 'note-chapter-accordion';
    details.open = true;

    const summary = document.createElement('summary');
    summary.className = 'note-chapter-summary';

    const heading = document.createElement('span');
    heading.className = 'note-chapter-heading';

    const chevron = document.createElement('span');
    chevron.className = 'note-chapter-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '▶';

    const labelText = document.createElement('span');
    labelText.textContent = getChapterLabel(chapter.id);

    heading.appendChild(chevron);
    heading.appendChild(labelText);

    const checkedCount = chapterNotes.filter((n) => checkedNoteSet.has(n.id)).length;
    const countBadge = document.createElement('span');
    countBadge.className = `badge ${checkedCount === chapterNotes.length ? 'badge-success' : 'badge-primary'}`;
    countBadge.textContent =
      notesViewMode === 'traps'
        ? `함정 ${chapterNotes.reduce((sum, n) => sum + (n.examTraps?.length || 0), 0)}건`
        : `${checkedCount} / ${chapterNotes.length} 암기`;

    summary.appendChild(heading);
    summary.appendChild(countBadge);
    details.appendChild(summary);

    const content = document.createElement('div');
    content.className = 'note-chapter-content';

    if (notesViewMode === 'traps') {
      for (const note of chapterNotes) {
        if (!Array.isArray(note.examTraps) || note.examTraps.length === 0) continue;
        const trapCard = document.createElement('article');
        trapCard.className = 'trap-only-card';
        trapCard.dataset.noteId = note.id;

        const title = document.createElement('h3');
        title.className = 'note-title';
        title.textContent = note.title || '핵심 개념';
        trapCard.appendChild(title);

        const callout = document.createElement('div');
        callout.className = 'note-traps-callout';
        const trapList = document.createElement('ul');
        trapList.className = 'note-traps-list';
        for (const trap of note.examTraps) {
          trapList.appendChild(createFormattedTrapElement(trap));
        }
        callout.appendChild(trapList);
        trapCard.appendChild(callout);
        content.appendChild(trapCard);
      }
    } else {
      for (const note of chapterNotes) {
        content.appendChild(
          createStudyNoteCardElement(note, {
            showCheck: true,
            onAfterCheck: () => renderNotesStage(),
          })
        );
      }
    }

    const chapterDrillCount = currentSubjectData.conceptQuestions.filter(
      (q) => q.chapterId === chapter.id
    ).length;

    const footer = document.createElement('div');
    footer.className = 'note-chapter-footer';
    const drillBtn = document.createElement('button');
    drillBtn.type = 'button';
    drillBtn.className = 'btn btn-primary';
    drillBtn.textContent =
      chapterDrillCount > 0
        ? `이 단원 1단계 개념 드릴 풀기 (${chapterDrillCount}문항)`
        : '이 단원 1단계 개념 드릴 풀기';
    drillBtn.addEventListener('click', () => startChapterConceptDrill(chapter.id));
    footer.appendChild(drillBtn);
    content.appendChild(footer);

    details.appendChild(content);
    listWrap.appendChild(details);
  }

  if (renderedSections === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '선택한 단원에 등록된 핵심 개념 정리가 없습니다.';
    ui.notesBody.appendChild(empty);
    return;
  }

  ui.notesBody.appendChild(listWrap);
}

// =========================================================
// Stage 1: 개념 암기 드릴
// =========================================================
function rebuildConceptDeck() {
  if (!currentSubjectData) {
    conceptDeck = [];
    conceptIndex = 0;
    conceptCurrentResult = null;
    return;
  }

  const progress = getCurrentProgress();
  const selectedIds = resolveSelectedChapterIds(currentSubjectData, progress);
  const byChapter = filterQuestionsByChapters(currentSubjectData.conceptQuestions, selectedIds);
  const byType =
    conceptFilter === 'all'
      ? byChapter
      : conceptFilter === 'priority'
        ? byChapter.filter((q) => q.priorityTag === 'high_miss' || q.priorityTag === 'high_hit')
        : byChapter.filter((q) => q.type === conceptFilter);
  const completedSet = new Set(progress.completedConceptIds || []);
  const filtered = conceptUnmasteredOnly
    ? byType.filter((q) => !completedSet.has(q.id))
    : byType;

  const ordered = conceptShuffled ? shuffleArray(filtered) : filtered;
  conceptDeck = ordered.map((q) => (q.type === 'single_choice' ? shuffleQuestionChoices(q) : { ...q }));
  conceptIndex = 0;
  conceptCurrentResult = null;
}

function renderConceptStage() {
  ui.conceptBody.innerHTML = '';

  if (conceptDeck.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    if (conceptUnmasteredOnly) {
      const msg = document.createElement('p');
      msg.textContent = '선택한 범위의 모든 개념 문항을 암기 완료했습니다!';
      empty.appendChild(msg);
      const showAllBtn = document.createElement('button');
      showAllBtn.type = 'button';
      showAllBtn.className = 'btn btn-secondary';
      showAllBtn.textContent = '전체 문항 다시 보기';
      showAllBtn.addEventListener('click', () => {
        conceptUnmasteredOnly = false;
        if (ui.conceptUnmasteredBtn) {
          ui.conceptUnmasteredBtn.classList.remove('is-active');
          ui.conceptUnmasteredBtn.setAttribute('aria-pressed', 'false');
        }
        rebuildConceptDeck();
        renderConceptStage();
      });
      empty.appendChild(showAllBtn);
    } else {
      empty.textContent = '선택한 단원 및 유형에 해당하는 개념 문항이 없습니다. 단원 필터를 확인하세요.';
    }
    ui.conceptBody.appendChild(empty);
    return;
  }

  const question = conceptDeck[conceptIndex];
  const progress = getCurrentProgress();
  const isCompleted = progress.completedConceptIds.includes(question.id);
  const notePaneKey = `concept-${question.id}`;

  const card = document.createElement('article');
  card.className = 'question-card';
  const mainCol = document.createElement('div');
  mainCol.className = 'question-main-col';

  const metaRow = document.createElement('div');
  metaRow.className = 'question-meta-row';

  const badges = document.createElement('div');
  badges.className = 'badge-group';

  const posBadge = document.createElement('span');
  posBadge.className = 'badge badge-primary';
  posBadge.textContent = `문항 ${conceptIndex + 1} / ${conceptDeck.length}`;
  badges.appendChild(posBadge);

  const chapterBadge = document.createElement('span');
  chapterBadge.className = 'badge';
  chapterBadge.textContent = getChapterLabel(question.chapterId);
  badges.appendChild(chapterBadge);

  const typeBadge = document.createElement('span');
  typeBadge.className = 'badge';
  typeBadge.textContent = getQuestionTypeLabel(question);
  badges.appendChild(typeBadge);

  if (question.priorityTag === 'high_miss') {
    const pBadge = document.createElement('span');
    pBadge.className = 'badge badge-high-miss';
    pBadge.textContent = `🔥 ${question.priorityLabel || '고오답'}`;
    badges.appendChild(pBadge);
  } else if (question.priorityTag === 'high_hit') {
    const pBadge = document.createElement('span');
    pBadge.className = 'badge badge-high-hit';
    pBadge.textContent = `⭐ ${question.priorityLabel || '고정답률'}`;
    badges.appendChild(pBadge);
  }

  if (isCompleted) {
    const doneBadge = document.createElement('span');
    doneBadge.className = 'badge badge-success';
    doneBadge.textContent = '암기 완료';
    badges.appendChild(doneBadge);
  }

  const actions = document.createElement('div');
  actions.className = 'question-actions-inline';

  const noteBtn = createNoteQuickButton(
    question.chapterId,
    question.noteId || null,
    notePaneKey,
    () => renderConceptStage()
  );
  if (noteBtn) actions.appendChild(noteBtn);
  const diagramBtn = createDiagramQuickButton(question.diagramId);
  if (diagramBtn) actions.appendChild(diagramBtn);
  actions.appendChild(createBookmarkButton(question.id, () => renderConceptStage()));

  metaRow.appendChild(badges);
  metaRow.appendChild(actions);
  mainCol.appendChild(metaRow);

  const prompt = document.createElement('p');
  prompt.className = 'question-prompt';
  if (conceptCurrentResult) {
    prompt.appendChild(buildPatternHighlightedFragment(question.prompt || ''));
  } else {
    prompt.textContent = question.prompt;
  }
  mainCol.appendChild(prompt);

  const handleAnswer = (answerInput) => {
    if (conceptCurrentResult) return;
    const result = gradeQuestion(question, answerInput);
    conceptCurrentResult = result;
    if (result.isCorrect) {
      markConceptCompleted(question.id);
    } else {
      addWrongIds(question.id);
    }
    renderConceptStage();
  };

  if (question.type === 'ox') {
    const oxGrid = document.createElement('div');
    oxGrid.className = 'ox-grid';

    for (const value of ['O', 'X']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ox-btn';
      btn.textContent = value;
      btn.disabled = Boolean(conceptCurrentResult);

      if (conceptCurrentResult) {
        const isCorrectVal = conceptCurrentResult.correctChoiceIds.includes(value);
        const isSelectedVal = conceptCurrentResult.selectedChoiceIds.includes(value);
        if (isCorrectVal) btn.classList.add('is-correct');
        else if (isSelectedVal) btn.classList.add('is-wrong');
      }

      btn.addEventListener('click', () => handleAnswer(value));
      oxGrid.appendChild(btn);
    }
    mainCol.appendChild(oxGrid);
  } else {
    const choiceList = document.createElement('div');
    choiceList.className = 'choice-list';

    question.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-option';
      if (conceptCurrentResult) {
        btn.classList.add('is-locked');
        btn.disabled = true;
        if (choice.isCorrect) btn.classList.add('is-correct');
        else if (conceptCurrentResult.selectedChoiceIds.includes(choice.id)) {
          btn.classList.add('is-wrong');
        }
      }

      const num = document.createElement('span');
      num.className = 'choice-number';
      num.textContent = `${idx + 1}.`;
      const text = document.createElement('span');
      text.textContent = choice.text;

      btn.appendChild(num);
      btn.appendChild(text);
      btn.addEventListener('click', () => handleAnswer(choice.id));
      choiceList.appendChild(btn);
    });
    mainCol.appendChild(choiceList);
  }

  if (conceptCurrentResult) {
    const feedback = document.createElement('div');
    feedback.className = `feedback-box ${conceptCurrentResult.isCorrect ? 'is-correct' : 'is-wrong'}`;

    const title = document.createElement('p');
    title.className = 'feedback-title';
    title.textContent = conceptCurrentResult.isCorrect
      ? '정답입니다! (암기 완료로 기록됨)'
      : '오답입니다. (오답 목록에 자동 추가됨)';
    feedback.appendChild(title);

    if (question.explanation) {
      const exp = document.createElement('p');
      exp.className = 'feedback-text';
      exp.textContent = question.explanation;
      feedback.appendChild(exp);
    }

    if (question.keyPoint) {
      const kp = document.createElement('div');
      kp.className = 'keypoint-box';
      kp.textContent = `핵심 암기: ${question.keyPoint}`;
      feedback.appendChild(kp);
    }

    if (question.trapPoint) {
      const trap = document.createElement('div');
      trap.className = 'trap-box';
      trap.textContent = `함정 포인트: ${question.trapPoint}`;
      feedback.appendChild(trap);
    }

    const autoPat = detectPatternSignal(question.prompt || '');
    const patSignal = question.patternSignal || autoPat.signal;
    const patHint = question.patternHint || autoPat.defaultHint;
    if (patSignal && patHint) {
      const patLine = document.createElement('p');
      patLine.className = `pattern-hint-line ${
        patSignal === 'likely_false' ? 'is-pattern-false' : 'is-pattern-true'
      }`;
      patLine.textContent = patHint;
      feedback.appendChild(patLine);
    }

    if (conceptCurrentResult.choiceReviews.length > 0) {
      feedback.appendChild(renderChoiceReviews(conceptCurrentResult.choiceReviews, conceptCurrentResult.type));
    }

    mainCol.appendChild(feedback);
  }

  card.appendChild(mainCol);
  const inlinePane = createInlineNotePane({
    paneKey: notePaneKey,
    chapterId: question.chapterId,
    focusNoteId: question.noteId || null,
    onRefresh: () => renderConceptStage(),
  });
  if (inlinePane) {
    card.classList.add('has-side-note');
    card.appendChild(inlinePane);
  }

  ui.conceptBody.appendChild(card);

  const footer = document.createElement('div');
  footer.className = 'stage-footer';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn btn-ghost';
  prevBtn.textContent = '← 이전 문항';
  prevBtn.disabled = conceptIndex === 0;
  prevBtn.addEventListener('click', () => {
    conceptIndex = Math.max(0, conceptIndex - 1);
    conceptCurrentResult = null;
    renderConceptStage();
  });

  const rightBtns = document.createElement('div');
  rightBtns.className = 'filter-actions';

  const restartBtn = document.createElement('button');
  restartBtn.type = 'button';
  restartBtn.className = 'btn btn-ghost';
  restartBtn.textContent = '처음부터 다시';
  restartBtn.addEventListener('click', () => {
    rebuildConceptDeck();
    renderConceptStage();
  });

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-primary';
  nextBtn.textContent = conceptIndex + 1 < conceptDeck.length ? '다음 문항 →' : '마지막 문항';
  nextBtn.disabled = conceptIndex + 1 >= conceptDeck.length;
  nextBtn.addEventListener('click', () => {
    conceptIndex = Math.min(conceptDeck.length - 1, conceptIndex + 1);
    conceptCurrentResult = null;
    renderConceptStage();
  });

  rightBtns.appendChild(restartBtn);
  rightBtns.appendChild(nextBtn);
  footer.appendChild(prevBtn);
  footer.appendChild(rightBtns);
  ui.conceptBody.appendChild(footer);

  const shortcutHint = document.createElement('p');
  shortcutHint.className = 'shortcut-hint';
  shortcutHint.textContent = 'PC 단축키: O / X 또는 1~4 선택 · Enter / → 다음 문항 · ← 이전 문항';
  ui.conceptBody.appendChild(shortcutHint);
}

// =========================================================
// Stage 2: 실전 변형 문제풀이 (한 문제씩 바로 채점 / 일괄 모의고사)
// =========================================================
function generateNewExamPaper() {
  if (!currentSubjectData || !currentSubjectMeta) {
    examPaper = [];
    examAnswers = {};
    examResult = null;
    examInstantDeck = [];
    examInstantIndex = 0;
    examInstantAnswers = {};
    examInstantResults = {};
    return;
  }

  const selectedIds = resolveSelectedChapterIds(currentSubjectData, getCurrentProgress());
  const pool = filterQuestionsByChapters(currentSubjectData.examQuestions, selectedIds);

  examPaper = buildExamPaper(pool, currentSubjectMeta.examConfig);
  examAnswers = {};
  examResult = null;

  examInstantDeck = shuffleArray(pool).map((q) => shuffleQuestionChoices(q));
  examInstantIndex = 0;
  examInstantAnswers = {};
  examInstantResults = {};
}

function renderChapterAccuracyStrip(gradedPairs) {
  if (!Array.isArray(gradedPairs) || gradedPairs.length === 0) return null;

  const statsByChapter = new Map();
  for (const { question, result } of gradedPairs) {
    if (!question || !result) continue;
    const prev = statsByChapter.get(question.chapterId) || { total: 0, correct: 0 };
    prev.total += 1;
    if (result.isCorrect) prev.correct += 1;
    statsByChapter.set(question.chapterId, prev);
  }

  if (statsByChapter.size === 0) return null;

  const strip = document.createElement('div');
  strip.className = 'chapter-score-strip';

  for (const ch of currentSubjectData.chapters) {
    const stat = statsByChapter.get(ch.id);
    if (!stat) continue;
    const pct = Math.round((stat.correct / stat.total) * 100);
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `chapter-score-pill ${pct < 70 ? 'is-weak' : pct === 100 ? 'is-good' : ''}`;
    pill.title = '클릭하면 이 단원의 핵심 개념 요약을 봅니다';
    pill.textContent = `${getChapterLabel(ch.id).split(' ')[0]} ${stat.correct}/${stat.total} (${pct}%)`;
    pill.addEventListener('click', () => {
      openChapterNotesModal(ch.id);
    });
    strip.appendChild(pill);
  }

  return strip;
}

function createExamQuestionCard({
  question,
  labelText,
  selected,
  qResult,
  inputNamePrefix,
  onSelectChange,
  onRefresh,
  allowSingleSubmit = false,
  onSingleSubmit = null,
}) {
  const paneKey = `${inputNamePrefix}-${question.id}`;
  const card = document.createElement('article');
  card.className = 'question-card';
  const mainCol = document.createElement('div');
  mainCol.className = 'question-main-col';

  const metaRow = document.createElement('div');
  metaRow.className = 'question-meta-row';

  const badges = document.createElement('div');
  badges.className = 'badge-group';

  const numBadge = document.createElement('span');
  numBadge.className = 'badge badge-primary';
  numBadge.textContent = labelText;
  badges.appendChild(numBadge);

  const typeBadge = document.createElement('span');
  typeBadge.className = `badge ${question.type === 'multi_correct' ? 'badge-warning' : ''}`;
  typeBadge.textContent = getQuestionTypeLabel(question, { showCount: showMultiCountHint });
  badges.appendChild(typeBadge);

  const chBadge = document.createElement('span');
  chBadge.className = 'badge';
  chBadge.textContent = getChapterLabel(question.chapterId);
  badges.appendChild(chBadge);

  if (qResult) {
    const verdictBadge = document.createElement('span');
    verdictBadge.className = `badge ${qResult.isCorrect ? 'badge-success' : 'badge-danger'}`;
    verdictBadge.textContent = qResult.isCorrect ? '정답' : '오답';
    badges.appendChild(verdictBadge);
  }

  const actions = document.createElement('div');
  actions.className = 'question-actions-inline';
  const hintBtn = createExamHintButton(question, paneKey, onRefresh);
  if (hintBtn) actions.appendChild(hintBtn);
  const diagramBtn = createDiagramQuickButton(question.diagramId);
  if (diagramBtn) actions.appendChild(diagramBtn);
  actions.appendChild(createBookmarkButton(question.id, onRefresh));

  metaRow.appendChild(badges);
  metaRow.appendChild(actions);
  mainCol.appendChild(metaRow);

  const prompt = document.createElement('p');
  prompt.className = 'question-prompt';
  if (conceptCurrentResult) {
    prompt.appendChild(buildPatternHighlightedFragment(question.prompt || ''));
  } else {
    prompt.textContent = question.prompt;
  }
  mainCol.appendChild(prompt);

  const choiceList = document.createElement('div');
  choiceList.className = 'choice-list';

  question.choices.forEach((choice, cIdx) => {
    const isSelected = selected.includes(choice.id);
    const label = document.createElement('label');
    label.className = 'choice-option';

    if (qResult) {
      label.classList.add('is-locked');
      if (choice.isCorrect) label.classList.add('is-correct');
      else if (isSelected) label.classList.add('is-wrong');
    } else if (isSelected) {
      label.classList.add('is-selected');
    }

    const input = document.createElement('input');
    input.type = question.type === 'multi_correct' ? 'checkbox' : 'radio';
    input.name = `${inputNamePrefix}-${question.id}`;
    input.value = choice.id;
    input.checked = isSelected;
    input.disabled = Boolean(qResult);

    input.addEventListener('change', () => {
      if (qResult) return;
      onSelectChange(choice.id, input.checked);
    });

    const num = document.createElement('span');
    num.className = 'choice-number';
    num.textContent = `${cIdx + 1}.`;

    const text = document.createElement('span');
    text.textContent = choice.text;

    label.appendChild(input);
    label.appendChild(num);
    label.appendChild(text);
    choiceList.appendChild(label);
  });

  mainCol.appendChild(choiceList);

  if (allowSingleSubmit && !qResult && typeof onSingleSubmit === 'function') {
    const submitRow = document.createElement('div');
    submitRow.className = 'stage-footer';
    const guide = document.createElement('span');
    guide.className = 'muted';
    guide.textContent =
      question.type === 'multi_correct'
        ? '옳은 선지를 모두 선택한 뒤 채점하세요.'
        : '옳지 않은 선지 1개를 선택한 뒤 채점하세요.';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'btn btn-primary';
    checkBtn.textContent = '정답 확인 및 해설 보기';
    checkBtn.disabled = selected.length === 0;
    checkBtn.addEventListener('click', onSingleSubmit);

    submitRow.appendChild(guide);
    submitRow.appendChild(checkBtn);
    mainCol.appendChild(submitRow);
  }

  if (qResult) {
    const feedback = document.createElement('div');
    feedback.className = `feedback-box ${qResult.isCorrect ? 'is-correct' : 'is-wrong'}`;

    const title = document.createElement('p');
    title.className = 'feedback-title';
    title.textContent = qResult.isCorrect
      ? '정답입니다!'
      : '오답입니다. (3단계 오답 목록에 자동 추가됨) 아래 선지별 풀이를 확인하세요.';
    feedback.appendChild(title);

    if (question.summary) {
      const sum = document.createElement('p');
      sum.className = 'feedback-text';
      sum.textContent = question.summary;
      feedback.appendChild(sum);
    }

    feedback.appendChild(renderChoiceReviews(qResult.choiceReviews, qResult.type));
    mainCol.appendChild(feedback);
  }

  card.appendChild(mainCol);
  const inlinePane = createInlineNotePane({
    paneKey,
    chapterId: question.chapterId,
    focusNoteId: question.noteId || null,
    onRefresh,
  });
  if (inlinePane) {
    card.classList.add('has-side-note');
    card.appendChild(inlinePane);
  }

  return card;
}

function renderExamInstantMode() {
  if (examInstantDeck.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '선택한 단원에 출제 가능한 실전 문항이 없습니다. 단원 필터를 선택하세요.';
    ui.examBody.appendChild(empty);
    return;
  }

  const gradedPairs = examInstantDeck
    .filter((q) => Boolean(examInstantResults[q.id]))
    .map((q) => ({ question: q, result: examInstantResults[q.id] }));
  const gradedCount = gradedPairs.length;
  const correctCount = gradedPairs.filter((p) => p.result.isCorrect).length;

  const progressBar = document.createElement('div');
  progressBar.className = 'exam-progress-bar';

  const leftInfo = document.createElement('div');
  leftInfo.innerHTML = '';
  const summaryText = document.createElement('span');
  summaryText.textContent =
    gradedCount > 0
      ? `진행: ${examInstantIndex + 1} / ${examInstantDeck.length}문항 · 채점 ${gradedCount}문항 중 ${correctCount}정답 (${Math.round((correctCount / gradedCount) * 100)}%)`
      : `진행: ${examInstantIndex + 1} / ${examInstantDeck.length}문항 (한 문제씩 바로 채점)`;
  leftInfo.appendChild(summaryText);

  const accuracyStrip = renderChapterAccuracyStrip(gradedPairs);
  if (accuracyStrip) leftInfo.appendChild(accuracyStrip);
  progressBar.appendChild(leftInfo);
  ui.examBody.appendChild(progressBar);

  const question = examInstantDeck[examInstantIndex];
  const selected = examInstantAnswers[question.id] || [];
  const qResult = examInstantResults[question.id] || null;

  const card = createExamQuestionCard({
    question,
    labelText: `문항 ${examInstantIndex + 1} / ${examInstantDeck.length}`,
    selected,
    qResult,
    inputNamePrefix: 'exam-instant',
    onSelectChange: (choiceId, checked) => {
      if (question.type === 'multi_correct') {
        const next = new Set(examInstantAnswers[question.id] || []);
        if (checked) next.add(choiceId);
        else next.delete(choiceId);
        examInstantAnswers[question.id] = Array.from(next);
      } else {
        examInstantAnswers[question.id] = [choiceId];
      }
      renderExamStage();
    },
    onRefresh: () => renderExamStage(),
    allowSingleSubmit: true,
    onSingleSubmit: () => {
      const result = gradeQuestion(question, examInstantAnswers[question.id] || []);
      examInstantResults[question.id] = result;
      if (!result.isCorrect) {
        addWrongIds(question.id);
      }
      renderExamStage();
    },
  });

  ui.examBody.appendChild(card);

  const footer = document.createElement('div');
  footer.className = 'stage-footer';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn btn-ghost';
  prevBtn.textContent = '← 이전 문항';
  prevBtn.disabled = examInstantIndex === 0;
  prevBtn.addEventListener('click', () => {
    examInstantIndex = Math.max(0, examInstantIndex - 1);
    renderExamStage();
  });

  const rightBtns = document.createElement('div');
  rightBtns.className = 'filter-actions';

  if (qResult) {
    const retryOneBtn = document.createElement('button');
    retryOneBtn.type = 'button';
    retryOneBtn.className = 'btn btn-ghost';
    retryOneBtn.textContent = '이 문항 다시 풀기';
    retryOneBtn.addEventListener('click', () => {
      delete examInstantResults[question.id];
      delete examInstantAnswers[question.id];
      examInstantDeck[examInstantIndex] = shuffleQuestionChoices(question);
      renderExamStage();
    });
    rightBtns.appendChild(retryOneBtn);
  }

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-primary';
  nextBtn.textContent =
    examInstantIndex + 1 < examInstantDeck.length ? '다음 문항 →' : '마지막 문항';
  nextBtn.disabled = examInstantIndex + 1 >= examInstantDeck.length;
  nextBtn.addEventListener('click', () => {
    examInstantIndex = Math.min(examInstantDeck.length - 1, examInstantIndex + 1);
    renderExamStage();
  });

  rightBtns.appendChild(nextBtn);
  footer.appendChild(prevBtn);
  footer.appendChild(rightBtns);
  ui.examBody.appendChild(footer);
}

function renderExamBatchMode() {
  if (examPaper.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '선택한 단원에 출제 가능한 실전 문항이 없습니다. 단원 필터를 선택하세요.';
    ui.examBody.appendChild(empty);
    return;
  }

  if (examResult) {
    const banner = document.createElement('div');
    banner.className = 'score-banner';

    const left = document.createElement('div');
    const score = document.createElement('div');
    score.className = 'score-value';
    score.textContent = `${examResult.scorePercent}점 (${examResult.correctCount} / ${examResult.total} 정답)`;
    const sub = document.createElement('p');
    sub.className = 'muted';
    sub.textContent =
      examResult.wrongCount > 0
        ? `오답 ${examResult.wrongCount}문항이 자동으로 3단계 오답 목록에 추가되었습니다. 단원 배지를 누르면 해당 단원 핵심 개념이 열립니다.`
        : '전 문항 정답입니다! 훌륭합니다.';
    left.appendChild(score);
    left.appendChild(sub);

    const resultMap = new Map(examResult.results.map((r) => [r.questionId, r]));
    const gradedPairs = examPaper.map((q) => ({ question: q, result: resultMap.get(q.id) }));
    const strip = renderChapterAccuracyStrip(gradedPairs);
    if (strip) left.appendChild(strip);

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn btn-primary';
    retryBtn.textContent = '새 시험지 풀기 (선지 재셔플)';
    retryBtn.addEventListener('click', () => {
      generateNewExamPaper();
      renderExamStage();
    });

    banner.appendChild(left);
    banner.appendChild(retryBtn);
    ui.examBody.appendChild(banner);
  }

  const resultById = new Map((examResult?.results || []).map((r) => [r.questionId, r]));

  examPaper.forEach((question, qIndex) => {
    const qResult = resultById.get(question.id) || null;
    const selected = examAnswers[question.id] || [];

    const card = createExamQuestionCard({
      question,
      labelText: `Q${qIndex + 1}`,
      selected,
      qResult,
      inputNamePrefix: 'exam-batch',
      onSelectChange: (choiceId, checked) => {
        if (question.type === 'multi_correct') {
          const next = new Set(examAnswers[question.id] || []);
          if (checked) next.add(choiceId);
          else next.delete(choiceId);
          examAnswers[question.id] = Array.from(next);
        } else {
          examAnswers[question.id] = [choiceId];
        }
        renderExamStage();
      },
      onRefresh: () => renderExamStage(),
    });

    ui.examBody.appendChild(card);
  });

  if (!examResult) {
    const answeredCount = examPaper.filter(
      (q) => Array.isArray(examAnswers[q.id]) && examAnswers[q.id].length > 0
    ).length;

    const footer = document.createElement('div');
    footer.className = 'stage-footer';

    const status = document.createElement('span');
    status.className = 'muted';
    status.textContent = `응답 완료: ${answeredCount} / ${examPaper.length}문항`;

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = '채점하기 및 선지별 해설 보기';
    submitBtn.addEventListener('click', () => {
      examResult = gradeExamPaper(examPaper, examAnswers);
      if (examResult.wrongIds.length > 0) {
        addWrongIds(examResult.wrongIds);
      }
      renderExamStage();
    });

    footer.appendChild(status);
    footer.appendChild(submitBtn);
    ui.examBody.appendChild(footer);
  }
}

function renderExamStage() {
  ui.examBody.innerHTML = '';
  if (examMode === 'instant') {
    renderExamInstantMode();
  } else {
    renderExamBatchMode();
  }
}

// =========================================================
// Stage 3: 오답 · 북마크 집중 복습
// =========================================================
function getAllSubjectQuestionsById() {
  const map = new Map();
  if (!currentSubjectData) return map;
  for (const q of currentSubjectData.conceptQuestions) map.set(q.id, q);
  for (const q of currentSubjectData.examQuestions) map.set(q.id, q);
  return map;
}

function getReviewSession(question) {
  if (!reviewSessions[question.id]) {
    const prepared = Array.isArray(question.choices)
      ? shuffleQuestionChoices(question)
      : { ...question };
    reviewSessions[question.id] = {
      question: prepared,
      selected: [],
      result: null,
    };
  }
  return reviewSessions[question.id];
}

function renderReviewChapterSelect() {
  if (!ui.reviewChapterSelect || !currentSubjectData) return;
  ui.reviewChapterSelect.innerHTML = '';

  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = '전체 단원';
  allOpt.selected = reviewChapterFilter === 'all';
  ui.reviewChapterSelect.appendChild(allOpt);

  for (const ch of currentSubjectData.chapters) {
    const opt = document.createElement('option');
    opt.value = ch.id;
    opt.textContent = getChapterLabel(ch.id);
    opt.selected = reviewChapterFilter === ch.id;
    ui.reviewChapterSelect.appendChild(opt);
  }
}

function removeFromCurrentReviewList(questionId) {
  delete reviewSessions[questionId];
  delete openInlineNotes[`review-${questionId}`];
  if (reviewFilter === 'wrong') {
    removeWrongId(questionId);
  } else if (reviewFilter === 'bookmark') {
    const progress = getCurrentProgress();
    if (progress.bookmarkIds.includes(questionId)) {
      toggleBookmark(questionId);
    }
  } else if (reviewFilter === 'hint') {
    removeHintId(questionId);
  }
  renderReviewStage();
}

function clearCurrentReviewList() {
  const progress = getCurrentProgress();
  const questionMap = getAllSubjectQuestionsById();
  const currentIds =
    reviewFilter === 'wrong'
      ? progress.wrongIds
      : reviewFilter === 'bookmark'
        ? progress.bookmarkIds
        : progress.hintIds || [];

  const toRemove = currentIds.filter((id) => {
    if (reviewChapterFilter === 'all') return true;
    const q = questionMap.get(id);
    return q && q.chapterId === reviewChapterFilter;
  });

  if (toRemove.length === 0) return;

  const listLabel =
    reviewFilter === 'wrong' ? '오답 목록' : reviewFilter === 'bookmark' ? '북마크' : '힌트 목록';
  const scopeLabel =
    reviewChapterFilter === 'all' ? '전체 단원' : getChapterLabel(reviewChapterFilter);
  if (
    typeof globalThis.confirm === 'function' &&
    !globalThis.confirm(`${scopeLabel}의 ${listLabel} ${toRemove.length}문항을 모두 삭제할까요?`)
  ) {
    return;
  }

  const removeSet = new Set(toRemove);
  for (const id of toRemove) {
    delete reviewSessions[id];
    delete openInlineNotes[`review-${id}`];
  }

  mutateCurrentProgress((prev) => {
    if (reviewFilter === 'wrong') {
      return { ...prev, wrongIds: prev.wrongIds.filter((id) => !removeSet.has(id)) };
    }
    if (reviewFilter === 'bookmark') {
      return { ...prev, bookmarkIds: prev.bookmarkIds.filter((id) => !removeSet.has(id)) };
    }
    return { ...prev, hintIds: (prev.hintIds || []).filter((id) => !removeSet.has(id)) };
  });

  reviewIndex = 0;
  renderReviewStage();
}

function renderReviewStage() {
  ui.reviewBody.innerHTML = '';
  updateReviewCounts();

  const progress = getCurrentProgress();
  const targetIds =
    reviewFilter === 'wrong'
      ? progress.wrongIds
      : reviewFilter === 'bookmark'
        ? progress.bookmarkIds
        : progress.hintIds || [];
  const questionMap = getAllSubjectQuestionsById();
  const allItems = targetIds.map((id) => questionMap.get(id)).filter(Boolean);
  const items =
    reviewChapterFilter === 'all'
      ? allItems
      : allItems.filter((q) => q.chapterId === reviewChapterFilter);

  if (ui.reviewClearBtn) {
    ui.reviewClearBtn.disabled = items.length === 0;
  }

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    if (reviewChapterFilter !== 'all' && allItems.length > 0) {
      empty.textContent = '선택한 단원에 해당하는 복습 문항이 없습니다. 단원 필터를 "전체 단원"으로 바꿔보세요.';
    } else if (reviewFilter === 'wrong') {
      empty.textContent =
        '저장된 오답 문항이 없습니다. 1·2단계에서 틀린 문항이 여기에 자동으로 모입니다.';
    } else if (reviewFilter === 'bookmark') {
      empty.textContent =
        '북마크한 문항이 없습니다. 각 문항의 ☆ 북마크 버튼을 눌러 추가하세요.';
    } else {
      empty.textContent =
        '힌트를 사용한 문항이 없습니다. 2단계 실전 문제에서 💡 힌트를 누른 문항이 여기에 자동으로 모입니다.';
    }
    ui.reviewBody.appendChild(empty);
    return;
  }

  if (reviewIndex >= items.length) {
    reviewIndex = Math.max(0, items.length - 1);
  }

  const visibleEntries =
    reviewViewMode === 'single'
      ? [{ rawQuestion: items[reviewIndex], displayIdx: reviewIndex }]
      : items.map((rawQuestion, idx) => ({ rawQuestion, displayIdx: idx }));

  visibleEntries.forEach(({ rawQuestion, displayIdx }) => {
    const session = getReviewSession(rawQuestion);
    const question = session.question;
    const paneKey = `review-${question.id}`;

    const card = document.createElement('article');
    card.className = 'question-card';
    const mainCol = document.createElement('div');
    mainCol.className = 'question-main-col';

    const metaRow = document.createElement('div');
    metaRow.className = 'question-meta-row';

    const badges = document.createElement('div');
    badges.className = 'badge-group';

    const idxBadge = document.createElement('span');
    idxBadge.className = 'badge badge-primary';
    idxBadge.textContent = `복습 ${displayIdx + 1} / ${items.length}`;
    badges.appendChild(idxBadge);

    const chBadge = document.createElement('span');
    chBadge.className = 'badge';
    chBadge.textContent = getChapterLabel(question.chapterId);
    badges.appendChild(chBadge);

    const typeBadge = document.createElement('span');
    typeBadge.className = 'badge';
    typeBadge.textContent = getQuestionTypeLabel(question, { showCount: showMultiCountHint });
    badges.appendChild(typeBadge);

    const actions = document.createElement('div');
    actions.className = 'question-actions-inline';
    const noteBtn = createNoteQuickButton(
      question.chapterId,
      question.noteId || null,
      paneKey,
      () => renderReviewStage()
    );
    if (noteBtn) actions.appendChild(noteBtn);
    const diagramBtn = createDiagramQuickButton(question.diagramId);
    if (diagramBtn) actions.appendChild(diagramBtn);
    if (reviewFilter !== 'bookmark') {
      actions.appendChild(createBookmarkButton(question.id, () => renderReviewStage()));
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-item-btn';
    removeBtn.textContent = '✕ 목록에서 삭제';
    removeBtn.addEventListener('click', () => removeFromCurrentReviewList(question.id));
    actions.appendChild(removeBtn);

    metaRow.appendChild(badges);
    metaRow.appendChild(actions);
    mainCol.appendChild(metaRow);

    const prompt = document.createElement('p');
    prompt.className = 'question-prompt';
    prompt.textContent = question.prompt;
    mainCol.appendChild(prompt);

    if (question.type === 'ox') {
      const oxGrid = document.createElement('div');
      oxGrid.className = 'ox-grid';
      for (const value of ['O', 'X']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ox-btn';
        btn.textContent = value;
        btn.disabled = Boolean(session.result);
        if (session.result) {
          if (session.result.correctChoiceIds.includes(value)) btn.classList.add('is-correct');
          else if (session.result.selectedChoiceIds.includes(value)) btn.classList.add('is-wrong');
        }
        btn.addEventListener('click', () => {
          session.selected = [value];
          session.result = gradeQuestion(question, value);
          renderReviewStage();
        });
        oxGrid.appendChild(btn);
      }
      mainCol.appendChild(oxGrid);
    } else {
      const choiceList = document.createElement('div');
      choiceList.className = 'choice-list';

      question.choices.forEach((choice, cIdx) => {
        const isSelected = session.selected.includes(choice.id);
        const label = document.createElement('label');
        label.className = 'choice-option';

        if (session.result) {
          label.classList.add('is-locked');
          if (choice.isCorrect) label.classList.add('is-correct');
          else if (isSelected) label.classList.add('is-wrong');
        } else if (isSelected) {
          label.classList.add('is-selected');
        }

        const input = document.createElement('input');
        input.type = question.type === 'multi_correct' ? 'checkbox' : 'radio';
        input.name = `review-${question.id}`;
        input.value = choice.id;
        input.checked = isSelected;
        input.disabled = Boolean(session.result);

        input.addEventListener('change', () => {
          if (session.result) return;
          if (question.type === 'multi_correct') {
            const next = new Set(session.selected);
            if (input.checked) next.add(choice.id);
            else next.delete(choice.id);
            session.selected = Array.from(next);
          } else {
            session.selected = [choice.id];
          }
          renderReviewStage();
        });

        const num = document.createElement('span');
        num.className = 'choice-number';
        num.textContent = `${cIdx + 1}.`;
        const text = document.createElement('span');
        text.textContent = choice.text;

        label.appendChild(input);
        label.appendChild(num);
        label.appendChild(text);
        choiceList.appendChild(label);
      });
      mainCol.appendChild(choiceList);

      if (!session.result) {
        const checkWrap = document.createElement('div');
        checkWrap.className = 'stage-footer';
        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'btn btn-primary';
        checkBtn.textContent = '정답 확인';
        checkBtn.disabled = session.selected.length === 0;
        checkBtn.addEventListener('click', () => {
          session.result = gradeQuestion(question, session.selected);
          renderReviewStage();
        });
        checkWrap.appendChild(checkBtn);
        mainCol.appendChild(checkWrap);
      }
    }

    if (session.result) {
      const feedback = document.createElement('div');
      feedback.className = `feedback-box ${session.result.isCorrect ? 'is-correct' : 'is-wrong'}`;

      const title = document.createElement('p');
      title.className = 'feedback-title';
      title.textContent = session.result.isCorrect
        ? '복습 정답입니다!'
        : '아직 오답입니다. 해설을 확인하고 다시 풀어보세요.';
      feedback.appendChild(title);

      const summaryText = question.explanation || question.summary;
      if (summaryText) {
        const exp = document.createElement('p');
        exp.className = 'feedback-text';
        exp.textContent = summaryText;
        feedback.appendChild(exp);
      }

      if (question.keyPoint) {
        const kp = document.createElement('div');
        kp.className = 'keypoint-box';
        kp.textContent = `핵심 암기: ${question.keyPoint}`;
        feedback.appendChild(kp);
      }

      if (question.trapPoint) {
        const trap = document.createElement('div');
        trap.className = 'trap-box';
        trap.textContent = `함정 포인트: ${question.trapPoint}`;
        feedback.appendChild(trap);
      }

      if (session.result.choiceReviews.length > 0) {
        feedback.appendChild(renderChoiceReviews(session.result.choiceReviews, session.result.type));
      }

      const actionBar = document.createElement('div');
      actionBar.className = 'stage-footer';

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn-ghost';
      retryBtn.textContent = '다시 풀기';
      retryBtn.addEventListener('click', () => {
        delete reviewSessions[question.id];
        renderReviewStage();
      });
      actionBar.appendChild(retryBtn);

      if (progress.wrongIds.includes(question.id) && session.result.isCorrect) {
        const resolveBtn = document.createElement('button');
        resolveBtn.type = 'button';
        resolveBtn.className = 'btn btn-success';
        resolveBtn.textContent = '오답 목록에서 해제';
        resolveBtn.addEventListener('click', () => {
          delete reviewSessions[question.id];
          removeWrongId(question.id);
          renderReviewStage();
        });
        actionBar.appendChild(resolveBtn);
      }

      if ((progress.hintIds || []).includes(question.id) && session.result.isCorrect) {
        const resolveHintBtn = document.createElement('button');
        resolveHintBtn.type = 'button';
        resolveHintBtn.className = 'btn btn-success';
        resolveHintBtn.textContent = '힌트 목록에서 해제';
        resolveHintBtn.addEventListener('click', () => {
          delete reviewSessions[question.id];
          removeHintId(question.id);
          renderReviewStage();
        });
        actionBar.appendChild(resolveHintBtn);
      }

      feedback.appendChild(actionBar);
      mainCol.appendChild(feedback);
    }

    card.appendChild(mainCol);
    const inlinePane = createInlineNotePane({
      paneKey,
      chapterId: question.chapterId,
      focusNoteId: question.noteId || null,
      onRefresh: () => renderReviewStage(),
    });
    if (inlinePane) {
      card.classList.add('has-side-note');
      card.appendChild(inlinePane);
    }

    ui.reviewBody.appendChild(card);
  });

  if (reviewViewMode === 'single' && items.length > 1) {
    const navFooter = document.createElement('div');
    navFooter.className = 'stage-footer';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'btn btn-ghost';
    prevBtn.textContent = '← 이전 복습 문항';
    prevBtn.disabled = reviewIndex === 0;
    prevBtn.addEventListener('click', () => {
      reviewIndex = Math.max(0, reviewIndex - 1);
      renderReviewStage();
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary';
    nextBtn.textContent = reviewIndex + 1 < items.length ? '다음 복습 문항 →' : '마지막 문항';
    nextBtn.disabled = reviewIndex + 1 >= items.length;
    nextBtn.addEventListener('click', () => {
      reviewIndex = Math.min(items.length - 1, reviewIndex + 1);
      renderReviewStage();
    });

    navFooter.appendChild(prevBtn);
    navFooter.appendChild(nextBtn);
    ui.reviewBody.appendChild(navFooter);
  }
}

// =========================================================
// Stage 4: ⚡ 패턴 스피드 찍기 (1초 직관 훈련)
// =========================================================
function rebuildPatternDeck(shouldShuffle = false) {
  if (!currentSubjectData) {
    patternDeck = [];
    patternIndex = 0;
    patternAnswered = null;
    return;
  }

  const progress = getCurrentProgress();
  const selectedIds = resolveSelectedChapterIds(currentSubjectData, progress);
  const byChapter = filterQuestionsByChapters(currentSubjectData.conceptQuestions, selectedIds);

  const candidates = byChapter
    .map((q) => {
      const auto = detectPatternSignal(q.prompt || '');
      if (!auto.signal) return null;
      const hint = q.patternHint || auto.defaultHint;
      return { ...q, _patternSignal: auto.signal, _patternHint: hint };
    })
    .filter(Boolean);

  const filtered =
    patternFilter === 'all'
      ? candidates
      : candidates.filter((q) => q._patternSignal === patternFilter);

  patternDeck = shouldShuffle ? shuffleArray(filtered) : filtered;
  patternIndex = 0;
  patternAnswered = null;
}

function renderPatternStage() {
  if (!ui.patternBody) return;
  ui.patternBody.innerHTML = '';

  if (patternDeck.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '선택한 테마·필터에 해당하는 패턴 문제가 없습니다. 상단 학습 범위나 필터를 확인하세요.';
    ui.patternBody.appendChild(empty);
    return;
  }

  const rate =
    patternStats.solved > 0 ? Math.round((patternStats.correct / patternStats.solved) * 100) : 0;

  const strip = document.createElement('div');
  strip.className = 'pattern-score-strip';
  strip.innerHTML = `
    <span>진행 <strong>${patternIndex + 1} / ${patternDeck.length}</strong></span>
    <span>정답률 <strong>${rate}%</strong> (${patternStats.correct}/${patternStats.solved})</span>
    <span>🔥 연속 정답 <strong>${patternStats.streak}</strong> (최고 ${patternStats.bestStreak})</span>
  `;
  ui.patternBody.appendChild(strip);

  const item = patternDeck[patternIndex];
  const card = document.createElement('article');
  card.className = 'question-card';

  const badges = document.createElement('div');
  badges.className = 'badge-group';

  const chBadge = document.createElement('span');
  chBadge.className = 'badge';
  chBadge.textContent = getChapterLabel(item.chapterId);
  badges.appendChild(chBadge);

  if (item.priorityTag === 'high_miss') {
    const pBadge = document.createElement('span');
    pBadge.className = 'badge badge-high-miss';
    pBadge.textContent = `🔥 ${item.priorityLabel || '고오답'}`;
    badges.appendChild(pBadge);
  } else if (item.priorityTag === 'high_hit') {
    const pBadge = document.createElement('span');
    pBadge.className = 'badge badge-high-hit';
    pBadge.textContent = `⭐ ${item.priorityLabel || '고정답률'}`;
    badges.appendChild(pBadge);
  }

  if (patternAnswered) {
    const sigBadge = document.createElement('span');
    sigBadge.className = `badge ${
      item._patternSignal === 'likely_false' ? 'badge-pattern-false' : 'badge-pattern-true'
    }`;
    sigBadge.textContent =
      item._patternSignal === 'likely_false'
        ? '🔴 거짓 패턴 (X 유력)'
        : '🔵 참 패턴 (O 유력)';
    badges.appendChild(sigBadge);
  }

  card.appendChild(badges);

  const prompt = document.createElement('p');
  prompt.className = 'question-prompt pattern-prompt';
  if (patternAnswered) {
    prompt.appendChild(buildPatternHighlightedFragment(item.prompt || ''));
  } else {
    prompt.appendChild(buildPatternClueFragment(item.prompt || ''));
  }
  card.appendChild(prompt);

  const handlePick = (pickedOX) => {
    if (patternAnswered) return;
    const isCorrect = pickedOX === item.answer;
    patternAnswered = { pickedOX, isCorrect };
    patternStats.solved += 1;
    if (isCorrect) {
      patternStats.correct += 1;
      patternStats.streak += 1;
      if (patternStats.streak > patternStats.bestStreak) {
        patternStats.bestStreak = patternStats.streak;
      }
    } else {
      patternStats.streak = 0;
    }
    renderPatternStage();
  };

  const btnGrid = document.createElement('div');
  btnGrid.className = 'pattern-choice-grid';

  const oBtn = document.createElement('button');
  oBtn.type = 'button';
  oBtn.className = 'pattern-pick-btn pattern-btn-ox';
  oBtn.disabled = Boolean(patternAnswered);
  oBtn.innerHTML = '<strong>O (참)</strong><span>진하게 표시된 특징이 참(올바른) 패턴</span>';
  if (patternAnswered) {
    if (item.answer === 'O') oBtn.classList.add('is-correct');
    else if (patternAnswered.pickedOX === 'O') oBtn.classList.add('is-wrong');
  }
  oBtn.addEventListener('click', () => handlePick('O'));

  const xBtn = document.createElement('button');
  xBtn.type = 'button';
  xBtn.className = 'pattern-pick-btn pattern-btn-ox';
  xBtn.disabled = Boolean(patternAnswered);
  xBtn.innerHTML = '<strong>X (거짓)</strong><span>진하게 표시된 특징이 거짓(함정) 패턴</span>';
  if (patternAnswered) {
    if (item.answer === 'X') xBtn.classList.add('is-correct');
    else if (patternAnswered.pickedOX === 'X') xBtn.classList.add('is-wrong');
  }
  xBtn.addEventListener('click', () => handlePick('X'));

  btnGrid.appendChild(oBtn);
  btnGrid.appendChild(xBtn);
  card.appendChild(btnGrid);

  if (patternAnswered) {
    const fb = document.createElement('div');
    fb.className = `feedback-box ${patternAnswered.isCorrect ? 'is-correct' : 'is-wrong'}`;

    const fbTitle = document.createElement('p');
    fbTitle.className = 'feedback-title';
    fbTitle.textContent = patternAnswered.isCorrect
      ? `정답입니다! [${item.answer}] (${item._patternSignal === 'likely_false' ? '🔴 거짓 패턴' : '🔵 참 패턴'})`
      : `오답입니다! 정답은 [${item.answer}] (${item._patternSignal === 'likely_false' ? '🔴 거짓 패턴' : '🔵 참 패턴'})입니다.`;
    fb.appendChild(fbTitle);

    if (item._patternHint) {
      const hintLine = document.createElement('p');
      hintLine.className = `pattern-hint-line ${
        item._patternSignal === 'likely_false' ? 'is-pattern-false' : 'is-pattern-true'
      }`;
      hintLine.textContent = item._patternHint;
      fb.appendChild(hintLine);
    }

    if (item.explanation) {
      const exp = document.createElement('p');
      exp.className = 'feedback-text';
      exp.textContent = item.explanation;
      fb.appendChild(exp);
    }

    card.appendChild(fb);
  }

  const footer = document.createElement('div');
  footer.className = 'stage-footer';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn btn-ghost';
  prevBtn.textContent = '← 이전';
  prevBtn.disabled = patternIndex === 0;
  prevBtn.addEventListener('click', () => {
    if (patternIndex > 0) {
      patternIndex -= 1;
      patternAnswered = null;
      renderPatternStage();
    }
  });

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-primary';
  nextBtn.textContent = patternIndex + 1 < patternDeck.length ? '다음 패턴 →' : '처음부터 다시';
  nextBtn.addEventListener('click', () => {
    if (patternIndex + 1 < patternDeck.length) {
      patternIndex += 1;
    } else {
      patternIndex = 0;
    }
    patternAnswered = null;
    renderPatternStage();
  });

  footer.appendChild(prevBtn);
  footer.appendChild(nextBtn);
  card.appendChild(footer);

  ui.patternBody.appendChild(card);
}

// =========================================================
// Mode Switching & Persistence
// =========================================================
function setActiveMode(mode) {
  activeMode = mode;
  for (const tab of ui.modeTabs) {
    const isCurrent = tab.dataset.mode === mode;
    tab.classList.toggle('is-active', isCurrent);
    tab.setAttribute('aria-selected', String(isCurrent));
  }
  for (const [key, panel] of Object.entries(ui.stagePanels)) {
    if (panel) panel.hidden = key !== mode;
  }

  if (mode === 'notes') renderNotesStage();
  else if (mode === 'concept') renderConceptStage();
  else if (mode === 'exam') {
    if (examPaper.length === 0 && examInstantDeck.length === 0) generateNewExamPaper();
    renderExamStage();
  } else if (mode === 'review') renderReviewStage();
  else if (mode === 'pattern') renderPatternStage();
}

function persistSelectedChapters(nextChapterIds) {
  if (!currentSubjectMeta) return;
  appState = updateSubjectProgress(appState, currentSubjectMeta.id, (prev) => ({
    ...prev,
    selectedChapterIds: nextChapterIds,
  }));
  appState = saveAppState(appState);

  renderChapterFilter();
  renderSummary();
  rebuildConceptDeck();
  rebuildPatternDeck();
  generateNewExamPaper();
  if (activeMode === 'notes') renderNotesStage();
  else if (activeMode === 'concept') renderConceptStage();
  else if (activeMode === 'exam') renderExamStage();
  else if (activeMode === 'pattern') renderPatternStage();
}

function handleChapterToggle(chapterId, isChecked) {
  if (!currentSubjectData || !currentSubjectMeta) return;
  const progress = getCurrentProgress();
  const currentIds = resolveSelectedChapterIds(currentSubjectData, progress);
  const nextSet = new Set(currentIds);

  if (isChecked) nextSet.add(chapterId);
  else nextSet.delete(chapterId);

  const ordered = currentSubjectData.chapters
    .map((ch) => ch.id)
    .filter((id) => nextSet.has(id));
  persistSelectedChapters(ordered);
}

async function selectSubject(subjectId) {
  const target = subjectsIndex.find((item) => item.id === subjectId) ?? subjectsIndex[0];
  if (!target) {
    showError('등록된 과목이 없습니다. public/data/subjects.json을 확인하세요.');
    return;
  }

  clearError();
  currentSubjectMeta = target;
  ui.subjectDescription.textContent = target.description || target.title;
  renderSubjectDropdown();

  try {
    currentSubjectData = await loadSubjectData(target.dataPath);
    appState = saveAppState({
      ...appState,
      selectedSubjectId: target.id,
    });
    reviewSessions = {};
    openInlineNotes = {};
    reviewChapterFilter = 'all';
    reviewIndex = 0;
    clearGlobalSearch();
    renderChapterFilter();
    renderReviewChapterSelect();
    renderSummary();
    updateReviewCounts();
    rebuildConceptDeck();
    rebuildPatternDeck(true);
    generateNewExamPaper();
    setActiveMode(activeMode);
  } catch (error) {
    showError(`과목 데이터를 불러오지 못했습니다: ${error.message}`);
  }
}

async function init() {
  applyTheme(loadSavedTheme());

  if (ui.themeToggleBtn) {
    ui.themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  }

  if (ui.globalSearchInput) {
    ui.globalSearchInput.addEventListener('input', () => renderGlobalSearch());
  }

  if (ui.globalSearchClearBtn) {
    ui.globalSearchClearBtn.addEventListener('click', () => clearGlobalSearch());
  }

  try {
    const index = await loadSubjects('./data/subjects.json');
    subjectsIndex = index.subjects;

    const initialSubjectId =
      appState.selectedSubjectId &&
      subjectsIndex.some((s) => s.id === appState.selectedSubjectId)
        ? appState.selectedSubjectId
        : subjectsIndex[0]?.id;

    ui.subjectSelect.addEventListener('change', (event) => {
      selectSubject(event.target.value);
    });

    ui.selectAllBtn.addEventListener('click', () => {
      if (!currentSubjectData) return;
      persistSelectedChapters(currentSubjectData.chapters.map((ch) => ch.id));
    });

    ui.clearAllBtn.addEventListener('click', () => {
      persistSelectedChapters([]);
    });

    for (const tab of ui.modeTabs) {
      tab.addEventListener('click', () => setActiveMode(tab.dataset.mode));
    }

    for (const btn of ui.notesViewBtns) {
      btn.addEventListener('click', () => {
        notesViewMode = btn.dataset.notesView === 'traps' ? 'traps' : 'full';
        for (const item of ui.notesViewBtns) {
          item.classList.toggle('is-active', item === btn);
        }
        renderNotesStage();
      });
    }

    if (ui.notesExpandAllBtn) {
      ui.notesExpandAllBtn.addEventListener('click', () => {
        for (const el of ui.notesBody.querySelectorAll('.note-chapter-accordion')) {
          el.open = true;
        }
      });
    }

    if (ui.notesCollapseAllBtn) {
      ui.notesCollapseAllBtn.addEventListener('click', () => {
        for (const el of ui.notesBody.querySelectorAll('.note-chapter-accordion')) {
          el.open = false;
        }
      });
    }

    for (const btn of ui.conceptFilterBtns) {
      btn.addEventListener('click', () => {
        conceptFilter = btn.dataset.conceptFilter;
        for (const item of ui.conceptFilterBtns) {
          item.classList.toggle('is-active', item === btn);
        }
        rebuildConceptDeck();
        renderConceptStage();
      });
    }

    if (ui.conceptUnmasteredBtn) {
      ui.conceptUnmasteredBtn.addEventListener('click', () => {
        conceptUnmasteredOnly = !conceptUnmasteredOnly;
        ui.conceptUnmasteredBtn.classList.toggle('is-active', conceptUnmasteredOnly);
        ui.conceptUnmasteredBtn.setAttribute('aria-pressed', String(conceptUnmasteredOnly));
        rebuildConceptDeck();
        renderConceptStage();
      });
    }

    if (ui.conceptShuffleBtn) {
      ui.conceptShuffleBtn.addEventListener('click', () => {
        conceptShuffled = true;
        rebuildConceptDeck();
        renderConceptStage();
      });
    }

    for (const btn of ui.examModeBtns) {
      btn.addEventListener('click', () => {
        examMode = btn.dataset.examMode === 'batch' ? 'batch' : 'instant';
        for (const item of ui.examModeBtns) {
          item.classList.toggle('is-active', item === btn);
        }
        renderExamStage();
      });
    }

    if (ui.toggleMultiCountBtn) {
      ui.toggleMultiCountBtn.addEventListener('click', () => {
        showMultiCountHint = !showMultiCountHint;
        ui.toggleMultiCountBtn.textContent = showMultiCountHint
          ? '정답 개수 표시: ON'
          : '정답 개수 표시: OFF';
        ui.toggleMultiCountBtn.setAttribute('aria-pressed', String(showMultiCountHint));
        ui.toggleMultiCountBtn.classList.toggle('btn-secondary', showMultiCountHint);
        ui.toggleMultiCountBtn.classList.toggle('btn-ghost', !showMultiCountHint);
        if (activeMode === 'exam') renderExamStage();
        else if (activeMode === 'review') renderReviewStage();
      });
    }

    ui.newExamBtn.addEventListener('click', () => {
      generateNewExamPaper();
      renderExamStage();
    });

    for (const btn of ui.reviewFilterBtns) {
      btn.addEventListener('click', () => {
        reviewFilter = btn.dataset.reviewFilter;
        reviewIndex = 0;
        for (const item of ui.reviewFilterBtns) {
          item.classList.toggle('is-active', item === btn);
        }
        renderReviewStage();
      });
    }

    for (const btn of ui.reviewViewBtns) {
      btn.addEventListener('click', () => {
        reviewViewMode = btn.dataset.reviewView === 'list' ? 'list' : 'single';
        reviewIndex = 0;
        for (const item of ui.reviewViewBtns) {
          item.classList.toggle('is-active', item === btn);
        }
        renderReviewStage();
      });
    }

    if (ui.reviewChapterSelect) {
      ui.reviewChapterSelect.addEventListener('change', () => {
        reviewChapterFilter = ui.reviewChapterSelect.value || 'all';
        reviewIndex = 0;
        renderReviewStage();
      });
    }

    if (ui.reviewClearBtn) {
      ui.reviewClearBtn.addEventListener('click', () => clearCurrentReviewList());
    }

    for (const btn of ui.patternFilterBtns) {
      btn.addEventListener('click', () => {
        patternFilter = btn.dataset.patternFilter || 'all';
        for (const b of ui.patternFilterBtns) {
          b.classList.toggle('is-active', b === btn);
        }
        rebuildPatternDeck(true);
        renderPatternStage();
      });
    }

    if (ui.patternShuffleBtn) {
      ui.patternShuffleBtn.addEventListener('click', () => {
        rebuildPatternDeck(true);
        renderPatternStage();
      });
    }

    if (ui.patternResetBtn) {
      ui.patternResetBtn.addEventListener('click', () => {
        patternStats = { solved: 0, correct: 0, streak: 0, bestStreak: 0 };
        patternIndex = 0;
        patternAnswered = null;
        renderPatternStage();
      });
    }

    if (ui.noteModalClose && ui.noteModal) {
      ui.noteModalClose.addEventListener('click', () => {
        if (typeof ui.noteModal.close === 'function') ui.noteModal.close();
        else ui.noteModal.removeAttribute('open');
      });

      ui.noteModal.addEventListener('click', (event) => {
        if (event.target === ui.noteModal) {
          if (typeof ui.noteModal.close === 'function') ui.noteModal.close();
          else ui.noteModal.removeAttribute('open');
        }
      });
    }

    document.addEventListener('keydown', (event) => {
      if (activeMode !== 'concept') return;
      if (ui.noteModal?.open) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (conceptDeck.length === 0) return;

      const question = conceptDeck[conceptIndex];
      if (!question) return;

      if (!conceptCurrentResult) {
        if (question.type === 'ox') {
          if (event.key === 'o' || event.key === 'O') {
            event.preventDefault();
            const result = gradeQuestion(question, 'O');
            conceptCurrentResult = result;
            if (result.isCorrect) markConceptCompleted(question.id);
            else addWrongIds(question.id);
            renderConceptStage();
          } else if (event.key === 'x' || event.key === 'X') {
            event.preventDefault();
            const result = gradeQuestion(question, 'X');
            conceptCurrentResult = result;
            if (result.isCorrect) markConceptCompleted(question.id);
            else addWrongIds(question.id);
            renderConceptStage();
          }
        } else if (Array.isArray(question.choices) && ['1', '2', '3', '4'].includes(event.key)) {
          const picked = question.choices[Number(event.key) - 1];
          if (picked) {
            event.preventDefault();
            const result = gradeQuestion(question, picked.id);
            conceptCurrentResult = result;
            if (result.isCorrect) markConceptCompleted(question.id);
            else addWrongIds(question.id);
            renderConceptStage();
          }
        }
      } else if (event.key === 'Enter' || event.key === 'ArrowRight') {
        if (conceptIndex + 1 < conceptDeck.length) {
          event.preventDefault();
          conceptIndex += 1;
          conceptCurrentResult = null;
          renderConceptStage();
        }
      }

      if (event.key === 'ArrowLeft' && conceptIndex > 0) {
        event.preventDefault();
        conceptIndex -= 1;
        conceptCurrentResult = null;
        renderConceptStage();
      }
    });

    await selectSubject(initialSubjectId);
  } catch (error) {
    showError(`과목 목록을 불러오지 못했습니다: ${error.message}`);
  }
}

init();
