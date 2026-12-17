import { loadSubjectData, loadSubjects } from './dataLoader.js?v=20261218-04';
import {
  filterQuestionsByChapters,
  gradeBlankInput,
  gradeQuestion,
  shuffleArray,
  shuffleQuestionChoices,
} from './quizEngine.js?v=20261218-04';
import {
  getSubjectProgress,
  loadAppState,
  saveAppState,
  updateSubjectProgress,
} from './storage.js?v=20261218-04';

const THEME_STORAGE_KEY = 'exam-drill-app:theme';

const ui = {
  appTitle: document.getElementById('app-title'),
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
  statBlanks: document.getElementById('stat-blanks'),
  statEssays: document.getElementById('stat-essays'),
  statSaved: document.getElementById('stat-saved'),
  statusBanner: document.getElementById('status-banner'),
  modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
  reviewBadge: document.getElementById('review-badge'),
  stagePanels: {
    'cheat-sheet': document.getElementById('stage-cheat-sheet'),
    'blank-choice': document.getElementById('stage-blank-choice'),
    'blank-input': document.getElementById('stage-blank-input'),
    essay: document.getElementById('stage-essay'),
    review: document.getElementById('stage-review'),
  },
  cheatSheetBody: document.getElementById('cheat-sheet-body'),
  goBlankChoiceBtn: document.getElementById('go-blank-choice-btn'),
  bcFilterBtns: Array.from(document.querySelectorAll('[data-bc-filter]')),
  bcUnmasteredBtn: document.getElementById('bc-unmastered-btn'),
  bcFastAdvanceBtn: document.getElementById('bc-fast-advance-btn'),
  bcShuffleBtn: document.getElementById('bc-shuffle-btn'),
  blankChoiceBody: document.getElementById('blank-choice-body'),
  biFilterBtns: Array.from(document.querySelectorAll('[data-bi-filter]')),
  biUnmasteredBtn: document.getElementById('bi-unmastered-btn'),
  biFastAdvanceBtn: document.getElementById('bi-fast-advance-btn'),
  biShuffleBtn: document.getElementById('bi-shuffle-btn'),
  blankInputBody: document.getElementById('blank-input-body'),
  essayFilterBtns: Array.from(document.querySelectorAll('[data-essay-filter]')),
  cloakLevelBtns: Array.from(document.querySelectorAll('[data-cloak-level]')),
  essayRerollCloakBtn: document.getElementById('essay-reroll-cloak-btn'),
  essayExpandAllBtn: document.getElementById('essay-expand-all-btn'),
  essayCollapseAllBtn: document.getElementById('essay-collapse-all-btn'),
  essayBody: document.getElementById('essay-body'),
  reviewFilterBtns: Array.from(document.querySelectorAll('[data-review-filter]')),
  reviewViewBtns: Array.from(document.querySelectorAll('[data-review-view]')),
  reviewChapterSelect: document.getElementById('review-chapter-select'),
  reviewClearBtn: document.getElementById('review-clear-btn'),
  reviewWrongCount: document.getElementById('review-wrong-count'),
  reviewBookmarkCount: document.getElementById('review-bookmark-count'),
  reviewBody: document.getElementById('review-body'),
};

let appState = loadAppState();
let subjectsIndex = [];
let currentSubjectMeta = null;
let currentSubjectData = null;

// UI 세션 상태
let activeMode = 'cheat-sheet';
let checkedEssayKeywords = new Set();
let fastAdvance = false;
let autoAdvanceTimer = null;

function clearAutoAdvance() {
  if (autoAdvanceTimer) {
    clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

function syncFastAdvanceButtons() {
  const label = fastAdvance ? '⚡ 빠른 넘기기: ON' : '⚡ 빠른 넘기기: OFF';
  for (const btn of [ui.bcFastAdvanceBtn, ui.biFastAdvanceBtn]) {
    if (!btn) continue;
    btn.textContent = label;
    btn.classList.toggle('is-active', fastAdvance);
    btn.setAttribute('aria-pressed', String(fastAdvance));
  }
}

// 1. 빈칸 선택 상태
let bcFilter = 'all'; // 'all' | 'high'
let bcUnmasteredOnly = false;
let bcShuffled = false;
let bcDeck = [];
let bcIndex = 0;
let bcCurrentResult = null;

// 2. 공식·순서 블록 조합 (또는 빈칸 직접 채우기 폴백) 상태
let biFilter = 'all'; // 'all' | 'high'
let biUnmasteredOnly = false;
let biShuffled = false;
let biDeck = [];
let biIndex = 0;
let biCurrentResult = null;
let fbSelectedIds = [];
let fbDragPayload = null;

// 3. 서술형 점진적 가림막 상태
let essayFilter = 'all'; // 'all' | 'unmastered'
let essayCloakLevel = 1; // 1: 랜덤 핵심 가림 | 2: 칸별 가림 | 3: 완전 백지
let essayCloakSeed = 1;
let revealedCloaks = new Set();
let openEssayIds = new Set();

// 4. 오답노트 상태
let reviewFilter = 'wrong'; // 'wrong' | 'bookmark'
let reviewViewMode = 'single'; // 'single' | 'list'
let reviewChapterFilter = 'all';
let reviewIndex = 0;
let reviewSessions = {}; // { [id]: { item, kind, result } }

function createEl(tag, className, textContent) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (textContent !== undefined && textContent !== null) {
    el.textContent = textContent;
  }
  return el;
}

function getCurrentSubjectId() {
  return currentSubjectMeta?.id ?? null;
}

function getCurrentProgress() {
  const subjectId = getCurrentSubjectId();
  return getSubjectProgress(appState, subjectId);
}

function mutateCurrentProgress(updater) {
  const subjectId = getCurrentSubjectId();
  if (!subjectId) return;
  appState = updateSubjectProgress(appState, subjectId, updater);
  appState = saveAppState(appState);
}

function getAllChapterIds() {
  return (currentSubjectData?.chapters ?? []).map((c) => c.id);
}

function getSelectedChapterIds() {
  const allIds = getAllChapterIds();
  const saved = getCurrentProgress().selectedChapterIds;
  if (!Array.isArray(saved)) return allIds;
  const validSet = new Set(allIds);
  return saved.filter((id) => validSet.has(id));
}

function getChapterTitle(chapterId) {
  const found = (currentSubjectData?.chapters ?? []).find((c) => c.id === chapterId);
  return found ? found.title : chapterId;
}

function showBanner(message, type = 'info') {
  if (!message) {
    ui.statusBanner.hidden = true;
    ui.statusBanner.textContent = '';
    return;
  }
  ui.statusBanner.hidden = false;
  ui.statusBanner.className = `status-banner status-${type}`;
  ui.statusBanner.textContent = message;
}

function applyTheme(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  ui.themeToggleBtn.setAttribute('aria-pressed', String(resolved === 'dark'));
  ui.themeToggleBtn.textContent = resolved === 'dark' ? '☀️ 라이트 모드' : '🌙 다크 모드';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, resolved);
  } catch {
    // ignore
  }
}

function initTheme() {
  let saved = 'light';
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  } catch {
    saved = 'light';
  }
  applyTheme(saved);
}

/**
 * 문장의 빈칸('____' 또는 '{{blank}}')을 강조 슬롯으로 안전하게 렌더링한다.
 */
function renderBlankPrompt(container, prompt, filledAnswer = null) {
  container.textContent = '';
  const text = String(prompt ?? '');
  const parts = text.split(/(____|\{\{blank\}\})/g);
  if (parts.length === 1) {
    container.textContent = text;
    return;
  }
  for (const part of parts) {
    if (part === '____' || part === '{{blank}}') {
      const slot = createEl(
        'span',
        filledAnswer ? 'blank-slot is-filled' : 'blank-slot',
        filledAnswer ? filledAnswer : '____'
      );
      container.appendChild(slot);
    } else if (part) {
      container.appendChild(document.createTextNode(part));
    }
  }
}

function toggleBookmark(itemId) {
  if (!itemId) return;
  mutateCurrentProgress((prev) => {
    const set = new Set(prev.bookmarkIds);
    if (set.has(itemId)) set.delete(itemId);
    else set.add(itemId);
    return { ...prev, bookmarkIds: Array.from(set) };
  });
}

function toggleWrong(itemId, forceState = null) {
  if (!itemId) return;
  mutateCurrentProgress((prev) => {
    const set = new Set(prev.wrongIds);
    const counts = { ...(prev.wrongCounts ?? {}) };
    const shouldAdd = forceState === null ? !set.has(itemId) : Boolean(forceState);
    if (shouldAdd) {
      set.add(itemId);
      counts[itemId] = (counts[itemId] || 0) + 1;
    } else {
      set.delete(itemId);
    }
    return { ...prev, wrongIds: Array.from(set), wrongCounts: counts };
  });
}

function createWrongCountBadge(itemId) {
  const count = getCurrentProgress().wrongCounts?.[itemId] || 0;
  if (count <= 0) return null;
  return createEl('span', 'badge badge-wrong-count', `❌ 오답 ${count}회`);
}

function createBookmarkButton(itemId, onChange) {
  const isBookmarked = getCurrentProgress().bookmarkIds.includes(itemId);
  const btn = createEl(
    'button',
    `btn btn-icon ${isBookmarked ? 'is-bookmarked' : ''}`,
    isBookmarked ? '★ 북마크됨' : '☆ 북마크'
  );
  btn.type = 'button';
  btn.addEventListener('click', () => {
    toggleBookmark(itemId);
    renderSummary();
    if (typeof onChange === 'function') onChange();
  });
  return btn;
}

function renderChapterFilter() {
  ui.chapterList.textContent = '';
  const chapters = currentSubjectData?.chapters ?? [];
  if (chapters.length === 0) {
    ui.chapterList.appendChild(createEl('p', 'muted', '표시할 단원이 없습니다.'));
    return;
  }

  const selectedSet = new Set(getSelectedChapterIds());
  const blanks = currentSubjectData?.blankQuestions ?? [];
  const essays = currentSubjectData?.essayQuestions ?? [];

  for (const ch of chapters) {
    const bCount = blanks.filter((q) => q.chapterId === ch.id).length;
    const eCount = essays.filter((q) => q.chapterId === ch.id).length;

    const label = createEl('label', 'chapter-chip');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = ch.id;
    cb.checked = selectedSet.has(ch.id);
    cb.addEventListener('change', () => {
      const current = new Set(getSelectedChapterIds());
      if (cb.checked) current.add(ch.id);
      else current.delete(ch.id);
      mutateCurrentProgress((prev) => ({ ...prev, selectedChapterIds: Array.from(current) }));
      onScopeChanged();
    });

    const textWrap = createEl('span', 'chapter-chip-text');
    textWrap.appendChild(createEl('strong', '', ch.title));
    textWrap.appendChild(createEl('small', 'muted', `빈칸 ${bCount} · 서술형 ${eCount}`));

    label.appendChild(cb);
    label.appendChild(textWrap);
    ui.chapterList.appendChild(label);
  }
}

function renderSummary() {
  const totalChapters = (currentSubjectData?.chapters ?? []).length;
  const selectedIds = getSelectedChapterIds();
  const blanks = filterQuestionsByChapters(currentSubjectData?.blankQuestions ?? [], selectedIds);
  const essays = filterQuestionsByChapters(currentSubjectData?.essayQuestions ?? [], selectedIds);
  const progress = getCurrentProgress();

  ui.statChapters.textContent = `${selectedIds.length} / ${totalChapters}`;
  ui.statBlanks.textContent = `${blanks.length}문항`;
  ui.statEssays.textContent = `${essays.length}문항`;
  ui.statSaved.textContent = `오답 ${progress.wrongIds.length} · 북마크 ${progress.bookmarkIds.length}`;

  const totalReview = progress.wrongIds.length + progress.bookmarkIds.length;
  ui.reviewBadge.textContent = String(totalReview);
  ui.reviewWrongCount.textContent = String(progress.wrongIds.length);
  ui.reviewBookmarkCount.textContent = String(progress.bookmarkIds.length);
}

function updateReviewChapterOptions() {
  const chapters = currentSubjectData?.chapters ?? [];
  const prev = reviewChapterFilter;
  ui.reviewChapterSelect.textContent = '';
  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = '전체 단원';
  ui.reviewChapterSelect.appendChild(allOpt);

  for (const ch of chapters) {
    const opt = document.createElement('option');
    opt.value = ch.id;
    opt.textContent = ch.title;
    ui.reviewChapterSelect.appendChild(opt);
  }
  ui.reviewChapterSelect.value = chapters.some((c) => c.id === prev) ? prev : 'all';
  reviewChapterFilter = ui.reviewChapterSelect.value;
}

function setActiveMode(mode) {
  activeMode = mode;
  for (const tab of ui.modeTabs) {
    const isTarget = tab.dataset.mode === mode;
    tab.classList.toggle('is-active', isTarget);
    tab.setAttribute('aria-selected', String(isTarget));
  }
  for (const [key, panel] of Object.entries(ui.stagePanels)) {
    panel.hidden = key !== mode;
  }
  renderActiveStage();
}

function rebuildBlankChoiceDeck() {
  const selectedIds = getSelectedChapterIds();
  const completedSet = new Set(getCurrentProgress().completedConceptIds);
  let pool = filterQuestionsByChapters(currentSubjectData?.blankQuestions ?? [], selectedIds)
    .filter((q) => Array.isArray(q.choices) && q.choices.length >= 2);

  if (bcFilter === 'high') {
    pool = pool.filter((q) => q.priority === 'high');
  }
  if (bcUnmasteredOnly) {
    pool = pool.filter((q) => !completedSet.has(q.id));
  }
  if (bcShuffled) {
    pool = shuffleArray(pool);
  }
  bcDeck = pool.map((q) => shuffleQuestionChoices({ ...q, type: 'blank_choice' }));
  bcIndex = 0;
  bcCurrentResult = null;
}

function rebuildBlankInputDeck() {
  const selectedIds = getSelectedChapterIds();
  const completedSet = new Set(getCurrentProgress().completedConceptIds);
  const formulaList = currentSubjectData?.formulaBlocks ?? [];

  if (formulaList.length > 0) {
    let pool = filterQuestionsByChapters(formulaList, selectedIds).filter(
      (q) => Array.isArray(q.answerBlocks) && q.answerBlocks.length > 0
    );
    if (biFilter === 'high') {
      pool = pool.filter((q) => q.priority === 'high');
    }
    if (biUnmasteredOnly) {
      pool = pool.filter((q) => !completedSet.has(q.id));
    }
    if (biShuffled) {
      pool = shuffleArray(pool);
    }
    biDeck = pool.map((q) => {
      const tokens = [...q.answerBlocks, ...(q.distractors ?? [])].map((text, idx) => ({
        uid: `${q.id}-t${idx}`,
        text,
      }));
      return {
        ...q,
        type: 'formula_block',
        poolTokens: shuffleArray(tokens),
      };
    });
    biIndex = 0;
    biCurrentResult = null;
    fbSelectedIds = [];
    return;
  }

  let pool = filterQuestionsByChapters(currentSubjectData?.blankQuestions ?? [], selectedIds)
    .filter((q) => Boolean(q.answer));

  if (biFilter === 'high') {
    pool = pool.filter((q) => q.priority === 'high');
  }
  if (biUnmasteredOnly) {
    pool = pool.filter((q) => !completedSet.has(q.id));
  }
  if (biShuffled) {
    pool = shuffleArray(pool);
  }
  biDeck = pool.map((q) => ({ ...q, type: 'blank_input' }));
  biIndex = 0;
  biCurrentResult = null;
  fbSelectedIds = [];
}

function renderBlankChoiceStage() {
  ui.blankChoiceBody.textContent = '';
  if (!currentSubjectData) {
    ui.blankChoiceBody.appendChild(createEl('p', 'muted', '등록된 과목이 없습니다.'));
    return;
  }
  if (bcDeck.length === 0) {
    ui.blankChoiceBody.appendChild(
      createEl('p', 'muted', '선택된 범위/필터에 해당하는 빈칸 선택 문항이 없습니다.')
    );
    return;
  }

  const q = bcDeck[bcIndex];
  const progress = getCurrentProgress();
  const isCompleted = progress.completedConceptIds.includes(q.id);

  const meta = createEl('div', 'question-meta');
  const leftMeta = createEl('div', 'meta-badges');
  leftMeta.appendChild(createEl('span', 'badge badge-chapter', getChapterTitle(q.chapterId)));
  if (q.priority === 'high') {
    leftMeta.appendChild(createEl('span', 'badge badge-priority', '★ 시험 강조'));
  }
  if (isCompleted) {
    leftMeta.appendChild(createEl('span', 'badge badge-done', '완료'));
  }
  const bcWrongBadge = createWrongCountBadge(q.id);
  if (bcWrongBadge) leftMeta.appendChild(bcWrongBadge);
  leftMeta.appendChild(createEl('span', 'muted', `${bcIndex + 1} / ${bcDeck.length}`));
  meta.appendChild(leftMeta);

  const rightMeta = createEl('div', 'meta-actions');
  rightMeta.appendChild(createBookmarkButton(q.id, () => renderBlankChoiceStage()));
  meta.appendChild(rightMeta);

  const card = createEl('div', 'question-card');
  card.appendChild(meta);

  const promptEl = createEl('p', 'question-prompt');
  renderBlankPrompt(promptEl, q.prompt, bcCurrentResult ? q.answer : null);
  card.appendChild(promptEl);

  const choiceList = createEl('div', 'choice-list');
  const labels = ['①', '②', '③', '④', '⑤'];
  q.choices.forEach((choice, idx) => {
    const btn = createEl('button', 'choice-btn');
    btn.type = 'button';
    btn.disabled = Boolean(bcCurrentResult);

    if (bcCurrentResult) {
      const review = bcCurrentResult.choiceReviews.find((r) => r.id === choice.id);
      if (review?.isCorrect) btn.classList.add('is-correct');
      else if (review?.isSelected) btn.classList.add('is-wrong');
    }

    btn.appendChild(createEl('span', 'choice-num', labels[idx] ?? `${idx + 1}.`));
    btn.appendChild(createEl('span', 'choice-text', choice.text));

    btn.addEventListener('click', () => {
      clearAutoAdvance();
      bcCurrentResult = gradeQuestion(q, [choice.id]);
      mutateCurrentProgress((prev) => {
        const completed = new Set(prev.completedConceptIds);
        const wrong = new Set(prev.wrongIds);
        const counts = { ...(prev.wrongCounts ?? {}) };
        if (bcCurrentResult.isCorrect) {
          completed.add(q.id);
        } else {
          wrong.add(q.id);
          counts[q.id] = (counts[q.id] || 0) + 1;
        }
        return {
          ...prev,
          completedConceptIds: Array.from(completed),
          wrongIds: Array.from(wrong),
          wrongCounts: counts,
        };
      });
      renderSummary();
      renderBlankChoiceStage();

      if (fastAdvance && bcIndex < bcDeck.length - 1) {
        autoAdvanceTimer = setTimeout(() => {
          autoAdvanceTimer = null;
          if (activeMode !== 'blank-choice') return;
          bcIndex = Math.min(bcDeck.length - 1, bcIndex + 1);
          bcCurrentResult = null;
          renderBlankChoiceStage();
        }, 1000);
      }
    });

    choiceList.appendChild(btn);
  });
  card.appendChild(choiceList);

  if (bcCurrentResult) {
    const fb = createEl(
      'div',
      `feedback-box ${bcCurrentResult.isCorrect ? 'is-correct' : 'is-wrong'}`
    );
    fb.appendChild(
      createEl(
        'strong',
        '',
        bcCurrentResult.isCorrect
          ? `정답입니다! (${q.answer})${fastAdvance && bcIndex < bcDeck.length - 1 ? ' — 1초 후 다음 문제' : ''}`
          : `오답입니다. 정답: ${q.answer}${fastAdvance && bcIndex < bcDeck.length - 1 ? ' — 1초 후 다음 문제' : ''}`
      )
    );
    if (!fastAdvance) {
      if (q.explanation) fb.appendChild(createEl('p', '', q.explanation));
      if (q.sourceHint) fb.appendChild(createEl('p', 'muted small-hint', `출처: ${q.sourceHint}`));
    }
    card.appendChild(fb);
  }

  const nav = createEl('div', 'question-nav');
  const prevBtn = createEl('button', 'btn btn-ghost btn-nav', '← 이전 문제');
  prevBtn.type = 'button';
  prevBtn.disabled = bcIndex === 0;
  prevBtn.addEventListener('click', () => {
    clearAutoAdvance();
    bcIndex = Math.max(0, bcIndex - 1);
    bcCurrentResult = null;
    renderBlankChoiceStage();
  });

  const nextBtn = createEl('button', 'btn btn-primary btn-nav', '다음 문제 →');
  nextBtn.type = 'button';
  nextBtn.disabled = bcIndex >= bcDeck.length - 1;
  nextBtn.addEventListener('click', () => {
    clearAutoAdvance();
    bcIndex = Math.min(bcDeck.length - 1, bcIndex + 1);
    bcCurrentResult = null;
    renderBlankChoiceStage();
  });

  nav.appendChild(prevBtn);
  nav.appendChild(nextBtn);
  card.appendChild(nav);
  ui.blankChoiceBody.appendChild(card);
}

function submitBlankInput(q, rawValue) {
  const result = gradeBlankInput(q, rawValue);
  biCurrentResult = result;
  mutateCurrentProgress((prev) => {
    const completed = new Set(prev.completedConceptIds);
    const wrong = new Set(prev.wrongIds);
    if (result.isCorrect) {
      completed.add(q.id);
    } else {
      wrong.add(q.id);
    }
    return {
      ...prev,
      completedConceptIds: Array.from(completed),
      wrongIds: Array.from(wrong),
    };
  });
  renderSummary();
  renderBlankInputStage();
}

function renderFormulaBlockCard(q) {
  const progress = getCurrentProgress();
  const isCompleted = progress.completedConceptIds.includes(q.id);
  const tokenMap = new Map((q.poolTokens ?? []).map((t) => [t.uid, t]));

  const card = createEl('div', 'question-card');
  const meta = createEl('div', 'question-meta');
  const leftMeta = createEl('div', 'meta-badges');
  leftMeta.appendChild(createEl('span', 'badge badge-chapter', getChapterTitle(q.chapterId)));
  if (q.priority === 'high') {
    leftMeta.appendChild(createEl('span', 'badge badge-priority', '★ 시험 강조'));
  }
  if (isCompleted) {
    leftMeta.appendChild(createEl('span', 'badge badge-done', '완료'));
  }
  const fbWrongBadge = createWrongCountBadge(q.id);
  if (fbWrongBadge) leftMeta.appendChild(fbWrongBadge);
  leftMeta.appendChild(createEl('span', 'muted', `${biIndex + 1} / ${biDeck.length}`));
  meta.appendChild(leftMeta);

  const rightMeta = createEl('div', 'meta-actions');
  rightMeta.appendChild(createBookmarkButton(q.id, () => renderBlankInputStage()));
  meta.appendChild(rightMeta);
  card.appendChild(meta);

  if (q.title) card.appendChild(createEl('h3', 'essay-prompt', q.title));
  card.appendChild(createEl('p', 'muted', q.prompt));

  // 조합 슬롯 (드롭존)
  const dropzone = createEl('div', 'formula-dropzone');
  if (q.prefix) {
    dropzone.appendChild(createEl('span', 'formula-prefix', q.prefix));
  }

  dropzone.addEventListener('dragover', (e) => {
    if (biCurrentResult) return;
    e.preventDefault();
    dropzone.classList.add('is-drag-over');
  });
  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-drag-over');
  });
  dropzone.addEventListener('drop', (e) => {
    if (biCurrentResult) return;
    e.preventDefault();
    dropzone.classList.remove('is-drag-over');
    if (!fbDragPayload) return;
    const { uid, source } = fbDragPayload;
    fbDragPayload = null;
    if (source === 'palette' && !fbSelectedIds.includes(uid)) {
      fbSelectedIds = [...fbSelectedIds, uid];
      renderBlankInputStage();
    }
  });

  if (fbSelectedIds.length === 0) {
    dropzone.appendChild(
      createEl('span', 'formula-placeholder', '아래 블록을 클릭하거나 여기로 드래그해 공식을 조립하세요')
    );
  } else {
    fbSelectedIds.forEach((uid, idx) => {
      const token = tokenMap.get(uid);
      if (!token) return;
      const chip = createEl('button', 'formula-chip is-placed', token.text);
      chip.type = 'button';
      chip.draggable = !biCurrentResult;
      chip.disabled = Boolean(biCurrentResult);
      chip.title = '클릭하면 제거, 드래그하면 순서 이동';
      chip.addEventListener('click', () => {
        if (biCurrentResult) return;
        fbSelectedIds = fbSelectedIds.filter((id) => id !== uid);
        renderBlankInputStage();
      });
      chip.addEventListener('dragstart', () => {
        fbDragPayload = { uid, source: 'slot', index: idx };
      });
      chip.addEventListener('dragover', (e) => {
        if (biCurrentResult) return;
        e.preventDefault();
      });
      chip.addEventListener('drop', (e) => {
        if (biCurrentResult) return;
        e.preventDefault();
        e.stopPropagation();
        if (!fbDragPayload) return;
        const { uid: dragUid, source } = fbDragPayload;
        fbDragPayload = null;
        const next = fbSelectedIds.filter((id) => id !== dragUid);
        const insertAt = source === 'slot' ? next.indexOf(uid) : idx;
        if (insertAt >= 0) next.splice(insertAt, 0, dragUid);
        else next.push(dragUid);
        fbSelectedIds = next;
        renderBlankInputStage();
      });
      dropzone.appendChild(chip);
    });
  }
  card.appendChild(dropzone);

  // 아래 기호 블록 팔레트
  const palette = createEl('div', 'formula-palette');
  const remaining = (q.poolTokens ?? []).filter((t) => !fbSelectedIds.includes(t.uid));
  if (remaining.length === 0) {
    palette.appendChild(createEl('span', 'muted', '모든 블록을 배치했습니다. 위 블록을 클릭해 뺄 수 있습니다.'));
  } else {
    for (const token of remaining) {
      const chip = createEl('button', 'formula-chip', token.text);
      chip.type = 'button';
      chip.draggable = !biCurrentResult;
      chip.disabled = Boolean(biCurrentResult);
      chip.addEventListener('click', () => {
        if (biCurrentResult) return;
        fbSelectedIds = [...fbSelectedIds, token.uid];
        renderBlankInputStage();
      });
      chip.addEventListener('dragstart', () => {
        fbDragPayload = { uid: token.uid, source: 'palette' };
      });
      palette.appendChild(chip);
    }
  }
  card.appendChild(palette);

  // 액션 버튼
  const actions = createEl('div', 'formula-actions');
  const checkBtn = createEl('button', 'btn btn-primary', '조합 채점하기');
  checkBtn.type = 'button';
  checkBtn.disabled = Boolean(biCurrentResult) || fbSelectedIds.length === 0;
  checkBtn.addEventListener('click', () => {
    clearAutoAdvance();
    const userTexts = fbSelectedIds.map((uid) => tokenMap.get(uid)?.text ?? '');
    const expected = q.answerBlocks.join(q.joiner);
    const actual = userTexts.join(q.joiner);
    const isCorrect =
      userTexts.length === q.answerBlocks.length &&
      userTexts.every((t, i) => t === q.answerBlocks[i]);
    biCurrentResult = { isCorrect, actual, expected };
    mutateCurrentProgress((prev) => {
      const completed = new Set(prev.completedConceptIds);
      const wrong = new Set(prev.wrongIds);
      const counts = { ...(prev.wrongCounts ?? {}) };
      if (isCorrect) {
        completed.add(q.id);
      } else {
        wrong.add(q.id);
        counts[q.id] = (counts[q.id] || 0) + 1;
      }
      return {
        ...prev,
        completedConceptIds: Array.from(completed),
        wrongIds: Array.from(wrong),
        wrongCounts: counts,
      };
    });
    renderSummary();
    renderBlankInputStage();

    if (fastAdvance && biIndex < biDeck.length - 1) {
      autoAdvanceTimer = setTimeout(() => {
        autoAdvanceTimer = null;
        if (activeMode !== 'blank-input') return;
        biIndex = Math.min(biDeck.length - 1, biIndex + 1);
        biCurrentResult = null;
        fbSelectedIds = [];
        renderBlankInputStage();
      }, 1000);
    }
  });

  const resetBtn = createEl('button', 'btn btn-ghost', '↺ 다시 조립');
  resetBtn.type = 'button';
  resetBtn.addEventListener('click', () => {
    clearAutoAdvance();
    fbSelectedIds = [];
    biCurrentResult = null;
    renderBlankInputStage();
  });

  actions.appendChild(checkBtn);
  actions.appendChild(resetBtn);
  card.appendChild(actions);

  if (biCurrentResult) {
    const fb = createEl('div', `feedback-box ${biCurrentResult.isCorrect ? 'is-correct' : 'is-wrong'}`);
    const prefixStr = q.prefix ? `${q.prefix} ` : '';
    fb.appendChild(
      createEl(
        'strong',
        '',
        biCurrentResult.isCorrect
          ? `정답입니다! ${prefixStr}${biCurrentResult.expected}${fastAdvance && biIndex < biDeck.length - 1 ? ' — 1초 후 다음 문제' : ''}`
          : `오답입니다. 정답 조합: ${prefixStr}${biCurrentResult.expected}${fastAdvance && biIndex < biDeck.length - 1 ? ' — 1초 후 다음 문제' : ''}`
      )
    );
    if (!fastAdvance) {
      if (q.explanation) fb.appendChild(createEl('p', '', q.explanation));
      if (q.sourceHint) fb.appendChild(createEl('p', 'muted small-hint', `출처: ${q.sourceHint}`));
    }
    card.appendChild(fb);
  }

  const nav = createEl('div', 'question-nav');
  const prevBtn = createEl('button', 'btn btn-ghost btn-nav', '← 이전 문제');
  prevBtn.type = 'button';
  prevBtn.disabled = biIndex === 0;
  prevBtn.addEventListener('click', () => {
    clearAutoAdvance();
    biIndex = Math.max(0, biIndex - 1);
    biCurrentResult = null;
    fbSelectedIds = [];
    renderBlankInputStage();
  });

  const nextBtn = createEl('button', 'btn btn-primary btn-nav', '다음 문제 →');
  nextBtn.type = 'button';
  nextBtn.disabled = biIndex >= biDeck.length - 1;
  nextBtn.addEventListener('click', () => {
    clearAutoAdvance();
    biIndex = Math.min(biDeck.length - 1, biIndex + 1);
    biCurrentResult = null;
    fbSelectedIds = [];
    renderBlankInputStage();
  });

  nav.appendChild(prevBtn);
  nav.appendChild(nextBtn);
  card.appendChild(nav);
  return card;
}

function renderBlankInputStage() {
  ui.blankInputBody.textContent = '';
  if (!currentSubjectData) {
    ui.blankInputBody.appendChild(createEl('p', 'muted', '등록된 과목이 없습니다.'));
    return;
  }
  if (biDeck.length === 0) {
    ui.blankInputBody.appendChild(
      createEl('p', 'muted', '선택된 범위/필터에 해당하는 공식·순서 조합 문항이 없습니다.')
    );
    return;
  }

  const q = biDeck[biIndex];
  if (q.type === 'formula_block') {
    ui.blankInputBody.appendChild(renderFormulaBlockCard(q));
    return;
  }
  const progress = getCurrentProgress();
  const isCompleted = progress.completedConceptIds.includes(q.id);

  const meta = createEl('div', 'question-meta');
  const leftMeta = createEl('div', 'meta-badges');
  leftMeta.appendChild(createEl('span', 'badge badge-chapter', getChapterTitle(q.chapterId)));
  if (q.priority === 'high') {
    leftMeta.appendChild(createEl('span', 'badge badge-priority', '★ 시험 강조'));
  }
  if (isCompleted) {
    leftMeta.appendChild(createEl('span', 'badge badge-done', '완료'));
  }
  const fbWrongBadge = createWrongCountBadge(q.id);
  if (fbWrongBadge) leftMeta.appendChild(fbWrongBadge);
  leftMeta.appendChild(createEl('span', 'muted', `${biIndex + 1} / ${biDeck.length}`));
  meta.appendChild(leftMeta);

  const rightMeta = createEl('div', 'meta-actions');
  rightMeta.appendChild(createBookmarkButton(q.id, () => renderBlankInputStage()));
  meta.appendChild(rightMeta);

  const card = createEl('div', 'question-card');
  card.appendChild(meta);

  const promptEl = createEl('p', 'question-prompt');
  renderBlankPrompt(promptEl, q.prompt, biCurrentResult ? q.answer : null);
  card.appendChild(promptEl);

  const formRow = createEl('form', 'blank-input-row');
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'blank-text-input';
  input.placeholder = '빈칸에 들어갈 답을 입력하고 Enter를 누르세요';
  input.autocomplete = 'off';
  if (biCurrentResult) {
    input.value = biCurrentResult.userInput;
    input.disabled = true;
  }

  const submitBtn = createEl('button', 'btn btn-primary', '채점하기');
  submitBtn.type = 'submit';
  submitBtn.disabled = Boolean(biCurrentResult);

  formRow.addEventListener('submit', (e) => {
    e.preventDefault();
    if (biCurrentResult) return;
    submitBlankInput(q, input.value);
  });

  formRow.appendChild(input);
  formRow.appendChild(submitBtn);
  card.appendChild(formRow);

  if (biCurrentResult) {
    const fb = createEl(
      'div',
      `feedback-box ${biCurrentResult.isCorrect ? 'is-correct' : 'is-wrong'}`
    );
    fb.appendChild(
      createEl(
        'strong',
        '',
        biCurrentResult.isCorrect
          ? `정답입니다! (정답: ${q.answer})`
          : `오답입니다. 내 답안: "${biCurrentResult.userInput || '(미입력)'}" / 정답: ${q.answer}`
      )
    );
    if (Array.isArray(q.aliases) && q.aliases.length > 0) {
      fb.appendChild(createEl('p', 'muted small-hint', `인정 표기: ${[q.answer, ...q.aliases].join(', ')}`));
    }
    if (q.explanation) fb.appendChild(createEl('p', '', q.explanation));
    if (q.sourceHint) fb.appendChild(createEl('p', 'muted small-hint', `출처: ${q.sourceHint}`));

    // 자가 판정 버튼
    const judgeRow = createEl('div', 'self-judge-row');
    if (!biCurrentResult.isCorrect) {
      const acceptBtn = createEl('button', 'btn btn-secondary', '✓ 오타·표기 차이 (정답으로 인정)');
      acceptBtn.type = 'button';
      acceptBtn.addEventListener('click', () => {
        biCurrentResult = { ...biCurrentResult, isCorrect: true, selfJudged: true };
        mutateCurrentProgress((prev) => {
          const completed = new Set(prev.completedConceptIds);
          const wrong = new Set(prev.wrongIds);
          completed.add(q.id);
          wrong.delete(q.id);
          return {
            ...prev,
            completedConceptIds: Array.from(completed),
            wrongIds: Array.from(wrong),
          };
        });
        renderSummary();
        renderBlankInputStage();
      });
      judgeRow.appendChild(acceptBtn);
    } else {
      const markWrongBtn = createEl('button', 'btn btn-ghost', '✕ 헷갈림 (오답노트에 추가)');
      markWrongBtn.type = 'button';
      markWrongBtn.addEventListener('click', () => {
        toggleWrong(q.id, true);
        renderSummary();
        renderBlankInputStage();
      });
      judgeRow.appendChild(markWrongBtn);
    }
    fb.appendChild(judgeRow);
    card.appendChild(fb);
  } else {
    setTimeout(() => input.focus(), 0);
  }

  const nav = createEl('div', 'question-nav');
  const prevBtn = createEl('button', 'btn btn-ghost', '← 이전 문제');
  prevBtn.type = 'button';
  prevBtn.disabled = biIndex === 0;
  prevBtn.addEventListener('click', () => {
    biIndex = Math.max(0, biIndex - 1);
    biCurrentResult = null;
    renderBlankInputStage();
  });

  const nextBtn = createEl('button', 'btn btn-primary', '다음 문제 →');
  nextBtn.type = 'button';
  nextBtn.disabled = biIndex >= biDeck.length - 1;
  nextBtn.addEventListener('click', () => {
    biIndex = Math.min(biDeck.length - 1, biIndex + 1);
    biCurrentResult = null;
    renderBlankInputStage();
  });

  nav.appendChild(prevBtn);
  nav.appendChild(nextBtn);
  card.appendChild(nav);
  ui.blankInputBody.appendChild(card);
}

function renderCloakedEssayBody(eq) {
  const wrap = createEl('div', 'essay-model-answer');
  const lines = String(eq.modelAnswer ?? '').split('\n');

  if (essayCloakLevel === 2) {
    const lineList = createEl('div', 'cloak-line-list');
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const key = `${eq.id}::L${idx}`;
      const isRev = revealedCloaks.has(key);
      const colonIdx = trimmed.indexOf(':');
      const label = colonIdx > 0 && colonIdx < 24 ? trimmed.slice(0, colonIdx + 1) : `항목 ${idx + 1}:`;
      const btn = createEl(
        'button',
        `cloak-line-btn ${isRev ? 'is-revealed' : ''}`,
        isRev ? trimmed : `${label}  [ 클릭해서 내용 확인 ]`
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (revealedCloaks.has(key)) revealedCloaks.delete(key);
        else revealedCloaks.add(key);
        renderEssayStage();
      });
      lineList.appendChild(btn);
    });
    wrap.appendChild(lineList);
    return wrap;
  }

  if (essayCloakLevel === 1 && Array.isArray(eq.keywords) && eq.keywords.length > 0) {
    // 시드에 따라 매번 다른 키워드(전체의 약 60~80%)를 가림
    const sortedKws = [...eq.keywords].sort((a, b) => b.length - a.length);
    const activeKws = sortedKws.filter((_, i) => (i + essayCloakSeed + eq.id.length) % 3 !== 0);
    const targetKws = activeKws.length > 0 ? activeKws : sortedKws.slice(0, 2);
    const escaped = targetKws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(${escaped.join('|')})`, 'g');

    let slotCounter = 0;
    lines.forEach((line, lIdx) => {
      const p = createEl('p', '');
      p.style.margin = lIdx === 0 ? '0 0 6px' : '6px 0';
      const parts = line.split(re);
      for (const part of parts) {
        if (targetKws.includes(part)) {
          const sKey = `${eq.id}::S${essayCloakSeed}-${slotCounter}`;
          slotCounter += 1;
          const isRev = revealedCloaks.has(sKey);
          const btn = createEl(
            'button',
            `cloak-slot ${isRev ? 'is-revealed' : ''}`,
            isRev ? part : ' [ ??? ] '
          );
          btn.type = 'button';
          btn.addEventListener('click', () => {
            if (revealedCloaks.has(sKey)) revealedCloaks.delete(sKey);
            else revealedCloaks.add(sKey);
            renderEssayStage();
          });
          p.appendChild(btn);
        } else if (part) {
          p.appendChild(document.createTextNode(part));
        }
      }
      wrap.appendChild(p);
    });
    return wrap;
  }

  wrap.textContent = eq.modelAnswer;
  return wrap;
}

function renderEssayStage() {
  ui.essayBody.textContent = '';
  if (!currentSubjectData) {
    ui.essayBody.appendChild(createEl('p', 'muted', '등록된 과목이 없습니다.'));
    return;
  }

  const selectedIds = getSelectedChapterIds();
  const progress = getCurrentProgress();
  const completedSet = new Set(progress.completedNoteIds);
  const wrongSet = new Set(progress.wrongIds);

  let essays = filterQuestionsByChapters(currentSubjectData.essayQuestions ?? [], selectedIds);
  if (essayFilter === 'unmastered') {
    essays = essays.filter((e) => !completedSet.has(e.id));
  }

  if (essays.length === 0) {
    ui.essayBody.appendChild(
      createEl('p', 'muted', '선택된 범위/필터에 해당하는 서술형 문항이 없습니다.')
    );
    return;
  }

  const list = createEl('div', 'essay-list');
  for (const eq of essays) {
    const isOpen = essayCloakLevel < 3 ? true : openEssayIds.has(eq.id);
    const isDone = completedSet.has(eq.id);
    const isWrong = wrongSet.has(eq.id);

    const card = createEl('article', `essay-card ${isDone ? 'is-completed' : ''}`);
    card.dataset.essayId = eq.id;

    const head = createEl('div', 'question-meta');
    const left = createEl('div', 'meta-badges');
    left.appendChild(createEl('span', 'badge badge-chapter', getChapterTitle(eq.chapterId)));
    if (eq.priority === 'high') {
      left.appendChild(createEl('span', 'badge badge-priority', '★ 서술형 유력'));
    }
    if (isDone) {
      left.appendChild(createEl('span', 'badge badge-done', '암기 완료'));
    }
    head.appendChild(left);

    const right = createEl('div', 'meta-actions');
    const doneBtn = createEl(
      'button',
      `btn btn-sm ${isDone ? 'btn-secondary' : 'btn-ghost'}`,
      isDone ? '✓ 암기 완료' : '암기 체크'
    );
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', () => {
      mutateCurrentProgress((prev) => {
        const set = new Set(prev.completedNoteIds);
        if (set.has(eq.id)) set.delete(eq.id);
        else set.add(eq.id);
        return { ...prev, completedNoteIds: Array.from(set) };
      });
      renderSummary();
      renderEssayStage();
    });

    const wrongBtn = createEl(
      'button',
      `btn btn-sm ${isWrong ? 'btn-danger-ghost' : 'btn-ghost'}`,
      isWrong ? '오답노트 담김' : '+ 오답노트'
    );
    wrongBtn.type = 'button';
    wrongBtn.addEventListener('click', () => {
      toggleWrong(eq.id);
      renderSummary();
      renderEssayStage();
    });

    right.appendChild(doneBtn);
    right.appendChild(wrongBtn);
    right.appendChild(createBookmarkButton(eq.id, () => renderEssayStage()));
    head.appendChild(right);
    card.appendChild(head);

    card.appendChild(createEl('h3', 'essay-prompt', eq.prompt));

    if (essayCloakLevel === 3) {
      const toggleBtn = createEl(
        'button',
        'btn btn-secondary essay-toggle-btn',
        isOpen ? '▲ 모범답안 · 핵심 키워드 접기' : '▼ 백지 인출 후 모범답안 · 키워드 확인'
      );
      toggleBtn.type = 'button';
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
      toggleBtn.addEventListener('click', () => {
        if (openEssayIds.has(eq.id)) openEssayIds.delete(eq.id);
        else openEssayIds.add(eq.id);
        renderEssayStage();
      });
      card.appendChild(toggleBtn);
    }

    if (isOpen) {
      const box = createEl('div', 'essay-answer-box');
      if (Array.isArray(eq.keywords) && eq.keywords.length > 0) {
        const kwWrap = createEl('div', 'essay-keywords');
        kwWrap.appendChild(createEl('span', 'kw-label', '자가 체크 키워드 (클릭):'));
        for (const kw of eq.keywords) {
          const kwKey = `${eq.id}::${kw}`;
          const isChecked = checkedEssayKeywords.has(kwKey);
          const chip = createEl(
            'button',
            `keyword-chip keyword-check-btn ${isChecked ? 'is-checked' : ''}`,
            isChecked ? `✓ ${kw}` : kw
          );
          chip.type = 'button';
          chip.addEventListener('click', () => {
            if (checkedEssayKeywords.has(kwKey)) checkedEssayKeywords.delete(kwKey);
            else checkedEssayKeywords.add(kwKey);
            renderEssayStage();
          });
          kwWrap.appendChild(chip);
        }
        box.appendChild(kwWrap);
      }
      box.appendChild(renderCloakedEssayBody(eq));
      if (eq.explanation) {
        box.appendChild(createEl('p', 'muted essay-explanation', eq.explanation));
      }
      if (eq.sourceHint) {
        box.appendChild(createEl('p', 'muted small-hint', `출처: ${eq.sourceHint}`));
      }
      card.appendChild(box);
    }

    list.appendChild(card);
  }
  ui.essayBody.appendChild(list);
}

function getReviewItems() {
  if (!currentSubjectData) return [];
  const progress = getCurrentProgress();
  const targetIds = reviewFilter === 'wrong' ? progress.wrongIds : progress.bookmarkIds;
  const targetSet = new Set(targetIds);

  const blankMap = new Map((currentSubjectData.blankQuestions ?? []).map((q) => [q.id, { kind: 'blank', item: q }]));
  const formulaMap = new Map((currentSubjectData.formulaBlocks ?? []).map((q) => [q.id, { kind: 'formula', item: q }]));
  const essayMap = new Map((currentSubjectData.essayQuestions ?? []).map((q) => [q.id, { kind: 'essay', item: q }]));

  const items = [];
  for (const id of targetIds) {
    if (!targetSet.has(id)) continue;
    const found = blankMap.get(id) ?? formulaMap.get(id) ?? essayMap.get(id);
    if (!found) continue;
    if (reviewChapterFilter !== 'all' && found.item.chapterId !== reviewChapterFilter) continue;
    items.push(found);
  }
  return items;
}

function removeFromCurrentReviewList(itemId) {
  mutateCurrentProgress((prev) => {
    if (reviewFilter === 'wrong') {
      return { ...prev, wrongIds: prev.wrongIds.filter((id) => id !== itemId) };
    }
    return { ...prev, bookmarkIds: prev.bookmarkIds.filter((id) => id !== itemId) };
  });
  delete reviewSessions[itemId];
  renderSummary();
  renderReviewStage();
}

function renderReviewItemCard(entry, indexLabel) {
  const { kind, item } = entry;
  const card = createEl('div', 'question-card review-card');

  const meta = createEl('div', 'question-meta');
  const left = createEl('div', 'meta-badges');
  left.appendChild(createEl('span', 'badge badge-chapter', getChapterTitle(item.chapterId)));
  left.appendChild(
    createEl('span', 'badge', kind === 'essay' ? '서술형' : kind === 'formula' ? '공식조합' : '빈칸')
  );
  const rvWrongBadge = createWrongCountBadge(item.id);
  if (rvWrongBadge) left.appendChild(rvWrongBadge);
  if (indexLabel) left.appendChild(createEl('span', 'muted', indexLabel));
  meta.appendChild(left);

  const right = createEl('div', 'meta-actions');
  const removeBtn = createEl(
    'button',
    'btn btn-sm btn-danger-ghost',
    reviewFilter === 'wrong' ? '오답 해제' : '북마크 해제'
  );
  removeBtn.type = 'button';
  removeBtn.addEventListener('click', () => removeFromCurrentReviewList(item.id));
  right.appendChild(removeBtn);
  meta.appendChild(right);
  card.appendChild(meta);

  if (kind === 'formula') {
    card.appendChild(createEl('h3', 'essay-prompt', item.title || item.prompt));
    const prefixStr = item.prefix ? `${item.prefix} ` : '';
    const answerText = `${prefixStr}${(item.answerBlocks ?? []).join(item.joiner ?? ' ')}`;
    const session = reviewSessions[item.id] ?? { open: false };
    const toggleBtn = createEl(
      'button',
      'btn btn-secondary essay-toggle-btn',
      session.open ? '▲ 정답 공식 접기' : '▼ 정답 공식 확인하기'
    );
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', () => {
      reviewSessions[item.id] = { ...session, open: !session.open };
      renderReviewStage();
    });
    card.appendChild(toggleBtn);
    if (session.open) {
      const box = createEl('div', 'essay-answer-box');
      box.appendChild(createEl('div', 'essay-model-answer', answerText));
      if (item.explanation) box.appendChild(createEl('p', 'muted essay-explanation', item.explanation));
      const doneRow = createEl('div', 'self-judge-row');
      const clearBtn = createEl(
        'button',
        'btn btn-primary btn-nav',
        reviewFilter === 'wrong' ? '✓ 외웠음 (오답 해제 · 다음)' : '✓ 북마크 해제'
      );
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', () => removeFromCurrentReviewList(item.id));
      doneRow.appendChild(clearBtn);
      box.appendChild(doneRow);
      card.appendChild(box);
    }
    return card;
  }

  if (kind === 'essay') {
    card.appendChild(createEl('h3', 'essay-prompt', item.prompt));
    const session = reviewSessions[item.id] ?? { open: false };
    const toggleBtn = createEl(
      'button',
      'btn btn-secondary essay-toggle-btn',
      session.open ? '▲ 모범답안 접기' : '▼ 모범답안 · 핵심 키워드 보기'
    );
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', () => {
      reviewSessions[item.id] = { ...session, open: !session.open };
      renderReviewStage();
    });
    card.appendChild(toggleBtn);

    if (session.open) {
      const box = createEl('div', 'essay-answer-box');
      if (Array.isArray(item.keywords) && item.keywords.length > 0) {
        const kwWrap = createEl('div', 'essay-keywords');
        kwWrap.appendChild(createEl('span', 'kw-label', '핵심 키워드:'));
        for (const kw of item.keywords) {
          kwWrap.appendChild(createEl('span', 'keyword-chip', kw));
        }
        box.appendChild(kwWrap);
      }
      box.appendChild(createEl('div', 'essay-model-answer', item.modelAnswer));
      if (item.explanation) box.appendChild(createEl('p', 'muted essay-explanation', item.explanation));
      const doneRow = createEl('div', 'self-judge-row');
      const clearBtn = createEl(
        'button',
        'btn btn-primary btn-nav',
        reviewFilter === 'wrong' ? '✓ 외웠음 (오답 해제 · 다음)' : '✓ 북마크 해제'
      );
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', () => removeFromCurrentReviewList(item.id));
      doneRow.appendChild(clearBtn);
      box.appendChild(doneRow);
      card.appendChild(box);
    }
    return card;
  }

  // kind === 'blank' (4지선다 복습 + 정답 시 자동 오답 해제)
  if (!reviewSessions[item.id]) {
    reviewSessions[item.id] = {
      shuffledChoices: shuffleArray(item.choices ?? []),
      result: null,
    };
  }
  const session = reviewSessions[item.id];
  const promptEl = createEl('p', 'question-prompt');
  renderBlankPrompt(promptEl, item.prompt, session.result ? item.answer : null);
  card.appendChild(promptEl);

  const choiceList = createEl('div', 'choice-list');
  const labels = ['①', '②', '③', '④', '⑤'];
  (session.shuffledChoices ?? []).forEach((choice, idx) => {
    const btn = createEl('button', 'choice-btn');
    btn.type = 'button';
    btn.disabled = Boolean(session.result);
    if (session.result) {
      const rev = session.result.choiceReviews.find((r) => r.id === choice.id);
      if (rev?.isCorrect) btn.classList.add('is-correct');
      else if (rev?.isSelected) btn.classList.add('is-wrong');
    }
    btn.appendChild(createEl('span', 'choice-num', labels[idx] ?? `${idx + 1}.`));
    btn.appendChild(createEl('span', 'choice-text', choice.text));
    btn.addEventListener('click', () => {
      clearAutoAdvance();
      const qObj = { ...item, type: 'blank_choice', choices: session.shuffledChoices };
      const res = gradeQuestion(qObj, [choice.id]);
      reviewSessions[item.id] = { ...session, result: res };

      if (res.isCorrect) {
        mutateCurrentProgress((prev) => ({
          ...prev,
          completedConceptIds: Array.from(new Set([...prev.completedConceptIds, item.id])),
        }));
        renderSummary();
        renderReviewStage();
        if (reviewFilter === 'wrong') {
          autoAdvanceTimer = setTimeout(() => {
            autoAdvanceTimer = null;
            if (activeMode !== 'review') return;
            removeFromCurrentReviewList(item.id);
          }, 900);
        }
      } else {
        mutateCurrentProgress((prev) => {
          const counts = { ...(prev.wrongCounts ?? {}) };
          counts[item.id] = (counts[item.id] || 0) + 1;
          return { ...prev, wrongCounts: counts };
        });
        renderSummary();
        renderReviewStage();
      }
    });
    choiceList.appendChild(btn);
  });
  card.appendChild(choiceList);

  if (session.result) {
    const fb = createEl(
      'div',
      `feedback-box ${session.result.isCorrect ? 'is-correct' : 'is-wrong'}`
    );
    fb.appendChild(
      createEl(
        'strong',
        '',
        session.result.isCorrect
          ? `정답입니다! (${item.answer})${reviewFilter === 'wrong' ? ' — 오답노트에서 자동 해제됩니다' : ''}`
          : `오답입니다. 정답: ${item.answer}`
      )
    );
    if (!session.result.isCorrect && item.explanation) {
      fb.appendChild(createEl('p', '', item.explanation));
    }
    if (!session.result.isCorrect) {
      const actions = createEl('div', 'self-judge-row');
      const retryBtn = createEl('button', 'btn btn-secondary', '↺ 바로 다시 풀기');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', () => {
        delete reviewSessions[item.id];
        renderReviewStage();
      });
      actions.appendChild(retryBtn);
      fb.appendChild(actions);
    }
    card.appendChild(fb);
  }

  return card;
}

function renderReviewStage() {
  ui.reviewBody.textContent = '';
  if (!currentSubjectData) {
    ui.reviewBody.appendChild(createEl('p', 'muted', '등록된 과목이 없습니다.'));
    return;
  }

  const items = getReviewItems();
  if (items.length === 0) {
    const emptyMsg =
      reviewFilter === 'wrong'
        ? '오답 목록이 비어 있습니다. 문제를 풀고 틀리거나 헷갈리는 문제를 담아보세요.'
        : '북마크된 문항이 없습니다.';
    ui.reviewBody.appendChild(createEl('p', 'muted', emptyMsg));
    return;
  }

  if (reviewViewMode === 'list') {
    const list = createEl('div', 'essay-list');
    items.forEach((entry, idx) => {
      list.appendChild(renderReviewItemCard(entry, `${idx + 1} / ${items.length}`));
    });
    ui.reviewBody.appendChild(list);
    return;
  }

  if (reviewIndex >= items.length) reviewIndex = items.length - 1;
  if (reviewIndex < 0) reviewIndex = 0;

  const card = renderReviewItemCard(items[reviewIndex], `${reviewIndex + 1} / ${items.length}`);
  const nav = createEl('div', 'question-nav');
  const prevBtn = createEl('button', 'btn btn-ghost btn-nav', '← 이전');
  prevBtn.type = 'button';
  prevBtn.disabled = reviewIndex === 0;
  prevBtn.addEventListener('click', () => {
    clearAutoAdvance();
    reviewIndex = Math.max(0, reviewIndex - 1);
    renderReviewStage();
  });

  const nextBtn = createEl('button', 'btn btn-primary btn-nav', '다음 →');
  nextBtn.type = 'button';
  nextBtn.disabled = reviewIndex >= items.length - 1;
  nextBtn.addEventListener('click', () => {
    clearAutoAdvance();
    reviewIndex = Math.min(items.length - 1, reviewIndex + 1);
    renderReviewStage();
  });

  nav.appendChild(prevBtn);
  nav.appendChild(nextBtn);
  card.appendChild(nav);
  ui.reviewBody.appendChild(card);
}

function renderCheatSheetStage() {
  if (!ui.cheatSheetBody) return;
  ui.cheatSheetBody.textContent = '';
  if (!currentSubjectData) {
    ui.cheatSheetBody.appendChild(createEl('p', 'muted', '등록된 과목이 없습니다.'));
    return;
  }

  const selectedIds = getSelectedChapterIds();
  const notes = filterQuestionsByChapters(currentSubjectData.studyNotes ?? [], selectedIds);
  if (notes.length === 0) {
    ui.cheatSheetBody.appendChild(
      createEl('p', 'muted', '선택된 단원에 치트시트 카드가 없습니다. 상단에서 단원을 선택하세요.')
    );
    return;
  }

  const list = createEl('div', 'note-chapter-list');
  for (const note of notes) {
    const card = createEl('article', 'note-card');
    card.dataset.noteId = note.id;

    const top = createEl('div', 'note-card-top');
    top.appendChild(createEl('h3', 'note-title', note.title));
    top.appendChild(createEl('span', 'badge badge-chapter', getChapterTitle(note.chapterId)));
    card.appendChild(top);

    if (note.summary) {
      card.appendChild(createEl('p', 'note-summary', note.summary));
    }

    if (Array.isArray(note.keyFacts) && note.keyFacts.length > 0) {
      const ul = createEl('ul', 'note-facts');
      for (const fact of note.keyFacts) {
        const li = createEl('li', 'fact-row');
        const colonIdx = fact.indexOf(':');
        if (colonIdx > 0 && colonIdx < 24) {
          li.appendChild(createEl('span', 'fact-subhead', `${fact.slice(0, colonIdx + 1)} `));
          li.appendChild(document.createTextNode(fact.slice(colonIdx + 1).trim()));
        } else {
          li.textContent = fact;
        }
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }

    if (note.comparisonTable && Array.isArray(note.comparisonTable.headers)) {
      const tableWrap = createEl('div', 'cheat-table-wrap');
      const table = createEl('table', 'cheat-table');
      const thead = document.createElement('thead');
      const hRow = document.createElement('tr');
      for (const h of note.comparisonTable.headers) {
        hRow.appendChild(createEl('th', '', h));
      }
      thead.appendChild(hRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      for (const row of note.comparisonTable.rows ?? []) {
        const tr = document.createElement('tr');
        for (const cell of row) {
          tr.appendChild(createEl('td', '', cell));
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      card.appendChild(tableWrap);
    }

    if (Array.isArray(note.examTraps) && note.examTraps.length > 0) {
      for (const trap of note.examTraps) {
        card.appendChild(createEl('p', 'cheat-trap-tip', `⚠ 주의: ${trap}`));
      }
    }

    list.appendChild(card);
  }
  ui.cheatSheetBody.appendChild(list);
}

function renderActiveStage() {
  if (activeMode === 'cheat-sheet') renderCheatSheetStage();
  else if (activeMode === 'blank-choice') renderBlankChoiceStage();
  else if (activeMode === 'blank-input') renderBlankInputStage();
  else if (activeMode === 'essay') renderEssayStage();
  else if (activeMode === 'review') renderReviewStage();
}

function onScopeChanged() {
  rebuildBlankChoiceDeck();
  rebuildBlankInputDeck();
  renderSummary();
  renderActiveStage();
}

function runGlobalSearch() {
  const query = ui.globalSearchInput.value.trim().toLowerCase();
  ui.globalSearchClearBtn.hidden = query.length === 0;
  ui.globalSearchResults.textContent = '';

  if (!query || !currentSubjectData) {
    ui.globalSearchResults.hidden = true;
    return;
  }

  const hits = [];
  for (const q of currentSubjectData.blankQuestions ?? []) {
    const hay = [q.prompt, q.answer, ...(q.aliases ?? []), q.explanation].join(' ').toLowerCase();
    if (hay.includes(query)) {
      hits.push({ kind: 'blank', id: q.id, title: q.prompt, sub: `정답: ${q.answer}`, chapterId: q.chapterId });
    }
  }
  for (const eq of currentSubjectData.essayQuestions ?? []) {
    const hay = [eq.prompt, eq.modelAnswer, ...(eq.keywords ?? []), eq.explanation].join(' ').toLowerCase();
    if (hay.includes(query)) {
      hits.push({ kind: 'essay', id: eq.id, title: eq.prompt, sub: `키워드: ${(eq.keywords ?? []).join(', ')}`, chapterId: eq.chapterId });
    }
  }

  ui.globalSearchResults.hidden = false;
  if (hits.length === 0) {
    ui.globalSearchResults.appendChild(createEl('p', 'muted', '일치하는 문항이 없습니다.'));
    return;
  }

  for (const hit of hits.slice(0, 20)) {
    const item = createEl('button', 'search-hit-item');
    item.type = 'button';
    item.appendChild(
      createEl('span', 'badge', hit.kind === 'essay' ? '서술형' : '빈칸')
    );
    const textWrap = createEl('span', 'search-hit-text');
    textWrap.appendChild(createEl('strong', '', hit.title));
    textWrap.appendChild(createEl('small', 'muted', `${getChapterTitle(hit.chapterId)} · ${hit.sub}`));
    item.appendChild(textWrap);

    item.addEventListener('click', () => {
      // Ensure chapter is selected
      const current = new Set(getSelectedChapterIds());
      if (!current.has(hit.chapterId)) {
        current.add(hit.chapterId);
        mutateCurrentProgress((prev) => ({ ...prev, selectedChapterIds: Array.from(current) }));
        renderChapterFilter();
      }
      if (hit.kind === 'essay') {
        openEssayIds.add(hit.id);
        setActiveMode('essay');
        const target = ui.essayBody.querySelector(`[data-essay-id="${hit.id}"]`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        bcFilter = 'all';
        bcUnmasteredOnly = false;
        rebuildBlankChoiceDeck();
        const foundIdx = bcDeck.findIndex((q) => q.id === hit.id);
        if (foundIdx >= 0) bcIndex = foundIdx;
        setActiveMode('blank-choice');
      }
      ui.globalSearchResults.hidden = true;
    });
    ui.globalSearchResults.appendChild(item);
  }
}

async function selectSubject(subjectId) {
  const meta = subjectsIndex.find((s) => s.id === subjectId) ?? subjectsIndex[0] ?? null;
  currentSubjectMeta = meta;
  if (!meta) {
    currentSubjectData = null;
    ui.subjectDescription.textContent = '등록된 과목이 없습니다. 과목 JSON을 추가해 주세요.';
    showBanner('현재 등록된 시험 과목이 없습니다.', 'info');
    renderChapterFilter();
    renderSummary();
    renderActiveStage();
    return;
  }

  appState = { ...appState, selectedSubjectId: meta.id };
  appState = saveAppState(appState);

  ui.subjectSelect.value = meta.id;
  ui.appTitle.textContent = meta.title;
  ui.subjectDescription.textContent = meta.description || meta.title;

  try {
    showBanner('');
    currentSubjectData = await loadSubjectData(meta.dataPath);
    openEssayIds.clear();
    reviewSessions = {};
    reviewIndex = 0;
    renderChapterFilter();
    updateReviewChapterOptions();
    onScopeChanged();
  } catch (err) {
    showBanner(`과목 데이터를 불러오지 못했습니다: ${err.message}`, 'error');
  }
}

function bindEvents() {
  ui.themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  ui.subjectSelect.addEventListener('change', () => {
    selectSubject(ui.subjectSelect.value);
  });

  ui.globalSearchInput.addEventListener('input', runGlobalSearch);
  ui.globalSearchClearBtn.addEventListener('click', () => {
    ui.globalSearchInput.value = '';
    runGlobalSearch();
  });

  ui.selectAllBtn.addEventListener('click', () => {
    mutateCurrentProgress((prev) => ({ ...prev, selectedChapterIds: getAllChapterIds() }));
    renderChapterFilter();
    onScopeChanged();
  });

  ui.clearAllBtn.addEventListener('click', () => {
    mutateCurrentProgress((prev) => ({ ...prev, selectedChapterIds: [] }));
    renderChapterFilter();
    onScopeChanged();
  });

  for (const tab of ui.modeTabs) {
    tab.addEventListener('click', () => {
      clearAutoAdvance();
      setActiveMode(tab.dataset.mode);
    });
  }

  for (const fastBtn of [ui.bcFastAdvanceBtn, ui.biFastAdvanceBtn]) {
    if (!fastBtn) continue;
    fastBtn.addEventListener('click', () => {
      clearAutoAdvance();
      fastAdvance = !fastAdvance;
      syncFastAdvanceButtons();
    });
  }

  if (ui.goBlankChoiceBtn) {
    ui.goBlankChoiceBtn.addEventListener('click', () => setActiveMode('blank-choice'));
  }

  // 1. 빈칸 선택 컨트롤
  for (const btn of ui.bcFilterBtns) {
    btn.addEventListener('click', () => {
      bcFilter = btn.dataset.bcFilter;
      ui.bcFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      rebuildBlankChoiceDeck();
      renderBlankChoiceStage();
    });
  }
  ui.bcUnmasteredBtn.addEventListener('click', () => {
    bcUnmasteredOnly = !bcUnmasteredOnly;
    ui.bcUnmasteredBtn.classList.toggle('is-active', bcUnmasteredOnly);
    ui.bcUnmasteredBtn.setAttribute('aria-pressed', String(bcUnmasteredOnly));
    rebuildBlankChoiceDeck();
    renderBlankChoiceStage();
  });
  ui.bcShuffleBtn.addEventListener('click', () => {
    bcShuffled = !bcShuffled;
    ui.bcShuffleBtn.textContent = bcShuffled ? '원래 순서' : '순서 섞기';
    rebuildBlankChoiceDeck();
    renderBlankChoiceStage();
  });

  // 2. 빈칸 직접 채우기 컨트롤
  for (const btn of ui.biFilterBtns) {
    btn.addEventListener('click', () => {
      biFilter = btn.dataset.biFilter;
      ui.biFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      rebuildBlankInputDeck();
      renderBlankInputStage();
    });
  }
  ui.biUnmasteredBtn.addEventListener('click', () => {
    biUnmasteredOnly = !biUnmasteredOnly;
    ui.biUnmasteredBtn.classList.toggle('is-active', biUnmasteredOnly);
    ui.biUnmasteredBtn.setAttribute('aria-pressed', String(biUnmasteredOnly));
    rebuildBlankInputDeck();
    renderBlankInputStage();
  });
  ui.biShuffleBtn.addEventListener('click', () => {
    biShuffled = !biShuffled;
    ui.biShuffleBtn.textContent = biShuffled ? '원래 순서' : '순서 섞기';
    rebuildBlankInputDeck();
    renderBlankInputStage();
  });

  // 3. 서술형 점진적 가림막 컨트롤
  for (const btn of ui.cloakLevelBtns) {
    btn.addEventListener('click', () => {
      essayCloakLevel = Number(btn.dataset.cloakLevel) || 1;
      ui.cloakLevelBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      revealedCloaks.clear();
      if (essayCloakLevel === 3) openEssayIds.clear();
      renderEssayStage();
    });
  }
  if (ui.essayRerollCloakBtn) {
    ui.essayRerollCloakBtn.addEventListener('click', () => {
      essayCloakSeed += 1;
      revealedCloaks.clear();
      if (essayCloakLevel !== 1) {
        essayCloakLevel = 1;
        ui.cloakLevelBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.cloakLevel === '1'));
      }
      renderEssayStage();
    });
  }
  for (const btn of ui.essayFilterBtns) {
    btn.addEventListener('click', () => {
      essayFilter = btn.dataset.essayFilter;
      ui.essayFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderEssayStage();
    });
  }
  ui.essayExpandAllBtn.addEventListener('click', () => {
    const selectedIds = getSelectedChapterIds();
    const essays = filterQuestionsByChapters(currentSubjectData?.essayQuestions ?? [], selectedIds);
    openEssayIds = new Set(essays.map((e) => e.id));
    renderEssayStage();
  });
  ui.essayCollapseAllBtn.addEventListener('click', () => {
    openEssayIds.clear();
    renderEssayStage();
  });

  // 4. 오답노트 컨트롤
  for (const btn of ui.reviewFilterBtns) {
    btn.addEventListener('click', () => {
      reviewFilter = btn.dataset.reviewFilter;
      ui.reviewFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      reviewIndex = 0;
      renderReviewStage();
    });
  }
  for (const btn of ui.reviewViewBtns) {
    btn.addEventListener('click', () => {
      reviewViewMode = btn.dataset.reviewView;
      ui.reviewViewBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderReviewStage();
    });
  }
  ui.reviewChapterSelect.addEventListener('change', () => {
    reviewChapterFilter = ui.reviewChapterSelect.value;
    reviewIndex = 0;
    renderReviewStage();
  });
  ui.reviewClearBtn.addEventListener('click', () => {
    mutateCurrentProgress((prev) => {
      if (reviewFilter === 'wrong') return { ...prev, wrongIds: [] };
      return { ...prev, bookmarkIds: [] };
    });
    reviewSessions = {};
    reviewIndex = 0;
    renderSummary();
    renderReviewStage();
  });
}

async function init() {
  initTheme();
  bindEvents();
  try {
    const idx = await loadSubjects('./data/subjects.json');
    subjectsIndex = idx.subjects;
    ui.subjectSelect.textContent = '';

    if (subjectsIndex.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '등록된 과목 없음';
      ui.subjectSelect.appendChild(opt);
      ui.subjectSelect.disabled = true;
      await selectSubject(null);
      return;
    }

    for (const s of subjectsIndex) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.title;
      ui.subjectSelect.appendChild(opt);
    }
    ui.subjectSelect.disabled = false;

    const initialId =
      subjectsIndex.some((s) => s.id === appState.selectedSubjectId)
        ? appState.selectedSubjectId
        : subjectsIndex[0].id;
    await selectSubject(initialId);
  } catch (err) {
    showBanner(`과목 목록을 불러오는 중 오류가 발생했습니다: ${err.message}`, 'error');
  }
}

init();
