import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTER_CURRICULUMS, STARTER_LESSONS } from '../db/multiLangSeeds.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LESSON_PDF_DIR = path.resolve(__dirname, '../../../client/public/lesson-pdfs');

const LANGUAGE_META = {
    Korean: { badge: 'KO', htmlLang: 'ko', fontStack: '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR"' },
    Japanese: { badge: 'JA', htmlLang: 'ja', fontStack: '"Yu Gothic UI", "Yu Gothic", "Meiryo", "Hiragino Sans", "Noto Sans JP"' },
    Mandarin: { badge: 'ZH', htmlLang: 'zh-Hans', fontStack: '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC"' },
    Thai: { badge: 'TH', htmlLang: 'th', fontStack: '"Leelawadee UI", "Tahoma", "Noto Sans Thai", "Thonburi"' },
    Spanish: { badge: 'ES', htmlLang: 'es', fontStack: '"Segoe UI", "Inter", "Helvetica Neue"' },
    French: { badge: 'FR', htmlLang: 'fr', fontStack: '"Segoe UI", "Inter", "Helvetica Neue"' },
};

export function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function slugify(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'lesson';
}

export function buildLessonPdfFilename(targetLanguage, lesson) {
    const langSlug = slugify(targetLanguage || lesson.targetLanguage || 'language');
    const levelSlug = slugify(lesson.cefrLevel || 'path');
    const unitNumber = lesson.unitNumber || lesson.sequenceNumber || 1;
    const titleSlug = slugify(lesson.title || 'lesson');
    return `mumblebee-${langSlug}-${levelSlug}-unit-${unitNumber}-${titleSlug}.pdf`;
}

export function findStarterLessonById(lessonId) {
    return STARTER_LESSONS.find((item) => item.id === lessonId) || null;
}

export function findStarterCurriculumLesson(curriculum, lesson) {
    if (!curriculum?.targetLanguage)
        return null;
    const targetLanguage = curriculum.targetLanguage;
    const matches = STARTER_LESSONS.filter((item) => item.targetLanguage === targetLanguage);
    const byTitle = matches.find((item) => item.title.toLowerCase() === String(lesson.title || '').toLowerCase());
    if (byTitle)
        return byTitle;
    if (curriculum.isStarter && Number.isInteger(lesson.sequenceNumber)) {
        const byUnit = matches.find((item) => item.unitNumber === lesson.sequenceNumber);
        if (byUnit)
            return byUnit;
    }
    return null;
}

export function enrichCurriculumLesson(curriculum, lesson) {
    const starterMatch = findStarterCurriculumLesson(curriculum, lesson);
    const starterCurriculum = curriculum?.targetLanguage ? STARTER_CURRICULUMS[curriculum.targetLanguage] : null;
    const starterRaw = starterMatch
        ? starterCurriculum?.lessons?.[starterMatch.unitNumber - 1]
        : null;
    return {
        ...starterRaw,
        ...starterMatch,
        ...lesson,
        targetLanguage: curriculum?.targetLanguage || lesson.targetLanguage || starterMatch?.targetLanguage || 'Language',
        unitNumber: lesson.sequenceNumber || starterMatch?.unitNumber || lesson.unitNumber || 1,
        curriculumTitle: curriculum?.title || starterCurriculum?.title || '',
        interest: curriculum?.interest || starterCurriculum?.interest || '',
        cefrLevel: lesson.cefrLevel || starterMatch?.cefrLevel || curriculum?.cefrLevel || 'A1',
        theme: lesson.theme || starterRaw?.theme || starterMatch?.theme || '',
        grammarExplanation: lesson.grammarExplanation || starterRaw?.grammarExplanation || '',
        culturalNote: lesson.culturalNote || starterRaw?.culturalNote || '',
        dialogue: (lesson.dialogue && lesson.dialogue.length > 0) ? lesson.dialogue : (starterRaw?.dialogue || starterMatch?.dialogue || []),
        exercises: (lesson.exercises && lesson.exercises.length > 0)
            ? lesson.exercises
            : (lesson.exercise ? [lesson.exercise] : (starterRaw?.exercise ? [starterRaw.exercise] : [])),
        vocabulary: (lesson.vocabulary && lesson.vocabulary.length > 0)
            ? lesson.vocabulary
            : (lesson.vocabItems || starterRaw?.vocabulary || []),
        starterPdfId: starterMatch?.id || null,
    };
}

export function findPreGeneratedLessonPdfPath(lessonFileId) {
    if (!lessonFileId || !/^[a-z0-9-]+$/i.test(lessonFileId))
        return null;
    const pdfPath = path.join(LESSON_PDF_DIR, `${lessonFileId}.pdf`);
    return fs.existsSync(pdfPath) ? pdfPath : null;
}

export function normalizeLessonForSheet(lesson, context = {}) {
    const targetLanguage = context.targetLanguage || lesson.targetLanguage || 'Language';
    const cefrLevel = lesson.cefrLevel || context.cefrLevel || 'A1';
    const unitNumber = lesson.unitNumber || lesson.sequenceNumber || 1;
    const curriculumTitle = context.curriculumTitle || lesson.curriculumTitle || `${targetLanguage} Curriculum`;
    const interest = context.interest || lesson.interest || '';

    const vocabulary = (lesson.vocabulary || lesson.vocabItems || []).map((item) => ({
        word: item.word || item.wordOrPhrase || item.koreanWord || '',
        reading: item.reading || '',
        romanization: item.romanization || '',
        pronunciationGuide: item.pronunciationGuide || '',
        ipa: item.ipa || '',
        phoneticNotes: item.phoneticNotes || '',
        meaning: item.meaning || item.englishMeaning || item.nativeTranslation || '',
        exampleTarget: item.exampleTarget || item.contextSentence || item.exampleKorean || '',
        exampleEnglish: item.exampleEnglish || '',
    })).filter((item) => item.word || item.meaning);

    const rawGrammarNotes = Array.isArray(lesson.grammarNotes) ? lesson.grammarNotes : [];
    const grammarItems = rawGrammarNotes.length > 0
        ? rawGrammarNotes.map((note) => ({
            title: note.title || note.pattern || (lesson.grammarTargets?.[0] ?? 'Grammar focus'),
            explanation: note.explanation || '',
            examples: Array.isArray(note.examples) ? note.examples : [],
        }))
        : (lesson.grammarExplanation || (lesson.grammarTargets || []).length > 0)
            ? [{
                title: (lesson.grammarTargets || []).join(' · ') || 'Grammar focus',
                explanation: lesson.grammarExplanation || '',
                examples: [],
            }]
            : [];

    const rawCultural = lesson.culturalNotes;
    const culturalItems = Array.isArray(rawCultural)
        ? rawCultural
        : rawCultural && typeof rawCultural === 'object'
            ? [rawCultural]
            : lesson.culturalNote
                ? [{ title: 'Cultural note', body: lesson.culturalNote }]
                : [];

    const dialogue = (lesson.dialogue || []).map((line) => ({
        speaker: line.speaker || 'Speaker',
        target: line.target || line.text || '',
        translation: line.translation || '',
        ipa: line.ipa || '',
    })).filter((line) => line.target);

    const rawExercises = Array.isArray(lesson.exercises) && lesson.exercises.length > 0
        ? lesson.exercises
        : lesson.exercise
            ? [lesson.exercise]
            : [];
    const exercises = rawExercises.map((ex) => ({
        type: ex.type || 'practice',
        prompt: ex.prompt || '',
        answer: ex.answer || ex.targetText || '',
        translation: ex.translation || '',
        hint: ex.hint || '',
        tokens: Array.isArray(ex.tokens) ? ex.tokens : [],
    })).filter((ex) => ex.prompt);

    return {
        id: lesson.id || '',
        targetLanguage,
        cefrLevel,
        unitNumber,
        curriculumTitle,
        interest,
        title: lesson.title || 'Lesson',
        theme: lesson.theme || '',
        durationMinutes: lesson.durationMinutes || 15,
        description: lesson.description || '',
        learningObjectives: Array.isArray(lesson.learningObjectives) ? lesson.learningObjectives : [],
        grammarTargets: Array.isArray(lesson.grammarTargets) ? lesson.grammarTargets : [],
        conversationMilestones: Array.isArray(lesson.conversationMilestones) ? lesson.conversationMilestones : [],
        vocabulary,
        grammarItems,
        culturalItems,
        dialogue,
        exercises,
    };
}

export function renderLessonHtml(lesson, context = {}) {
    const data = normalizeLessonForSheet(lesson, context);
    const meta = LANGUAGE_META[data.targetLanguage] || { badge: 'MB', htmlLang: 'en', fontStack: '"Segoe UI", system-ui' };
    const showToolbar = context.includePrintToolbar === true;

    const showReading = data.vocabulary.some((item) => item.reading);
    const showRomanization = data.vocabulary.some((item) => item.romanization);
    const showIpa = data.vocabulary.some((item) => item.ipa);

    const objectivesHtml = data.learningObjectives.length > 0
        ? `<section class="card">
            <h2>Learning Objectives</h2>
            <ul class="bullet-list">${data.learningObjectives.map((obj) => `<li>${escapeHtml(obj)}</li>`).join('')}</ul>
          </section>`
        : '';

    const vocabRows = data.vocabulary.map((item) => `
        <tr>
            <td class="word-cell" lang="${escapeHtml(meta.htmlLang)}">${escapeHtml(item.word)}</td>
            ${showReading ? `<td lang="${escapeHtml(meta.htmlLang)}">${escapeHtml(item.reading || '—')}</td>` : ''}
            ${showRomanization ? `<td>${escapeHtml(item.romanization || '—')}</td>` : ''}
            <td>
                <div>${escapeHtml(item.pronunciationGuide || '—')}</div>
                ${item.phoneticNotes ? `<div class="muted small">${escapeHtml(item.phoneticNotes)}</div>` : ''}
            </td>
            ${showIpa ? `<td class="mono">${escapeHtml(item.ipa ? `/${item.ipa.replace(/^\/|\/$/g, '')}/` : '—')}</td>` : ''}
            <td>
                <div class="meaning">${escapeHtml(item.meaning)}</div>
                ${item.exampleTarget ? `<div class="example-target" lang="${escapeHtml(meta.htmlLang)}">${escapeHtml(item.exampleTarget)}</div>` : ''}
                ${item.exampleEnglish ? `<div class="muted small">${escapeHtml(item.exampleEnglish)}</div>` : ''}
            </td>
        </tr>`).join('');

    const vocabHtml = data.vocabulary.length > 0
        ? `<section class="card">
            <h2>Key Vocabulary &amp; Pronunciation</h2>
            <table>
                <thead>
                    <tr>
                        <th>Word / Phrase</th>
                        ${showReading ? '<th>Reading</th>' : ''}
                        ${showRomanization ? '<th>Romanization</th>' : ''}
                        <th>Pronunciation Guide</th>
                        ${showIpa ? '<th>IPA</th>' : ''}
                        <th>Meaning &amp; Example</th>
                    </tr>
                </thead>
                <tbody>${vocabRows}</tbody>
            </table>
          </section>`
        : '';

    const grammarHtml = data.grammarItems.length > 0
        ? `<section class="card grammar-card">
            <h2>Grammar Focus</h2>
            ${data.grammarItems.map((note) => `
                <div class="grammar-item">
                    <h3>${escapeHtml(note.title)}</h3>
                    ${note.explanation ? `<p>${escapeHtml(note.explanation)}</p>` : ''}
                    ${note.examples.length > 0 ? `<div class="example-stack">${note.examples.map((ex) => `
                        <div class="example-box">
                            <div class="target" lang="${escapeHtml(meta.htmlLang)}">${escapeHtml(ex.target)}</div>
                            <div class="muted small">${escapeHtml(ex.native)}</div>
                        </div>`).join('')}</div>` : ''}
                </div>`).join('')}
          </section>`
        : '';

    const culturalHtml = data.culturalItems.length > 0
        ? `<section class="card culture-card">
            <h2>Cultural Note</h2>
            ${data.culturalItems.map((note) => `
                <div>
                    ${note.title ? `<h3>${escapeHtml(note.title)}</h3>` : ''}
                    <p>${escapeHtml(note.body || '')}</p>
                </div>`).join('')}
          </section>`
        : '';

    const dialogueHtml = data.dialogue.length > 0
        ? `<section class="card">
            <h2>Immersion Dialogue</h2>
            <div class="dialogue-list">
                ${data.dialogue.map((line) => `
                    <div class="dialogue-line">
                        <div class="speaker">${escapeHtml(line.speaker)}</div>
                        <div class="target" lang="${escapeHtml(meta.htmlLang)}">${escapeHtml(line.target)}</div>
                        ${line.translation ? `<div class="muted">${escapeHtml(line.translation)}</div>` : ''}
                        ${line.ipa ? `<div class="mono small muted">/${escapeHtml(line.ipa.replace(/^\/|\/$/g, ''))}/</div>` : ''}
                    </div>`).join('')}
            </div>
          </section>`
        : '';

    const exercisesHtml = data.exercises.length > 0
        ? `<section class="card">
            <h2>Practice Exercise${data.exercises.length > 1 ? 's' : ''}</h2>
            <ol class="exercise-list">
                ${data.exercises.map((ex) => `
                    <li>
                        <div class="exercise-type">${escapeHtml(ex.type.replaceAll('_', ' '))}</div>
                        <div class="exercise-prompt">${escapeHtml(ex.prompt)}</div>
                        ${ex.tokens.length > 0 ? `<div class="token-row">${ex.tokens.map((tok) => `<span class="token">${escapeHtml(tok)}</span>`).join('')}</div>` : ''}
                        ${ex.hint ? `<div class="muted small">Hint: ${escapeHtml(ex.hint)}</div>` : ''}
                        <div class="write-lines">
                            <div class="write-line"></div>
                            <div class="write-line"></div>
                        </div>
                    </li>`).join('')}
            </ol>
            ${data.exercises.some((ex) => ex.answer) ? `
                <div class="answer-key">
                    <h3>Answer Key</h3>
                    <ol>
                        ${data.exercises.map((ex) => `<li><span lang="${escapeHtml(meta.htmlLang)}">${escapeHtml(ex.answer || 'Open-ended practice')}</span>${ex.translation ? ` <span class="muted small">(${escapeHtml(ex.translation)})</span>` : ''}</li>`).join('')}
                    </ol>
                </div>` : ''}
          </section>`
        : '';

    const milestonesHtml = data.conversationMilestones.length > 0
        ? `<section class="card milestones-card">
            <h2>Conversation Milestones</h2>
            <ul class="checklist">
                ${data.conversationMilestones.map((item) => `<li><span class="checkbox"></span><span>${escapeHtml(item)}</span></li>`).join('')}
            </ul>
          </section>`
        : '';

    const toolbarHtml = showToolbar
        ? `<div class="print-toolbar no-print">
            <div>
                <strong>MumbleBee Lesson Sheet</strong> · ${escapeHtml(data.targetLanguage)} ${escapeHtml(data.cefrLevel)} Unit ${escapeHtml(data.unitNumber)}
            </div>
            <button type="button" onclick="window.print()">Print / Save as PDF</button>
          </div>`
        : '';

    return `<!doctype html>
<html lang="${escapeHtml(meta.htmlLang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(data.targetLanguage)} ${escapeHtml(data.cefrLevel)} Unit ${escapeHtml(data.unitNumber)} — ${escapeHtml(data.title)} | MumbleBee</title>
<style>
  @page {
    size: A4;
    margin: 9mm 11mm 10mm 11mm;
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    padding: ${showToolbar ? '16px 0 40px' : '0'};
    background: #fff;
    color: #29251f;
    font-family: ${meta.fontStack}, "Malgun Gothic", "Yu Gothic UI", "Microsoft YaHei UI", "Leelawadee UI", "Segoe UI", system-ui, sans-serif;
    font-size: 9pt;
    line-height: 1.38;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .print-toolbar {
    max-width: 780px;
    margin: 0 auto 14px;
    padding: 10px 16px;
    border-radius: 12px;
    background: #fff3c4;
    border: 1px solid #f5d07a;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 10pt;
  }
  .print-toolbar button {
    border: 0;
    border-radius: 999px;
    background: #f59e0b;
    color: #451a03;
    font-weight: 700;
    padding: 8px 16px;
    cursor: pointer;
    font-size: 9.5pt;
  }
  .page {
    max-width: ${showToolbar ? '780px' : '100%'};
    margin: 0 auto;
    padding: ${showToolbar ? '0 16px' : '0'};
  }
  .hero {
    border-radius: 13px;
    padding: 12px 16px;
    background: linear-gradient(135deg, #fff6da 0%, #fffaf0 65%, #ffffff 100%);
    border: 1.5px solid #f5d07a;
    margin-bottom: 8px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 5px;
  }
  .brand {
    font-size: 8.5pt;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #92400e;
  }
  .badges {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
  }
  .badge {
    display: inline-block;
    padding: 1.5px 8px;
    border-radius: 999px;
    font-size: 7.8pt;
    font-weight: 700;
    background: #29251f;
    color: #fff;
  }
  .badge-soft {
    background: #fde68a;
    color: #78350f;
  }
  h1 {
    margin: 1px 0 3px;
    font-size: 16pt;
    line-height: 1.18;
    font-weight: 900;
    color: #1c1917;
  }
  .theme {
    margin: 0 0 3px;
    font-size: 9pt;
    font-weight: 700;
    color: #b45309;
  }
  .description {
    margin: 0;
    color: #57534e;
    font-size: 8.8pt;
  }
  .card {
    border: 1px solid #f0e3cb;
    border-radius: 11px;
    padding: 9px 13px;
    margin-bottom: 7px;
    background: #ffffff;
    break-inside: avoid;
  }
  .grammar-card {
    background: #f5f7ff;
    border-color: #d9e0ff;
  }
  .culture-card {
    background: #fffbeb;
    border-color: #fde68a;
  }
  .milestones-card {
    background: #f0fdf4;
    border-color: #bbf7d0;
  }
  h2 {
    margin: 0 0 5px;
    font-size: 8.8pt;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #92400e;
  }
  .grammar-card h2 {
    color: #3730a3;
  }
  .milestones-card h2 {
    color: #166534;
  }
  h3 {
    margin: 0 0 2px;
    font-size: 9.2pt;
    font-weight: 800;
    color: #1c1917;
  }
  p {
    margin: 0 0 4px;
  }
  p:last-child {
    margin-bottom: 0;
  }
  .bullet-list {
    margin: 0;
    padding-left: 16px;
  }
  .bullet-list li {
    margin-bottom: 2px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 8.3pt;
  }
  thead th {
    text-align: left;
    background: #fef3c7;
    color: #78350f;
    font-weight: 800;
    padding: 4px 6px;
    border-bottom: 1.5px solid #f5d07a;
  }
  tbody td {
    padding: 5px 6px;
    border-bottom: 1px solid #f3ead8;
    vertical-align: top;
    word-break: keep-all;
  }
  thead th:last-child,
  tbody td:last-child {
    width: 34%;
  }
  tbody tr:last-child td {
    border-bottom: 0;
  }
  tr {
    break-inside: avoid;
  }
  .word-cell {
    font-size: 10pt;
    font-weight: 800;
    color: #1c1917;
    white-space: nowrap;
  }
  .meaning {
    font-weight: 700;
    color: #1c1917;
  }
  .example-target {
    margin-top: 2px;
    color: #44403c;
    word-break: keep-all;
  }
  .grammar-item + .grammar-item {
    margin-top: 7px;
    padding-top: 7px;
    border-top: 1px solid #e0e7ff;
  }
  .example-stack {
    margin-top: 4px;
    display: grid;
    gap: 4px;
  }
  .example-box {
    background: #fff;
    border: 1px solid #e0e7ff;
    border-radius: 8px;
    padding: 4px 8px;
  }
  .target {
    font-size: 9.8pt;
    font-weight: 700;
    color: #1c1917;
  }
  .dialogue-list {
    display: grid;
    gap: 5px;
  }
  .dialogue-line {
    background: #fffaf0;
    border: 1px solid #f3e4c6;
    border-radius: 8px;
    padding: 5px 10px;
    break-inside: avoid;
  }
  .speaker {
    font-size: 7.6pt;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #b45309;
    margin-bottom: 1px;
  }
  .exercise-list {
    margin: 0;
    padding-left: 16px;
  }
  .exercise-list li {
    margin-bottom: 6px;
    break-inside: avoid;
  }
  .exercise-type {
    display: inline-block;
    font-size: 7pt;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #78350f;
    background: #fef3c7;
    border-radius: 999px;
    padding: 1px 6px;
    margin-bottom: 2px;
  }
  .exercise-prompt {
    font-weight: 700;
    margin-bottom: 2px;
  }
  .token-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 4px 0;
  }
  .token {
    border: 1px solid #e7d8bc;
    background: #fffaf0;
    border-radius: 6px;
    padding: 1px 7px;
    font-size: 8.2pt;
    font-weight: 600;
  }
  .write-lines {
    margin-top: 4px;
  }
  .write-line {
    height: 15px;
    border-bottom: 1px dashed #d6c5a5;
  }
  .answer-key {
    margin-top: 7px;
    padding-top: 6px;
    border-top: 1px dashed #e5d5b7;
    font-size: 8.4pt;
    color: #44403c;
  }
  .answer-key ol {
    margin: 2px 0 0;
    padding-left: 16px;
  }
  .checklist {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 3px;
  }
  .checklist li {
    display: flex;
    align-items: flex-start;
    gap: 7px;
  }
  .checkbox {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-top: 2px;
    flex-shrink: 0;
    border: 1.5px solid #16a34a;
    border-radius: 3px;
    background: #fff;
  }
  .muted {
    color: #71695d;
  }
  .small {
    font-size: 7.7pt;
  }
  .mono {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 8pt;
  }
  footer {
    margin-top: 8px;
    padding-top: 5px;
    border-top: 1px solid #f0e3cb;
    display: flex;
    justify-content: space-between;
    font-size: 7.5pt;
    color: #8c8273;
  }
  @media print {
    .no-print {
      display: none !important;
    }
    body {
      padding: 0;
    }
    .page {
      max-width: none;
      padding: 0;
    }
  }
</style>
</head>
<body>
  ${toolbarHtml}
  <main class="page">
    <header class="hero">
      <div class="brand-row">
        <span class="brand">MumbleBee · ${escapeHtml(data.curriculumTitle)}</span>
        <span class="badges">
          <span class="badge">${escapeHtml(meta.badge)} · ${escapeHtml(data.cefrLevel)}</span>
          <span class="badge badge-soft">Unit ${escapeHtml(data.unitNumber)}</span>
          <span class="badge badge-soft">~${escapeHtml(data.durationMinutes)} min</span>
        </span>
      </div>
      <h1>${escapeHtml(data.title)}</h1>
      ${data.theme ? `<p class="theme">${escapeHtml(data.theme)}</p>` : ''}
      ${data.description ? `<p class="description">${escapeHtml(data.description)}</p>` : ''}
    </header>

    ${objectivesHtml}
    ${vocabHtml}
    ${grammarHtml}
    ${culturalHtml}
    ${dialogueHtml}
    ${exercisesHtml}
    ${milestonesHtml}

    <footer>
      <span>MumbleBee Curriculum Lesson Sheet${data.interest ? ` · ${escapeHtml(data.interest)}` : ''}</span>
      <span>${escapeHtml(data.targetLanguage)} · ${escapeHtml(data.cefrLevel)} · Unit ${escapeHtml(data.unitNumber)}</span>
    </footer>
  </main>
</body>
</html>`;
}

export function findHeadlessBrowser() {
    const candidates = [
        process.env.CHROME_PATH,
        process.env.EDGE_PATH,
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ].filter(Boolean);

    return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

export function renderHtmlToPdfBuffer(html) {
    const browserPath = findHeadlessBrowser();
    if (!browserPath)
        return null;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mumblebee-pdf-'));
    const htmlPath = path.join(tempDir, 'lesson.html');
    const pdfPath = path.join(tempDir, 'lesson.pdf');
    const userDataDir = path.join(tempDir, 'profile');
    try {
        fs.writeFileSync(htmlPath, html, 'utf-8');
        const fileUrl = `file:///${htmlPath.replaceAll('\\', '/')}`;
        const result = spawnSync(browserPath, [
            '--headless=new',
            '--disable-gpu',
            '--no-pdf-header-footer',
            `--user-data-dir=${userDataDir}`,
            `--print-to-pdf=${pdfPath}`,
            fileUrl,
        ], {
            encoding: 'utf-8',
            timeout: 30_000,
        });
        if (result.status !== 0 || !fs.existsSync(pdfPath))
            return null;
        const buffer = fs.readFileSync(pdfPath);
        return buffer.length > 0 ? buffer : null;
    }
    finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
        catch {
            // ignore temp cleanup failure
        }
    }
}
