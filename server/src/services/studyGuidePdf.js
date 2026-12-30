import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTER_CURRICULUMS, STARTER_LESSONS } from '../db/multiLangSeeds.js';
import { getLanguageGuidePack } from '../data/languageGuidePacks/index.js';
import { escapeHtml } from './lessonPdf.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const STUDY_GUIDE_DIR = path.resolve(__dirname, '../../../client/public/study-guides');

function slugify(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'guide';
}

export function buildStudyGuideFilename(targetLanguage, title, kind = 'topic') {
    const langSlug = slugify(targetLanguage);
    const titleSlug = slugify(title);
    if (kind === 'master')
        return `mumblebee-${langSlug}-complete-study-guide.pdf`;
    return `mumblebee-${langSlug}-${titleSlug}-study-guide.pdf`;
}

export function getMasterGuideId(language) {
    const pack = getLanguageGuidePack(language);
    return `${pack?.code || slugify(language)}-complete-guide`;
}

export function getTopicGuideId(starterLessonId) {
    return `${starterLessonId}-guide`;
}

export function findPreGeneratedStudyGuidePath(guideId) {
    if (!guideId || !/^[a-z0-9-]+$/i.test(guideId))
        return null;
    const pdfPath = path.join(STUDY_GUIDE_DIR, `${guideId}.pdf`);
    return fs.existsSync(pdfPath) ? pdfPath : null;
}

export function readStudyGuidesManifest() {
    const manifestPath = path.join(STUDY_GUIDE_DIR, 'manifest.json');
    if (!fs.existsSync(manifestPath))
        return { generatedAt: null, totalGuides: 0, guides: [] };
    try {
        return JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    }
    catch {
        return { generatedAt: null, totalGuides: 0, guides: [] };
    }
}

function renderTutorChallenge(tutorName, chapterLabel, objective, bullets, suggestedVocab, expressions, challenge, hint, htmlLang) {
    return `
    <div class="tutor-box">
      <div class="tutor-title">🐝 PRACTISE WITH ${escapeHtml(tutorName.toUpperCase())} — ${escapeHtml(chapterLabel)}</div>
      <p><strong>Objective:</strong> ${escapeHtml(objective)}</p>
      <ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
      ${suggestedVocab ? `<p class="tutor-meta"><strong>Suggested vocabulary:</strong> <span lang="${escapeHtml(htmlLang)}">${escapeHtml(suggestedVocab)}</span></p>` : ''}
      ${expressions ? `<p class="tutor-meta"><strong>Useful expressions:</strong> <span lang="${escapeHtml(htmlLang)}">${escapeHtml(expressions)}</span></p>` : ''}
      ${challenge ? `<p class="tutor-meta"><strong>Conversation challenge:</strong> ${escapeHtml(challenge)}</p>` : ''}
      ${hint ? `<p class="tutor-meta"><strong>Hint for beginners:</strong> <em>${escapeHtml(hint)}</em></p>` : ''}
    </div>`;
}

function renderEmblem(theme, size = 'large') {
    if (theme.emblemShape === 'heart') {
        const w = size === 'large' ? 148 : 66;
        return `
        <svg width="${w}" height="${Math.round(w * 0.9)}" viewBox="0 0 160 144" aria-hidden="true">
          <path d="M80 132 C80 132 16 90 16 46 C16 24 34 10 54 10 C67 10 75 18 80 28 C85 18 93 10 106 10 C126 10 144 24 144 46 C144 90 80 132 80 132 Z"
                fill="${escapeHtml(theme.accent)}" stroke="${escapeHtml(theme.gold)}" stroke-width="10" stroke-linejoin="round" />
          <text x="80" y="76" text-anchor="middle" fill="#fff" font-size="28" font-weight="900">${escapeHtml(theme.emblemText)}</text>
        </svg>`;
    }
    const dim = size === 'large' ? 132 : 58;
    const fontSize = theme.emblemText.length > 4 ? (size === 'large' ? 24 : 11) : (size === 'large' ? 32 : 14);
    return `
    <svg width="${dim}" height="${dim}" viewBox="0 0 140 140" aria-hidden="true">
      <circle cx="70" cy="70" r="60" fill="${escapeHtml(theme.accent)}" stroke="${escapeHtml(theme.gold)}" stroke-width="8" />
      <text x="70" y="78" text-anchor="middle" fill="#fff" font-size="${fontSize}" font-weight="900">${escapeHtml(theme.emblemText)}</text>
    </svg>`;
}

function renderChapterBanner(number, title, subtitle, canDo, badges, gradient, theme) {
    return `
    <div class="ch-banner" style="background:${gradient};">
      <div class="ch-banner-text">
        <div class="ch-kicker">CHAPTER ${escapeHtml(number)}</div>
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<div class="ch-sub">${escapeHtml(subtitle)}</div>` : ''}
        <p class="ch-cando"><strong>After this chapter you can:</strong> ${escapeHtml(canDo)}</p>
        <div class="depth-row">
          ${badges.map((b) => `<span class="depth-pill depth-${b.toLowerCase().replaceAll(' ', '-')}">${escapeHtml(b)}</span>`).join('')}
        </div>
      </div>
      <div class="ch-banner-icon">${renderEmblem(theme, 'small')}</div>
    </div>`;
}

function renderVocabCard(item, htmlLang) {
    const word = item.word || item.wordOrPhrase || '';
    const rom = item.romanization || item.reading || '';
    const guide = item.guide || item.pronunciationGuide || '';
    const meaning = item.meaning || item.englishMeaning || item.nativeTranslation || '';
    const pos = item.pos || item.partOfSpeech || 'vocab';
    const example = item.example || item.exampleTarget || item.contextSentence || '';
    const exampleEn = item.exampleEn || item.exampleEnglish || '';
    const note = item.note || item.phoneticNotes || '';
    return `
    <div class="vocab-card">
      <div class="vocab-word" lang="${escapeHtml(htmlLang)}">${escapeHtml(word)}${item.reading && item.reading !== word ? ` <span class="vocab-reading">(${escapeHtml(item.reading)})</span>` : ''}</div>
      ${rom ? `<div class="vocab-rom">${escapeHtml(rom)}</div>` : ''}
      ${guide ? `<div class="vocab-guide">${escapeHtml(guide)}</div>` : ''}
      <div class="vocab-meaning">${escapeHtml(meaning)} <span class="pos-pill">${escapeHtml(pos)}</span></div>
      ${example ? `<div class="vocab-ex" lang="${escapeHtml(htmlLang)}">${escapeHtml(example)}</div>` : ''}
      ${exampleEn ? `<div class="vocab-ex-en">${escapeHtml(exampleEn)}</div>` : ''}
      ${note ? `<div class="vocab-note">${escapeHtml(note)}</div>` : ''}
    </div>`;
}

function renderMindMap(centerTitle, centerSub, clusters, theme) {
    const [c1, c2, c3, c4] = clusters;
    const words = centerTitle.split(/\s+/).filter(Boolean);
    const shortLine1 = words.length > 1 ? words.slice(0, Math.min(2, words.length)).join(' ').slice(0, 12) : centerTitle.slice(0, 12);
    const shortLine2 = centerSub.slice(0, 14);
    return `
    <div class="mindmap-wrap">
      <div class="mindmap-title">Mind map: ${escapeHtml(centerTitle)}</div>
      <svg viewBox="0 0 680 185" class="mindmap-svg" aria-hidden="true">
        <line x1="340" y1="92" x2="145" y2="48" stroke="${escapeHtml(theme.accent)}" stroke-width="2.5" opacity="0.55" />
        <line x1="340" y1="92" x2="535" y2="48" stroke="${escapeHtml(theme.accent)}" stroke-width="2.5" opacity="0.55" />
        <line x1="340" y1="92" x2="145" y2="138" stroke="${escapeHtml(theme.accent)}" stroke-width="2.5" opacity="0.55" />
        <line x1="340" y1="92" x2="535" y2="138" stroke="${escapeHtml(theme.accent)}" stroke-width="2.5" opacity="0.55" />

        <rect x="20" y="18" width="210" height="58" rx="12" fill="#fff" stroke="#16a34a" stroke-width="2" />
        <text x="125" y="42" text-anchor="middle" font-size="12" font-weight="800" fill="#14532d">${escapeHtml(c1.title)}</text>
        <text x="125" y="61" text-anchor="middle" font-size="10.5" fill="#57534e">${escapeHtml(c1.items)}</text>

        <rect x="450" y="18" width="210" height="58" rx="12" fill="#fff" stroke="#0d9488" stroke-width="2" />
        <text x="555" y="42" text-anchor="middle" font-size="12" font-weight="800" fill="#115e59">${escapeHtml(c2.title)}</text>
        <text x="555" y="61" text-anchor="middle" font-size="10.5" fill="#57534e">${escapeHtml(c2.items)}</text>

        <rect x="20" y="108" width="210" height="58" rx="12" fill="#fff" stroke="#2563eb" stroke-width="2" />
        <text x="125" y="132" text-anchor="middle" font-size="12" font-weight="800" fill="#1e3a8a">${escapeHtml(c3.title)}</text>
        <text x="125" y="151" text-anchor="middle" font-size="10.5" fill="#57534e">${escapeHtml(c3.items)}</text>

        <rect x="450" y="108" width="210" height="58" rx="12" fill="#fff" stroke="#d97706" stroke-width="2" />
        <text x="555" y="132" text-anchor="middle" font-size="12" font-weight="800" fill="#92400e">${escapeHtml(c4.title)}</text>
        <text x="555" y="151" text-anchor="middle" font-size="10.5" fill="#57534e">${escapeHtml(c4.items)}</text>

        <circle cx="340" cy="92" r="52" fill="${escapeHtml(theme.accent)}" />
        <text x="340" y="88" text-anchor="middle" font-size="10.5" font-weight="900" fill="#fff">${escapeHtml(shortLine1)}</text>
        <text x="340" y="106" text-anchor="middle" font-size="9" fill="#fef3c7">${escapeHtml(shortLine2)}</text>
      </svg>
    </div>`;
}

function renderDialogueBlock(dialogue, idx, htmlLang, accentColors) {
    const speakerColors = ['#6d28d9', '#db2777', '#0d9488', '#ea580c'];
    const speakerMap = new Map();
    const getSpeakerColor = (name) => {
        if (!speakerMap.has(name))
            speakerMap.set(name, speakerColors[speakerMap.size % speakerColors.length]);
        return speakerMap.get(name);
    };
    return `
    <div class="dialogue-card">
      <div class="dialogue-head">
        <strong>${idx + 1} · ${escapeHtml(dialogue.title)}</strong>
        ${dialogue.level ? `<span class="depth-pill depth-${dialogue.level.toLowerCase().replaceAll(' ', '-')}">${escapeHtml(dialogue.level)}</span>` : ''}
        <span class="audio-chip">▶ audio d${idx + 1}</span>
      </div>
      <div class="dialogue-lines">
        ${dialogue.lines.map((line) => `
          <div class="d-line">
            <span class="speaker-pill" style="background:${getSpeakerColor(line.speaker)};">${escapeHtml(line.speaker)}</span>
            <div class="d-text">
              <div class="d-target" lang="${escapeHtml(htmlLang)}">${escapeHtml(line.target || line.text)}</div>
              ${line.rom ? `<div class="d-rom">${escapeHtml(line.rom)}</div>` : ''}
              ${line.en || line.translation ? `<div class="d-en">${escapeHtml(line.en || line.translation)}</div>` : ''}
            </div>
          </div>`).join('')}
      </div>
      ${dialogue.note ? `<div class="callout-pink compact"><strong>POLITENESS / CULTURE:</strong> ${escapeHtml(dialogue.note)}</div>` : ''}
    </div>`;
}

function buildGuidePayload({ language, kind = 'topic', topicLesson = null, allLessons = null }) {
    const pack = getLanguageGuidePack(language);
    if (!pack)
        throw new Error(`No language guide pack configured for ${language}`);

    const starterCurriculum = STARTER_CURRICULUMS[language];
    const lessons = allLessons || (topicLesson ? [topicLesson] : (starterCurriculum?.lessons || []));
    const isMaster = kind === 'master';

    const coverTitle = isMaster ? pack.language : (topicLesson?.title || pack.language);
    const coverSubtitle = isMaster
        ? `${pack.nativeName} Complete Bonus Study Guide`
        : `${pack.nativeName} · ${topicLesson?.theme || 'Topic Study Guide'}`;
    const coverTags = isMaster
        ? 'Sounds · Vocabulary · Grammar · Dialogues · Culture · Practice'
        : `${topicLesson?.cefrLevel || 'A1–B2'} · Vocab · Grammar · Dialogues · Practice`;

    // Gather topic vocabulary first, then supplement with language pack core vocab
    const topicVocab = lessons.flatMap((lesson) =>
        (lesson.vocabulary || lesson.vocabItems || []).map((item) => ({
            word: item.word || item.wordOrPhrase || '',
            reading: item.reading || '',
            romanization: item.romanization || '',
            guide: item.pronunciationGuide || item.guide || '',
            meaning: item.meaning || item.englishMeaning || item.nativeTranslation || '',
            pos: item.partOfSpeech || lesson.cefrLevel || 'topic',
            example: item.exampleTarget || item.contextSentence || '',
            exampleEn: item.exampleEnglish || '',
            note: item.phoneticNotes || (isMaster ? `From: ${lesson.title}` : ''),
        }))
    );

    const vocabCards = [...topicVocab, ...pack.extraVocab].slice(0, isMaster ? 18 : 8);

    // Gather dialogues from topic(s) + pack
    const topicDialogues = lessons
        .filter((l) => Array.isArray(l.dialogue) && l.dialogue.length > 0)
        .map((l) => ({
            title: `${l.title} (${l.cefrLevel || 'Core'})`,
            level: l.cefrLevel === 'B1' || l.cefrLevel === 'B2' ? 'DEVELOPING' : 'FOUNDATION',
            lines: l.dialogue.map((line) => ({
                speaker: line.speaker,
                target: line.target || line.text || '',
                en: line.translation || '',
            })),
            note: l.culturalNote || '',
        }));

    const dialogues = [...topicDialogues, ...pack.extraDialogues];

    // Gather topic exercises
    const topicExercises = lessons.flatMap((l) => {
        const list = Array.isArray(l.exercises) && l.exercises.length > 0
            ? l.exercises
            : l.exercise
                ? [l.exercise]
                : [];
        return list.filter((ex) => ex?.prompt).map((ex) => ({
            topic: l.title,
            prompt: ex.prompt,
            answer: ex.answer || ex.targetText || '',
        }));
    });

    // Build grammar facts + cultural notes
    const culturalNotes = lessons
        .map((l) => l.culturalNote ? { title: l.title, body: l.culturalNote } : null)
        .filter(Boolean);

    const factsRows = isMaster
        ? lessons.map((l, idx) => [`Unit ${idx + 1} · ${l.cefrLevel}`, l.title, l.theme || (l.grammarTargets || []).join(', ')])
        : [
            ['Topic', topicLesson?.title || pack.language, topicLesson?.theme || ''],
            ['CEFR Level', topicLesson?.cefrLevel || 'A1', 'Recommended learning level'],
            ['Grammar Focus', (topicLesson?.grammarTargets || []).join(' · ') || 'Core patterns', topicLesson?.grammarExplanation || ''],
            ['Key Words', (topicVocab.map((v) => v.word).filter(Boolean).join(' · ')) || 'Included in Ch. 3', 'High-value words for this topic'],
            ['Tutor', pack.tutorName, `Practise every chapter with ${pack.tutorName}`],
        ];

    const mindClusters = [
        { title: 'Core Topic', items: (topicVocab.slice(0, 3).map((v) => v.word).join(' · ')) || pack.language },
        { title: 'Everyday Boost', items: pack.extraVocab.slice(0, 3).map((v) => v.word).join(' · ') },
        { title: 'Reactions', items: pack.reactions.slice(0, 3).map((r) => r.target).join(' · ') },
        { title: 'Politeness', items: pack.speechLevels.levels.map((l) => l.name.split(' ')[0]).join(' · ') },
    ];

    const matchPairs = vocabCards.slice(0, 6).map((v, i) => ({
        num: i + 1,
        word: v.word,
        letter: String.fromCharCode(97 + i),
        meaning: v.meaning,
    }));

    return {
        pack,
        isMaster,
        coverTitle,
        coverSubtitle,
        coverTags,
        lessons,
        vocabCards,
        topicVocab,
        dialogues,
        topicExercises,
        culturalNotes,
        factsRows,
        mindClusters,
        matchPairs,
        chapters: [
            { num: 1, title: isMaster ? `Meet ${pack.language}` : `Meet the Topic & ${pack.language}`, sub: pack.nativeName },
            { num: 2, title: 'Sounds You Need', sub: pack.romanizationLabel },
            { num: 3, title: isMaster ? 'Essential Vocabulary Bank' : 'Topic & Core Vocabulary', sub: `${vocabCards.length} cards + mind map` },
            { num: 4, title: 'Natural Expressions & Reactions', sub: 'Tone, flow & natural replies' },
            { num: 5, title: 'Grammar Through Context', sub: `${pack.grammarPoints.length} core patterns` },
            { num: 6, title: 'Speech Levels & Politeness', sub: 'Formal, polite & casual' },
            { num: 7, title: 'Natural Conversations', sub: `${dialogues.length} original dialogues` },
            { num: 8, title: 'Common Mistakes', sub: 'Spot & fix before they stick' },
            { num: 9, title: 'Practice Activities & Answer Key', sub: 'Exercises & quick checks' },
            { num: 10, title: 'Revision Sheet', sub: 'One-page glanceable summary' },
        ],
    };
}

export function renderStudyGuideHtml(options) {
    const g = buildGuidePayload(options);
    const { pack } = g;
    const { theme, tutorName, htmlLang } = pack;
    const showToolbar = options.includePrintToolbar === true;

    const top12Words = g.vocabCards.slice(0, 12).map((v) => v.word).filter(Boolean).join(' · ');

    const toolbarHtml = showToolbar
        ? `<div class="print-toolbar no-print">
            <div><strong>MumbleBee Study Guide</strong> · ${escapeHtml(g.coverTitle)} (${escapeHtml(pack.language)})</div>
            <button type="button" onclick="window.print()">Print / Save as PDF</button>
          </div>`
        : '';

    const coverHtml = `
    <section class="cover-page" style="background: linear-gradient(155deg, ${escapeHtml(theme.coverStart)} 0%, ${escapeHtml(theme.coverMid)} 52%, ${escapeHtml(theme.coverEnd)} 100%);">
      <div class="cover-orb orb-a" style="background:${escapeHtml(theme.orbA)};"></div>
      <div class="cover-orb orb-b" style="background:${escapeHtml(theme.orbB)};"></div>
      <div class="cover-spark s1" style="background:${escapeHtml(theme.gold)};"></div>
      <div class="cover-spark s2" style="background:${escapeHtml(theme.gold)};"></div>
      <div class="cover-spark s3" style="background:${escapeHtml(theme.gold)};"></div>
      <div class="cover-inner">
        <div class="cover-kicker">MUMBLEBEE · LEARN THROUGH YOUR INTERESTS</div>
        <div class="cover-main">
          <h1 class="cover-title">${escapeHtml(g.coverTitle)}</h1>
          <div class="cover-sub" lang="${escapeHtml(htmlLang)}">${escapeHtml(g.coverSubtitle)}</div>
          <div class="cover-emblem">${renderEmblem(theme, 'large')}</div>
        </div>
        <div class="cover-foot">
          <div class="cover-guide-label" style="color:${escapeHtml(theme.gold)};">${escapeHtml(pack.language)} ${g.isMaster ? 'Complete Study Guide' : 'Bonus Study Guide'}</div>
          <div class="cover-tags">${escapeHtml(g.coverTags)}</div>
          <div class="cover-aud">${escapeHtml(pack.audience)}</div>
          <div class="cover-tagline">${escapeHtml(pack.tagline)} · Practise with ${escapeHtml(tutorName)}</div>
        </div>
      </div>
    </section>`;

    const tocHtml = `
    <section class="content-page page-break">
      <h1 class="page-h1">Contents</h1>
      <p class="muted">Click any chapter to jump straight to it.</p>
      <ol class="toc-list">
        ${g.chapters.map((ch) => `
          <li>
            <a href="#ch-${ch.num}" class="toc-link">
              <span class="toc-num" style="color:${escapeHtml(theme.accent)};">${ch.num}</span>
              <span class="toc-title">${escapeHtml(ch.title)}</span>
              <span class="toc-sub">${escapeHtml(ch.sub)}</span>
              <span class="toc-dots"></span>
              <span class="toc-badge">Ch ${ch.num}</span>
            </a>
          </li>`).join('')}
      </ol>

      <div class="callout-soft" style="margin-top:26px;border-color:${escapeHtml(theme.accent)};background:${escapeHtml(theme.accentSoft)};">
        <h3 style="color:${escapeHtml(theme.accentDark)};margin-bottom:6px;">What is inside this bonus guide?</h3>
        <p>${g.isMaster
            ? `This master guide brings together all ${g.lessons.length} curriculum topics for ${escapeHtml(pack.language)} in one structured reference — from first sounds to natural conversations, politeness, mistakes, practice activities, and a one-page revision sheet.`
            : `This bonus guide takes you deep into <strong>${escapeHtml(g.coverTitle)}</strong> for ${escapeHtml(pack.language)} learners — pairing topic vocabulary, cultural context, and dialogues with full sound rules, grammar patterns, speech levels, practice exercises, and a one-page revision sheet.`}</p>
      </div>
    </section>`;

    const howToUseHtml = `
    <section class="content-page page-break">
      <h1 class="page-h1">How to use this guide</h1>
      <p>MumbleBee is built on one idea: <strong>conversation first, learning naturally follows.</strong> Read a section, then take it straight into live conversation with ${escapeHtml(tutorName)}. Every chapter ends with a <strong>PRACTISE WITH ${escapeHtml(tutorName.toUpperCase())}</strong> challenge.</p>

      <h3 class="sec-h3">Colour system</h3>
      <table class="clean-table">
        <thead><tr style="background:${escapeHtml(theme.accentDark)};"><th>Colour</th><th>What it means</th></tr></thead>
        <tbody>
          <tr><td><span class="color-pill c-blue">Blue</span></td><td>Grammar and sentence structure</td></tr>
          <tr><td><span class="color-pill c-green">Green</span></td><td>Vocabulary and mind maps</td></tr>
          <tr><td><span class="color-pill c-purple">Purple</span></td><td>Pronunciation and sound rules</td></tr>
          <tr><td><span class="color-pill c-orange">Orange</span></td><td>Important expressions and natural reactions</td></tr>
          <tr><td><span class="color-pill c-pink">Pink</span></td><td>Cultural information and politeness notes</td></tr>
          <tr><td><span class="color-pill c-red">Red</span></td><td>Common mistakes and warnings</td></tr>
        </tbody>
      </table>

      <h3 class="sec-h3">Depth labels</h3>
      <p class="depth-legend">
        <span class="depth-pill depth-foundation">FOUNDATION</span> essential everyday ${escapeHtml(pack.language)}.
        <span class="depth-pill depth-developing">DEVELOPING</span> natural, longer sentences.
        <span class="depth-pill depth-advanced-insight">ADVANCED INSIGHT</span> nuance, register, and slang.
      </p>

      <h3 class="sec-h3">Three layers on every example</h3>
      <div class="example-layer-card">
        <div class="el-target" lang="${escapeHtml(htmlLang)}">${escapeHtml(pack.exampleBreakdown.target)}</div>
        <div class="el-rom">${escapeHtml(pack.exampleBreakdown.romanization)} <em>(${escapeHtml(pack.romanizationLabel)})</em></div>
        <div class="el-guide">${escapeHtml(pack.exampleBreakdown.guide)} <em>(learner guide)</em></div>
        <div class="el-en">${escapeHtml(pack.exampleBreakdown.meaning)}</div>
      </div>

      <h3 class="sec-h3">Study plan</h3>
      <ol class="study-steps">
        <li><strong>Chapters 1–2:</strong> first session — orient yourself and lock in the key sounds.</li>
        <li><strong>Chapters 3–4:</strong> vocabulary cards, mind map, and natural reactions.</li>
        <li><strong>Chapters 5–6:</strong> grammar through context and politeness levels, slowly.</li>
        <li><strong>Chapters 7–10:</strong> read dialogues aloud, test yourself, and keep the revision sheet handy.</li>
      </ol>

      <div class="callout-pink" style="margin-top:16px;">
        <div class="callout-label">ABOUT THIS GUIDE</div>
        <p>${escapeHtml(pack.aboutNote)}</p>
      </div>
    </section>`;

    const ch1Html = `
    <section id="ch-1" class="content-page page-break">
      ${renderChapterBanner(1, g.chapters[0].title, g.chapters[0].sub,
        `introduce the topic in ${pack.language}, recognise key cultural context, and build your first natural sentence.`,
        ['FOUNDATION'], theme.heroGradients[0], theme)}

      <div class="callout-green">
        <div class="callout-label">WHAT YOU WILL BE ABLE TO DO</div>
        <ul>
          <li>Talk naturally about <strong>${escapeHtml(g.isMaster ? `everyday ${pack.language} topics` : g.coverTitle)}</strong> using real phrases people actually say.</li>
          <li>Use the right pronunciation habits and rhythm instead of guessing from English spelling.</li>
          <li>Choose the right level of politeness so you sound warm and respectful.</li>
          <li>Keep conversations flowing with natural reactions and follow-up questions with ${escapeHtml(tutorName)}.</li>
        </ul>
      </div>

      <h3 class="sec-h3">${g.isMaster ? `${escapeHtml(pack.language)} Starter Curriculum at a Glance` : `${escapeHtml(g.coverTitle)} at a Glance`}</h3>
      <table class="clean-table">
        <thead><tr style="background:${escapeHtml(theme.accent)};"><th>${g.isMaster ? 'Unit' : 'Focus'}</th><th>${g.isMaster ? 'Topic' : 'Details'}</th><th>${g.isMaster ? 'Theme / Grammar' : 'Notes'}</th></tr></thead>
        <tbody>
          ${g.factsRows.map((row) => `<tr><td class="bold">${escapeHtml(row[0])}</td><td lang="${escapeHtml(htmlLang)}">${escapeHtml(row[1])}</td><td>${escapeHtml(row[2])}</td></tr>`).join('')}
        </tbody>
      </table>

      ${g.culturalNotes.slice(0, 2).map((note) => `
        <div class="callout-pink">
          <div class="callout-label">CULTURAL NOTE · ${escapeHtml(note.title.toUpperCase())}</div>
          <p>${escapeHtml(note.body)}</p>
        </div>`).join('')}

      <h3 class="sec-h3">${escapeHtml(pack.language)} in 60 seconds</h3>
      <div class="callout-blue">
        <div class="callout-label">FOUR BIG IDEAS</div>
        <ol class="tight-ol">${pack.bigIdeas.map((idea) => `<li>${escapeHtml(idea)}</li>`).join('')}</ol>
      </div>

      <div class="sentence-tokens">
        ${pack.sampleBreakdown.tokens.map((tok) => `<span class="s-tok role-${escapeHtml(tok.role)}" lang="${escapeHtml(htmlLang)}">${escapeHtml(tok.text)}</span>`).join('')}
      </div>
      <div class="muted small"><em>${escapeHtml(pack.sampleBreakdown.romanization)}</em> — ${escapeHtml(pack.sampleBreakdown.gloss)}</div>

      ${renderTutorChallenge(
        tutorName,
        'Chapter 1',
        `introduce yourself and talk about ${g.isMaster ? `your ${pack.language} goals` : g.coverTitle}.`,
        [
            `Greet ${tutorName} politely in ${pack.language}.`,
            'Share one thing you want to talk about from this guide.',
            `Ask ${tutorName} a simple follow-up question.`,
        ],
        g.topicVocab.slice(0, 4).map((v) => v.word).join(', '),
        pack.exampleBreakdown.target,
        `Keep a 3-turn warm-up chat about why you chose ${g.isMaster ? pack.language : g.coverTitle}.`,
        'Copy the starter sentence above and swap in one word of your own.',
        htmlLang,
    )}
    </section>`;

    const ch2Html = `
    <section id="ch-2" class="content-page page-break">
      ${renderChapterBanner(2, 'Sounds You Need', pack.romanizationLabel,
        `read ${pack.language} sounds more confidently and avoid the most common pronunciation traps.`,
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[1], theme)}

      <p>${escapeHtml(pack.soundIntro)}</p>

      <div class="callout-purple">
        <div class="callout-label">${escapeHtml(pack.romanizationLabel.toUpperCase())} VS LEARNER GUIDE</div>
        <p>Every key word shows the target script, standard <em>${escapeHtml(pack.romanizationLabel)}</em>, and a purple <strong>learner guide</strong> to highlight spoken rhythm, syllables, tones, or linking.</p>
      </div>

      <h3 class="sec-h3">Say these key words right</h3>
      <table class="clean-table">
        <thead><tr style="background:${escapeHtml(theme.accent)};"><th>${escapeHtml(pack.language)}</th><th>Romanization</th><th>Learner guide</th><th>Watch out for</th></tr></thead>
        <tbody>
          ${pack.soundWords.map((w) => `<tr><td class="bold" lang="${escapeHtml(htmlLang)}">${escapeHtml(w.target)}</td><td>${escapeHtml(w.romanization)}</td><td class="purple-text">${escapeHtml(w.guide)}</td><td>${escapeHtml(w.note)}</td></tr>`).join('')}
        </tbody>
      </table>
      <div class="audio-row"><span class="audio-chip">▶ audio ch2-sounds</span> <span class="muted small">Shadow each phrase aloud twice at 0.75× speed in MumbleBee.</span></div>

      <h3 class="sec-h3">Core sound rules</h3>
      <table class="clean-table">
        <thead><tr style="background:${escapeHtml(theme.accentDark)};"><th>Pattern</th><th>How it works</th><th>Example</th></tr></thead>
        <tbody>
          ${pack.soundRules.map((r) => `<tr><td class="bold">${escapeHtml(r.pattern)}</td><td>${escapeHtml(r.rule)}</td><td lang="${escapeHtml(htmlLang)}">${escapeHtml(r.example)}</td></tr>`).join('')}
        </tbody>
      </table>

      <div class="callout-gold">
        <div class="callout-label">HOW TO REMEMBER IT</div>
        <p>${escapeHtml(pack.soundTip)}</p>
      </div>

      ${renderTutorChallenge(
        tutorName,
        'Chapter 2',
        'pronounce the key words above clearly and smoothly.',
        [
            'Say each word in the table aloud for ' + tutorName + '.',
            `Ask ${tutorName} to repeat one tricky sound slowly.`,
            'Shadow one sentence copying rhythm and melody.',
        ],
        pack.soundWords.slice(0, 4).map((w) => w.target).join(', '),
        null,
        `Read all 6 key words without looking at the guide and ask ${tutorName} which one improved most.`,
        'Focus on rhythm and key sound rules before worrying about speed.',
        htmlLang,
    )}
    </section>`;

    const ch3Html = `
    <section id="ch-3" class="content-page page-break">
      ${renderChapterBanner(3, g.chapters[2].title, g.chapters[2].sub,
        `recognise and use essential ${g.isMaster ? pack.language : g.coverTitle} vocabulary in real sentences.`,
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[2], theme)}

      <p>Words are grouped for real conversation, not alphabetically. Each card shows the word, romanization, purple pronunciation guide, meaning, example sentence, and usage note.</p>

      <div class="vocab-grid">
        ${g.vocabCards.map((item) => renderVocabCard(item, htmlLang)).join('')}
      </div>

      ${renderMindMap(g.isMaster ? pack.language : g.coverTitle, pack.nativeName, g.mindClusters, theme)}

      ${renderTutorChallenge(
        tutorName,
        'Chapter 3',
        'turn passive vocabulary into active speaking.',
        [
            `Pick 3 words from the cards above and use each in your own sentence.`,
            `Ask ${tutorName} for one extra everyday word related to this topic.`,
            'Add any new words you want to keep into your MumbleBee flashcards.',
        ],
        g.vocabCards.slice(0, 5).map((v) => v.word).join(', '),
        null,
        `Describe a short real-life moment using at least 4 cards from this chapter.`,
        'Say the example sentence first, then swap just one word.',
        htmlLang,
    )}
    </section>`;

    const ch4Html = `
    <section id="ch-4" class="content-page page-break">
      ${renderChapterBanner(4, 'Natural Expressions & Reactions', 'Tone, flow & natural replies',
        'react naturally like a local, soften disagreements, and keep a conversation moving.',
        ['FOUNDATION', 'DEVELOPING', 'ADVANCED INSIGHT'], theme.heroGradients[3], theme)}

      <p>Short listener reactions carry real conversations. Tone labels tell you whether a phrase is safe with anyone (<strong>Polite</strong>), best with peers (<strong>Friendly / Casual</strong>), or playful (<strong>Slang</strong>).</p>

      <table class="clean-table">
        <thead><tr style="background:${escapeHtml(theme.accent)};"><th>${escapeHtml(pack.language)}</th><th>Romanization</th><th>Meaning</th><th>Tone</th><th>When to use it</th></tr></thead>
        <tbody>
          ${pack.reactions.map((r) => `<tr><td class="bold" lang="${escapeHtml(htmlLang)}">${escapeHtml(r.target)}</td><td>${escapeHtml(r.romanization)}</td><td>${escapeHtml(r.meaning)}</td><td><span class="tone-pill">${escapeHtml(r.tone)}</span></td><td>${escapeHtml(r.when)}</td></tr>`).join('')}
        </tbody>
      </table>

      <div class="callout-gold" style="margin-top:12px;">
        <div class="callout-label">TEXTBOOK VS NATURAL SPEECH</div>
        <table class="inner-table">
          <thead><tr><th>Textbook version</th><th>What people actually say</th><th>Why</th></tr></thead>
          <tbody>
            ${pack.textbookVsNatural.map((row) => `<tr><td lang="${escapeHtml(htmlLang)}">${escapeHtml(row.textbook)}</td><td class="bold" lang="${escapeHtml(htmlLang)}">${escapeHtml(row.natural)}</td><td>${escapeHtml(row.why)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>

      <h3 class="sec-h3">Keep any conversation going (4-step loop)</h3>
      <div class="flow-row">
        ${pack.flowSteps.map((s, i) => `
          <div class="flow-step flow-${i}">
            <div class="flow-label">${escapeHtml(s.step)}</div>
            <div class="flow-sample" lang="${escapeHtml(htmlLang)}">${escapeHtml(s.sample)}</div>
          </div>`).join('')}
      </div>

      ${renderTutorChallenge(
        tutorName,
        'Chapter 4',
        'react naturally and keep 5 exchanges going.',
        [
            'Use 3 different reactions from the table during one chat.',
            'Share your own preference, then bounce the question back.',
            'Practise disagreeing politely once without sounding blunt.',
        ],
        pack.reactions.slice(0, 5).map((r) => r.target).join(', '),
        null,
        `Hold a 5-turn chat with ${tutorName} using the React → Share → Ask → Agree loop.`,
        'Keep one go-to surprise reaction ready whenever you need thinking time.',
        htmlLang,
    )}
    </section>`;

    const ch5Html = `
    <section id="ch-5" class="content-page page-break">
      ${renderChapterBanner(5, 'Grammar Through Context', `${pack.grammarPoints.length} core patterns`,
        `build accurate, natural ${pack.language} sentences without memorising dry tables.`,
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[5], theme)}

      ${pack.grammarPoints.map((gp) => `
        <div class="grammar-block">
          <div class="gp-head">
            <span class="gp-code" style="background:${escapeHtml(theme.accent)};">${escapeHtml(gp.code)}</span>
            <strong>${escapeHtml(gp.title)}</strong>
            <span class="depth-pill depth-${gp.level.toLowerCase().replaceAll(' ', '-')}">${escapeHtml(gp.level)}</span>
          </div>
          <div class="gp-meta">
            <div><strong>What it means:</strong> ${escapeHtml(gp.meaning)}</div>
            <div><strong>When to use it:</strong> ${escapeHtml(gp.when)}</div>
            <div><strong>Formula:</strong> <code>${escapeHtml(gp.formula)}</code></div>
          </div>
          <div class="gp-example" lang="${escapeHtml(htmlLang)}">${escapeHtml(gp.example)} <span class="muted small">· ${escapeHtml(gp.exampleRom)}</span></div>
          <table class="clean-table compact-table">
            <thead><tr style="background:${escapeHtml(theme.accentDark)};"><th>${escapeHtml(pack.language)}</th><th>Romanization</th><th>English</th></tr></thead>
            <tbody>
              ${gp.rows.map((r) => `<tr><td lang="${escapeHtml(htmlLang)}">${escapeHtml(r[0])}</td><td>${escapeHtml(r[1])}</td><td>${escapeHtml(r[2])}</td></tr>`).join('')}
            </tbody>
          </table>
          <div class="callout-red compact"><strong>COMMON MISTAKE:</strong> ${escapeHtml(gp.mistake)}</div>
          <div class="mini-ab">
            <div><span class="ab-badge ab-a">A</span> <span lang="${escapeHtml(htmlLang)}">${escapeHtml(gp.miniA)}</span></div>
            <div><span class="ab-badge ab-b">B</span> <span lang="${escapeHtml(htmlLang)}">${escapeHtml(gp.miniB)}</span></div>
          </div>
          <div class="quick-check"><strong>Quick check ${escapeHtml(gp.code)}:</strong> ${escapeHtml(gp.quickCheck)}</div>
        </div>`).join('')}

      ${renderTutorChallenge(
        tutorName,
        'Chapter 5',
        'use today’s grammar patterns in live sentences.',
        [
            `Say one original sentence for each pattern (${pack.grammarPoints.map((g) => g.code).join(', ')}).`,
            `Ask ${tutorName} to catch and explain any small mistake.`,
            'Turn one statement into a question and ask it aloud.',
        ],
        null,
        null,
        `Answer 3 quick prompts from ${tutorName} using at least two grammar patterns correctly.`,
        'Copy a model row and swap just the noun or time word.',
        htmlLang,
    )}
    </section>`;

    const ch6Html = `
    <section id="ch-6" class="content-page page-break">
      ${renderChapterBanner(6, 'Speech Levels & Politeness', 'Formal, polite & casual',
        'choose the right tone for strangers, elders, new friends, and close peers.',
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[4], theme)}

      <p>${escapeHtml(pack.speechLevels.intro)}</p>

      <div class="level-tree">
        <div class="tree-root" style="background:${escapeHtml(theme.accentDark)};">Who are you talking to?</div>
        <div class="tree-branches">
          ${pack.speechLevels.levels.map((lv, i) => `
            <div class="tree-card tree-${i}">
              <div class="tree-cue">${escapeHtml(lv.cue)}</div>
              <div class="tree-name">${escapeHtml(lv.name)}</div>
              <div class="tree-when">${escapeHtml(lv.when)}</div>
              <div class="tree-sample" lang="${escapeHtml(htmlLang)}">${escapeHtml(lv.sample)}</div>
            </div>`).join('')}
        </div>
      </div>

      <h3 class="sec-h3">Same idea, three levels</h3>
      <table class="clean-table">
        <thead><tr style="background:${escapeHtml(theme.accent)};"><th>Meaning</th><th>Formal</th><th>Polite default</th><th>Casual</th></tr></thead>
        <tbody>
          ${pack.speechLevels.comparison.map((row) => `<tr><td class="bold">${escapeHtml(row[0])}</td><td lang="${escapeHtml(htmlLang)}">${escapeHtml(row[1])}</td><td lang="${escapeHtml(htmlLang)}">${escapeHtml(row[2])}</td><td lang="${escapeHtml(htmlLang)}">${escapeHtml(row[3])}</td></tr>`).join('')}
        </tbody>
      </table>

      <div class="callout-pink">
        <div class="callout-label">CULTURAL ETIQUETTE</div>
        <p>${escapeHtml(pack.speechLevels.cultureNote)}</p>
      </div>

      ${renderTutorChallenge(
        tutorName,
        'Chapter 6',
        'switch registers intentionally and stay polite by default.',
        [
            'Say the same greeting and request in polite vs casual register.',
            `Ask ${tutorName} to roleplay a shop staff member or older acquaintance.`,
            'Notice which phrases soften your tone immediately.',
        ],
        null,
        null,
        'Run a 4-line polite mini-chat, then replay it as if speaking to a close friend.',
        'When unsure, always default to the middle (polite) column.',
        htmlLang,
    )}
    </section>`;

    const ch7Html = `
    <section id="ch-7" class="content-page page-break">
      ${renderChapterBanner(7, 'Natural Conversations', `${g.dialogues.length} original dialogues`,
        'follow and role-play realistic conversations with natural pacing and tone.',
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[6], theme)}

      <p>All dialogues below are original and written for learning. Read each one <strong>three times</strong>: first for meaning, second for sounds and rhythm, and third out loud as one of the speakers.</p>

      ${g.dialogues.map((d, i) => renderDialogueBlock(d, i, htmlLang, theme)).join('')}

      ${renderTutorChallenge(
        tutorName,
        'Chapter 7',
        'role-play a full conversation with reactions and follow-ups.',
        [
            'Pick one dialogue above and act out both roles once.',
            'Change one detail (place, item, or opinion) and role-play it with ' + tutorName + '.',
            'Add one follow-up question of your own at the end.',
        ],
        null,
        null,
        `Hold a 6-turn role-play with ${tutorName} based on the topic scenario without reading the script.`,
        'Use a reaction line first before building your reply.',
        htmlLang,
    )}
    </section>`;

    const ch8Html = `
    <section id="ch-8" class="content-page page-break">
      ${renderChapterBanner(8, 'Common Mistakes', 'Spot & fix before they stick',
        `catch the ${pack.mistakes.length} traps English speakers hit most often in ${pack.language}.`,
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[7], theme)}

      <div class="mistakes-grid">
        ${pack.mistakes.map((m, i) => `
          <div class="mistake-card">
            <div class="mistake-num">MISTAKE ${i + 1}</div>
            <div><strong>Incorrect:</strong> <span class="bad-txt" lang="${escapeHtml(htmlLang)}">${escapeHtml(m.bad)}</span></div>
            <div><strong>More natural:</strong> <span class="good-txt" lang="${escapeHtml(htmlLang)}">${escapeHtml(m.good)}</span></div>
            <div><strong>Why?</strong> ${escapeHtml(m.why)}</div>
            <div><strong>How to remember:</strong> ${escapeHtml(m.tip)}</div>
          </div>`).join('')}
      </div>

      <div class="callout-gold" style="margin-top:12px;">
        <div class="callout-label">YOUR OWN MISTAKE LOG</div>
        <p>Write down one correction after every conversation with ${escapeHtml(tutorName)}. Tracking your own top 3 habits beats memorising any textbook list.</p>
        <div class="log-lines">
          <span>① ______________________</span>
          <span>② ______________________</span>
          <span>③ ______________________</span>
        </div>
      </div>

      ${renderTutorChallenge(
        tutorName,
        'Chapter 8',
        'catch and fix your own habits early.',
        [
            'Read each Incorrect → More natural pair aloud.',
            `Tell ${tutorName} a real sentence and ask for one gentle correction.`,
            'Write your personal correction into the Mistake Log above.',
        ],
        null,
        null,
        `Create 3 brand-new right-and-wrong pairs using vocabulary from Chapter 3.`,
        'Read the memory tip out loud right before you speak.',
        htmlLang,
    )}
    </section>`;

    const ch9Html = `
    <section id="ch-9" class="content-page page-break">
      ${renderChapterBanner(9, 'Practice Activities & Answer Key', 'Exercises & quick checks',
        'test recognition and build active sentences before checking the answer key.',
        ['FOUNDATION', 'DEVELOPING'], theme.heroGradients[8], theme)}

      <div class="exercise-card">
        <div class="ex-title">A · Topic Practice <span class="depth-pill depth-foundation">FOUNDATION</span></div>
        <ol class="tight-ol">
          ${(g.topicExercises.length > 0 ? g.topicExercises : [{ prompt: `Say 2 sentences introducing your favourite part of ${g.coverTitle}.`, answer: 'Model answer varies.' }]).map((ex) => `
            <li>
              <strong>${escapeHtml(ex.prompt)}</strong>
              <div class="blank-line"></div>
            </li>`).join('')}
        </ol>
      </div>

      <div class="exercise-card">
        <div class="ex-title">B · Match the Vocabulary <span class="depth-pill depth-foundation">FOUNDATION</span></div>
        <div class="match-grid">
          <ol>${g.matchPairs.map((p) => `<li lang="${escapeHtml(htmlLang)}">${escapeHtml(p.word)}</li>`).join('')}</ol>
          <ul class="match-meanings">${[...g.matchPairs].reverse().map((p) => `<li><strong>${escapeHtml(p.letter)}.</strong> ${escapeHtml(p.meaning)}</li>`).join('')}</ul>
        </div>
      </div>

      <div class="exercise-card">
        <div class="ex-title">C · Textbook vs Natural <span class="depth-pill depth-developing">DEVELOPING</span></div>
        <p class="small muted">Rewrite each sentence the way people actually say it aloud:</p>
        <ol class="tight-ol">
          ${pack.textbookVsNatural.map((t) => `<li lang="${escapeHtml(htmlLang)}">${escapeHtml(t.textbook)} <span class="muted">→ ____________________________________</span></li>`).join('')}
        </ol>
      </div>

      <div class="exercise-card">
        <div class="ex-title">D · Open Speaking Prompts <span class="depth-pill depth-developing">DEVELOPING</span></div>
        <ol class="tight-ol">
          <li>What interests you most about <strong>${escapeHtml(g.isMaster ? pack.language : g.coverTitle)}</strong>?</li>
          <li>Which 3 words from this guide will you actually use this week?</li>
          <li>Say one polite request and one enthusiastic reaction aloud.</li>
        </ol>
      </div>

      <h3 class="sec-h3">Answer Key</h3>
      <table class="clean-table compact-table">
        <thead><tr style="background:${escapeHtml(theme.accentDark)};"><th>Section</th><th>Answer / Model response</th></tr></thead>
        <tbody>
          ${g.topicExercises.length > 0 ? `<tr><td class="bold">A · Topic</td><td lang="${escapeHtml(htmlLang)}">${g.topicExercises.map((ex, i) => `${i + 1}. ${escapeHtml(ex.answer || 'Open-ended practice')}`).join(' · ')}</td></tr>` : ''}
          <tr><td class="bold">B · Match</td><td>${g.matchPairs.map((p) => `${p.num}–${p.letter}`).join(' · ')}</td></tr>
          <tr><td class="bold">C · Natural</td><td lang="${escapeHtml(htmlLang)}">${pack.textbookVsNatural.map((t, i) => `${i + 1}. ${escapeHtml(t.natural)}`).join(' · ')}</td></tr>
          <tr><td class="bold">Ch. 5 Checks</td><td lang="${escapeHtml(htmlLang)}">${pack.grammarPoints.map((gp) => `${escapeHtml(gp.code)}: ${escapeHtml(gp.quickAnswer)}`).join(' · ')}</td></tr>
        </tbody>
      </table>

      ${renderTutorChallenge(
        tutorName,
        'Chapter 9',
        'turn written practice into confident speaking.',
        [
            'Answer the prompts in section D aloud with ' + tutorName + '.',
            `Ask ${tutorName} to quiz you on 5 words from Chapter 3.`,
            'Explain one answer-key fix in your own words.',
        ],
        null,
        null,
        'Redo the exercises in one week without peeking at the Answer Key.',
        'Reuse lines directly from Chapter 7 whenever you feel stuck.',
        htmlLang,
    )}
    </section>`;

    const ch10Html = `
    <section id="ch-10" class="content-page page-break">
      ${renderChapterBanner(10, 'Revision Sheet', 'One-page glanceable summary',
        `review everything in ${g.isMaster ? pack.language : g.coverTitle} on one page and pick your next step.`,
        ['FOUNDATION'], theme.heroGradients[9], theme)}

      <div class="rev-grid">
        <div class="rev-col">
          <div class="rev-box b-blue">
            <div class="rev-head">CORE PATTERNS</div>
            <ul>${pack.revision.corePatterns.map((p) => `<li lang="${escapeHtml(htmlLang)}">${escapeHtml(p)}</li>`).join('')}</ul>
          </div>
          <div class="rev-box b-blue">
            <div class="rev-head">KEY MARKERS</div>
            <p>${escapeHtml(pack.revision.keyMarkers)}</p>
          </div>
          <div class="rev-box b-green">
            <div class="rev-head">TOP WORDS</div>
            <p lang="${escapeHtml(htmlLang)}">${escapeHtml(top12Words)}</p>
          </div>
          <div class="rev-box b-purple">
            <div class="rev-head">SOUND RULES</div>
            <ul>${pack.revision.soundRules.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
          </div>
        </div>
        <div class="rev-col">
          <div class="rev-box b-orange">
            <div class="rev-head">NATURAL REACTIONS</div>
            <p lang="${escapeHtml(htmlLang)}">${escapeHtml(pack.reactions.slice(0, 8).map((r) => r.target).join(' · '))}</p>
          </div>
          <div class="rev-box b-pink">
            <div class="rev-head">POLITENESS MAP</div>
            <ul>${pack.speechLevels.levels.map((lv) => `<li><strong>${escapeHtml(lv.name)}:</strong> <span lang="${escapeHtml(htmlLang)}">${escapeHtml(lv.sample)}</span></li>`).join('')}</ul>
          </div>
          <div class="rev-box b-red">
            <div class="rev-head">TOP MISTAKES</div>
            <ul>${pack.revision.topMistakes.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
          </div>
          <div class="rev-box b-gold">
            <div class="rev-head">NEXT STEPS</div>
            <ol>${pack.revision.nextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
          </div>
        </div>
      </div>

      ${renderTutorChallenge(
        tutorName,
        'Final challenge',
        'put everything together in one relaxed conversation.',
        [
            `Greet ${tutorName} politely in ${pack.language}.`,
            `Share one preference about ${g.isMaster ? pack.language : g.coverTitle} and give a reason.`,
            'Use 2 reactions and ask 2 follow-up questions.',
            'Close the conversation warmly.',
        ],
        'Everything from Chapters 1 to 7',
        pack.reactions.slice(0, 4).map((r) => r.target).join(' · '),
        `Keep a natural 8–10 turn conversation going with ${tutorName} in ${pack.language}.`,
        'Use the loop: react → share → ask → react again!',
        htmlLang,
    )}

      <div class="guide-footer">
        <span>MumbleBee Bonus Study Guide · ${escapeHtml(pack.language)}</span>
        <span>${escapeHtml(g.coverTitle)} · Practise with ${escapeHtml(tutorName)}</span>
      </div>
    </section>`;

    return `<!doctype html>
<html lang="${escapeHtml(htmlLang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(g.coverTitle)} — ${escapeHtml(pack.language)} Study Guide | MumbleBee</title>
<style>
  @page {
    size: A4;
    margin: 12mm 13mm 13mm 13mm;
  }
  @page cover {
    margin: 0;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #29251f;
    font-family: ${pack.fontStack}, "Malgun Gothic", "Yu Gothic UI", "Microsoft YaHei UI", "Leelawadee UI", "Segoe UI", system-ui, sans-serif;
    font-size: 9.2pt;
    line-height: 1.44;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .print-toolbar {
    position: sticky;
    top: 0;
    z-index: 20;
    padding: 10px 18px;
    background: #fff3c4;
    border-bottom: 1px solid #f5d07a;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 9.5pt;
  }
  .print-toolbar button {
    border: 0;
    border-radius: 999px;
    background: #f59e0b;
    color: #451a03;
    font-weight: 700;
    padding: 7px 16px;
    cursor: pointer;
  }
  .cover-page {
    page: cover;
    position: relative;
    width: 210mm;
    height: 297mm;
    overflow: hidden;
    color: #fff;
    display: flex;
    align-items: stretch;
    justify-content: center;
  }
  .cover-orb {
    position: absolute;
    border-radius: 999px;
    opacity: 0.42;
  }
  .orb-a { width: 118mm; height: 118mm; top: -22mm; right: -26mm; }
  .orb-b { width: 112mm; height: 112mm; bottom: -26mm; left: -26mm; opacity: 0.34; }
  .cover-spark { position: absolute; width: 4mm; height: 4mm; border-radius: 999px; opacity: 0.9; }
  .s1 { top: 36mm; left: 26mm; }
  .s2 { top: 108mm; right: 24mm; width: 3mm; height: 3mm; }
  .s3 { bottom: 92mm; left: 32mm; width: 2.5mm; height: 2.5mm; }
  .cover-inner {
    position: relative;
    z-index: 2;
    width: 100%;
    padding: 26mm 22mm 24mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: center;
  }
  .cover-kicker {
    font-size: 9.5pt;
    letter-spacing: 0.24em;
    font-weight: 700;
    opacity: 0.92;
  }
  .cover-main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .cover-title {
    margin: 0;
    font-size: ${g.coverTitle.length > 26 ? '30pt' : '42pt'};
    line-height: 1.08;
    font-weight: 900;
    letter-spacing: -0.02em;
    text-shadow: 0 4px 20px rgba(0,0,0,0.18);
  }
  .cover-sub {
    font-size: 18pt;
    font-weight: 600;
    opacity: 0.96;
  }
  .cover-emblem { margin-top: 14px; }
  .cover-guide-label { font-size: 18pt; font-weight: 800; margin-bottom: 6px; }
  .cover-tags { font-size: 10.5pt; font-weight: 600; opacity: 0.95; }
  .cover-aud { margin-top: 6px; font-size: 9.5pt; opacity: 0.85; }
  .cover-tagline { margin-top: 18px; font-size: 9pt; opacity: 0.8; }

  .page-break { break-before: page; }
  .content-page { max-width: ${showToolbar ? '780px' : '100%'}; margin: 0 auto; padding: ${showToolbar ? '18px 20px' : '0'}; }
  .page-h1 { margin: 0 0 4px; font-size: 20pt; font-weight: 900; color: #1c1917; }
  .sec-h3 { margin: 9px 0 4px; font-size: 10.2pt; font-weight: 800; color: ${escapeHtml(theme.accentDark)}; }
  .muted { color: #71695d; }
  .small { font-size: 8.2pt; }
  .bold { font-weight: 700; }
  p { margin: 0 0 6px; }

  .toc-list { list-style: none; margin: 16px 0 0; padding: 0; }
  .toc-list li { border-bottom: 1px solid #ede9fe; }
  .toc-link { display: flex; align-items: baseline; gap: 10px; padding: 9px 2px; text-decoration: none; color: #1c1917; }
  .toc-num { font-weight: 900; width: 20px; font-size: 10.5pt; }
  .toc-title { font-weight: 700; font-size: 10.2pt; }
  .toc-sub { font-size: 8.5pt; color: #78716c; }
  .toc-dots { flex: 1; border-bottom: 1px dotted #d6d3d1; margin: 0 4px; }
  .toc-badge { font-size: 8.2pt; font-weight: 700; color: #57534e; }

  .ch-banner {
    border-radius: 13px;
    padding: 11px 16px;
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
    break-inside: avoid;
  }
  .ch-kicker { font-size: 7.8pt; letter-spacing: 0.16em; font-weight: 700; opacity: 0.88; }
  .ch-banner h2 { margin: 2px 0 2px; font-size: 18pt; line-height: 1.15; font-weight: 900; }
  .ch-sub { font-size: 10pt; opacity: 0.92; margin-bottom: 4px; }
  .ch-cando { margin: 0 0 6px; font-size: 8.4pt; opacity: 0.94; }
  .depth-row { display: flex; gap: 5px; flex-wrap: wrap; }
  .depth-pill {
    display: inline-block;
    border-radius: 999px;
    padding: 1.5px 8px;
    font-size: 6.9pt;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .depth-foundation { background: #dcfce7; color: #166534; }
  .depth-developing { background: #dbeafe; color: #1e40af; }
  .depth-advanced-insight { background: #fce7f3; color: #9d174d; }
  .depth-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 8.5pt; }

  .color-pill { display: inline-block; border-radius: 999px; padding: 2px 10px; color: #fff; font-size: 7.8pt; font-weight: 800; }
  .c-blue { background: #2563eb; } .c-green { background: #16a34a; } .c-purple { background: #7c3aed; }
  .c-orange { background: #ea580c; } .c-pink { background: #db2777; } .c-red { background: #dc2626; }

  .example-layer-card {
    border: 1px solid #e7e5e4;
    border-radius: 12px;
    padding: 12px 15px;
    background: #fafaf9;
    margin-bottom: 10px;
  }
  .el-target { font-size: 14pt; font-weight: 900; color: #1c1917; }
  .el-rom { font-size: 9pt; color: #57534e; font-style: italic; }
  .el-guide { display: inline-block; margin: 3px 0; background: #f3e8ff; color: #6b21a8; border-radius: 6px; padding: 1px 8px; font-size: 8.4pt; font-weight: 700; }
  .el-en { font-size: 9pt; font-weight: 600; color: #29251f; }
  .study-steps { margin: 4px 0 0; padding-left: 18px; }
  .study-steps li { margin-bottom: 3px; }

  .clean-table { width: 100%; border-collapse: collapse; margin: 5px 0 6px; font-size: 8pt; }
  .clean-table thead th { color: #fff; text-align: left; padding: 4px 7px; font-weight: 800; }
  .clean-table tbody td { padding: 3.5px 7px; border-bottom: 1px solid #ece7f5; vertical-align: top; }
  .clean-table tbody tr:nth-child(even) { background: #faf9fd; }
  .compact-table { font-size: 8pt; margin: 4px 0 6px; }
  .compact-table tbody td { padding: 3.5px 6px; }
  .purple-text { color: #6b21a8; font-weight: 700; }
  .tone-pill { display: inline-block; background: #f3f4f6; border-radius: 999px; padding: 1px 7px; font-size: 7.4pt; font-weight: 700; color: #374151; }

  .callout-green, .callout-pink, .callout-blue, .callout-purple, .callout-gold, .callout-red, .callout-soft {
    border-radius: 10px;
    padding: 9px 13px;
    margin: 8px 0;
    break-inside: avoid;
    font-size: 8.5pt;
  }
  .callout-green { background: #f0fdf4; border-left: 4px solid #16a34a; }
  .callout-pink { background: #fdf2f8; border-left: 4px solid #ec4899; }
  .callout-blue { background: #eff6ff; border-left: 4px solid #3b82f6; }
  .callout-purple { background: #f5f3ff; border-left: 4px solid #8b5cf6; }
  .callout-gold { background: #fffbeb; border-left: 4px solid #f59e0b; }
  .callout-red { background: #fef2f2; border-left: 4px solid #ef4444; }
  .callout-soft { border-left: 4px solid #6d28d9; }
  .callout-label { font-size: 7.4pt; font-weight: 900; letter-spacing: 0.06em; margin-bottom: 3px; color: #374151; }
  .compact { padding: 6px 10px; margin: 5px 0; font-size: 8pt; }
  .tight-ol { margin: 2px 0 0; padding-left: 18px; }
  .tight-ol li { margin-bottom: 2px; }
  .callout-green ul { margin: 2px 0 0; padding-left: 16px; }

  .sentence-tokens { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 3px; }
  .s-tok { border-radius: 8px; padding: 4px 10px; font-weight: 800; color: #fff; font-size: 11pt; }
  .role-topic { background: #2563eb; } .role-object { background: #16a34a; } .role-particle { background: #db2777; } .role-verb { background: #dc2626; }

  .audio-row { display: flex; align-items: center; gap: 8px; margin: 4px 0 8px; }
  .audio-chip { display: inline-block; background: #ede9fe; color: #5b21b6; border-radius: 999px; padding: 1.5px 8px; font-size: 7.2pt; font-weight: 800; }

  .vocab-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 8px 0; }
  .vocab-card {
    border: 1px solid #d1fae5;
    border-top: 3px solid #16a34a;
    border-radius: 10px;
    padding: 8px 10px;
    background: #fff;
    break-inside: avoid;
  }
  .vocab-word { font-size: 12pt; font-weight: 900; color: #1c1917; }
  .vocab-reading { font-size: 8.5pt; font-weight: 600; color: #78716c; }
  .vocab-rom { font-size: 7.8pt; font-style: italic; color: #57534e; }
  .vocab-guide { display: inline-block; margin: 2px 0 3px; background: #f3e8ff; color: #6b21a8; border-radius: 5px; padding: 0.5px 6px; font-size: 7.4pt; font-weight: 700; }
  .vocab-meaning { font-size: 8.4pt; font-weight: 800; color: #1c1917; }
  .pos-pill { background: #dcfce7; color: #166534; font-size: 6.7pt; border-radius: 999px; padding: 0.5px 5px; font-weight: 800; margin-left: 3px; text-transform: lowercase; }
  .vocab-ex { margin-top: 4px; font-size: 8pt; font-weight: 600; color: #29251f; }
  .vocab-ex-en { font-size: 7.6pt; color: #78716c; }
  .vocab-note { margin-top: 4px; background: #fff7ed; color: #9a3412; border-radius: 5px; padding: 2px 6px; font-size: 7pt; }

  .mindmap-wrap { border: 1px solid #d1fae5; border-radius: 12px; padding: 8px 10px; background: #f0fdf4; margin: 10px 0; break-inside: avoid; }
  .mindmap-title { font-size: 8.2pt; font-weight: 800; color: #166534; margin-bottom: 4px; }
  .mindmap-svg { width: 100%; height: auto; display: block; }

  .inner-table { width: 100%; border-collapse: collapse; font-size: 8pt; margin-top: 4px; }
  .inner-table th { text-align: left; border-bottom: 1px solid #fcd34d; padding: 3px 5px; color: #92400e; }
  .inner-table td { padding: 4px 5px; border-bottom: 1px solid #fef3c7; }

  .flow-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 0 10px; break-inside: avoid; }
  .flow-step { border-radius: 10px; padding: 8px 6px; color: #fff; text-align: center; }
  .flow-0 { background: #db2777; } .flow-1 { background: #2563eb; } .flow-2 { background: #ea580c; } .flow-3 { background: #16a34a; }
  .flow-label { font-size: 7.8pt; font-weight: 900; }
  .flow-sample { font-size: 7.6pt; opacity: 0.96; margin-top: 2px; }

  .grammar-block { border: 1px solid #e0e7ff; border-radius: 11px; padding: 9px 11px; margin-bottom: 10px; background: #fff; break-inside: avoid; }
  .gp-head { display: flex; align-items: center; gap: 7px; margin-bottom: 5px; font-size: 9.8pt; }
  .gp-code { color: #fff; border-radius: 6px; padding: 1px 6px; font-size: 7.8pt; font-weight: 900; }
  .gp-meta { background: #f8fafc; border-left: 3px solid #3b82f6; border-radius: 6px; padding: 5px 8px; font-size: 8pt; margin-bottom: 5px; }
  .gp-meta code { background: #eff6ff; color: #1e40af; padding: 0 4px; border-radius: 4px; font-size: 7.8pt; }
  .gp-example { font-size: 9.4pt; font-weight: 800; color: #1e3a8a; margin-bottom: 4px; }
  .mini-ab { display: grid; gap: 3px; background: #f5f3ff; border-radius: 7px; padding: 5px 8px; font-size: 7.9pt; margin: 4px 0; }
  .ab-badge { display: inline-block; width: 15px; height: 15px; line-height: 15px; text-align: center; border-radius: 999px; color: #fff; font-size: 7pt; font-weight: 900; margin-right: 4px; }
  .ab-a { background: #6366f1; } .ab-b { background: #ec4899; }
  .quick-check { background: #f0f9ff; border-radius: 6px; padding: 4px 8px; font-size: 7.9pt; color: #0c4a6e; margin-top: 4px; }

  .level-tree { margin: 10px 0 12px; break-inside: avoid; }
  .tree-root { max-width: 240px; margin: 0 auto 10px; color: #fff; text-align: center; border-radius: 999px; padding: 7px 14px; font-weight: 800; font-size: 9pt; }
  .tree-branches { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .tree-card { border-radius: 10px; padding: 9px 10px; border: 1.5px solid #cbd5e1; text-align: center; background: #fff; }
  .tree-0 { border-color: #3b82f6; background: #eff6ff; }
  .tree-1 { border-color: #f59e0b; background: #fffbeb; }
  .tree-2 { border-color: #16a34a; background: #f0fdf4; }
  .tree-cue { font-size: 7pt; font-weight: 900; text-transform: uppercase; letter-spacing: 0.05em; color: #57534e; }
  .tree-name { font-size: 9.2pt; font-weight: 900; margin: 2px 0; }
  .tree-when { font-size: 7.6pt; color: #57534e; }
  .tree-sample { font-size: 8.2pt; font-weight: 800; margin-top: 4px; color: #1c1917; }

  .dialogue-card { border: 1px solid #ede9fe; border-radius: 11px; padding: 9px 11px; margin-bottom: 9px; background: #fff; break-inside: avoid; }
  .dialogue-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-bottom: 6px; font-size: 8.8pt; }
  .dialogue-lines { display: grid; gap: 4px; margin-bottom: 5px; }
  .d-line { display: flex; align-items: flex-start; gap: 7px; background: #fafaf9; border: 1px solid #f0ece5; border-radius: 7px; padding: 5px 8px; }
  .speaker-pill { color: #fff; border-radius: 999px; padding: 1.5px 8px; font-size: 7pt; font-weight: 800; white-space: nowrap; margin-top: 2px; }
  .d-target { font-size: 8.9pt; font-weight: 800; color: #1c1917; }
  .d-rom { font-size: 7.4pt; color: #6b7280; font-style: italic; }
  .d-en { font-size: 7.8pt; color: #57534e; }

  .mistakes-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .mistake-card { border: 1px solid #fecaca; border-left: 4px solid #ef4444; background: #fff5f5; border-radius: 10px; padding: 8px 10px; font-size: 8pt; break-inside: avoid; }
  .mistake-num { font-size: 7pt; font-weight: 900; color: #b91c1c; letter-spacing: 0.06em; margin-bottom: 3px; }
  .bad-txt { color: #b91c1c; font-weight: 700; }
  .good-txt { color: #15803d; font-weight: 700; }
  .log-lines { display: flex; justify-content: space-between; margin-top: 8px; font-size: 8.2pt; color: #78350f; }

  .exercise-card { border: 1px solid #e7e5e4; border-radius: 10px; padding: 8px 11px; margin-bottom: 8px; break-inside: avoid; font-size: 8.3pt; }
  .ex-title { font-weight: 800; color: ${escapeHtml(theme.accentDark)}; margin-bottom: 4px; display: flex; align-items: center; gap: 6px; }
  .blank-line { height: 15px; border-bottom: 1px dashed #d6d3d1; margin-bottom: 3px; }
  .match-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .match-grid ol { margin: 0; padding-left: 18px; }
  .match-meanings { list-style: none; margin: 0; padding: 0; }

  .rev-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
  .rev-col { display: grid; gap: 7px; align-content: start; }
  .rev-box { border-radius: 10px; padding: 7px 10px; font-size: 8pt; break-inside: avoid; }
  .rev-box ul, .rev-box ol { margin: 2px 0 0; padding-left: 15px; }
  .rev-box p { margin: 0; }
  .rev-head { font-size: 7.2pt; font-weight: 900; letter-spacing: 0.06em; margin-bottom: 3px; }
  .b-blue { background: #eff6ff; border-left: 3.5px solid #2563eb; } .b-blue .rev-head { color: #1e40af; }
  .b-green { background: #f0fdf4; border-left: 3.5px solid #16a34a; } .b-green .rev-head { color: #166534; }
  .b-purple { background: #f5f3ff; border-left: 3.5px solid #7c3aed; } .b-purple .rev-head { color: #5b21b6; }
  .b-orange { background: #fff7ed; border-left: 3.5px solid #ea580c; } .b-orange .rev-head { color: #9a3412; }
  .b-pink { background: #fdf2f8; border-left: 3.5px solid #db2777; } .b-pink .rev-head { color: #9d174d; }
  .b-red { background: #fef2f2; border-left: 3.5px solid #dc2626; } .b-red .rev-head { color: #991b1b; }
  .b-gold { background: #fffbeb; border-left: 3.5px solid #f59e0b; } .b-gold .rev-head { color: #92400e; }

  .tutor-box {
    margin-top: 8px;
    border: 1.5px solid #f59e0b;
    border-radius: 10px;
    padding: 7px 11px;
    background: linear-gradient(120deg, #fffbeb 0%, #fef3c7 100%);
    font-size: 7.9pt;
    break-inside: avoid;
  }
  .tutor-title { font-weight: 900; color: #78350f; margin-bottom: 4px; font-size: 8.6pt; }
  .tutor-box ul { margin: 3px 0; padding-left: 16px; }
  .tutor-meta { margin: 2px 0; }

  .guide-footer {
    margin-top: 12px;
    padding-top: 6px;
    border-top: 1px solid #e7e5e4;
    display: flex;
    justify-content: space-between;
    font-size: 7.6pt;
    color: #78716c;
  }

  @media print {
    .no-print { display: none !important; }
    .content-page { max-width: none; padding: 0; }
  }
</style>
</head>
<body>
  ${toolbarHtml}
  ${coverHtml}
  ${tocHtml}
  ${howToUseHtml}
  ${ch1Html}
  ${ch2Html}
  ${ch3Html}
  ${ch4Html}
  ${ch5Html}
  ${ch6Html}
  ${ch7Html}
  ${ch8Html}
  ${ch9Html}
  ${ch10Html}
</body>
</html>`;
}

export function getAllStarterGuideDefinitions() {
    const defs = [];
    for (const language of Object.keys(STARTER_CURRICULUMS)) {
        const pack = getLanguageGuidePack(language);
        const curriculum = STARTER_CURRICULUMS[language];
        if (!pack || !curriculum)
            continue;

        defs.push({
            id: getMasterGuideId(language),
            kind: 'master',
            targetLanguage: language,
            cefrLevel: 'A1–B2',
            unitNumber: 0,
            title: `${language} Complete Study Guide`,
            subtitle: `${pack.nativeName} · All ${curriculum.lessons.length} topics in one bonus book`,
            accent: pack.theme.accent,
            chapterCount: 10,
            downloadFilename: buildStudyGuideFilename(language, 'complete', 'master'),
            lessons: curriculum.lessons,
        });

        const langStarterLessons = STARTER_LESSONS.filter((l) => l.targetLanguage === language);
        for (const starterLesson of langStarterLessons) {
            const rawLesson = curriculum.lessons[starterLesson.unitNumber - 1] || {};
            defs.push({
                id: getTopicGuideId(starterLesson.id),
                kind: 'topic',
                lessonId: starterLesson.id,
                targetLanguage: language,
                cefrLevel: starterLesson.cefrLevel,
                unitNumber: starterLesson.unitNumber,
                title: starterLesson.title,
                subtitle: `${pack.nativeName} · ${rawLesson.theme || starterLesson.theme || 'Bonus topic guide'}`,
                accent: pack.theme.accent,
                chapterCount: 10,
                downloadFilename: buildStudyGuideFilename(language, starterLesson.title, 'topic'),
                topicLesson: { ...rawLesson, ...starterLesson, vocabulary: rawLesson.vocabulary || starterLesson.vocabItems || [] },
            });
        }
    }
    return defs;
}
