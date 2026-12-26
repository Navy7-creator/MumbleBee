import fs from 'node:fs';
import path from 'node:path';
import { STARTER_CURRICULUMS, STARTER_LESSONS } from '../src/db/multiLangSeeds.js';
import {
    LESSON_PDF_DIR,
    buildLessonPdfFilename,
    findHeadlessBrowser,
    renderHtmlToPdfBuffer,
    renderLessonHtml,
} from '../src/services/lessonPdf.js';

function main() {
    const browserPath = findHeadlessBrowser();
    if (!browserPath) {
        console.error('No headless Chrome or Edge browser found. Set CHROME_PATH or EDGE_PATH and try again.');
        process.exit(1);
    }

    fs.mkdirSync(LESSON_PDF_DIR, { recursive: true });
    console.log(`Generating ${STARTER_LESSONS.length} curriculum lesson PDFs using: ${browserPath}`);

    const manifest = [];
    for (const starterLesson of STARTER_LESSONS) {
        const curriculum = STARTER_CURRICULUMS[starterLesson.targetLanguage];
        const rawLesson = curriculum?.lessons?.[starterLesson.unitNumber - 1] || {};
        const enriched = {
            ...rawLesson,
            ...starterLesson,
            learningObjectives: rawLesson.learningObjectives || [],
            grammarTargets: rawLesson.grammarTargets || [],
            conversationMilestones: rawLesson.conversationMilestones || [],
            grammarExplanation: rawLesson.grammarExplanation || '',
            culturalNote: rawLesson.culturalNote || '',
            vocabulary: rawLesson.vocabulary || starterLesson.vocabItems || [],
        };

        const html = renderLessonHtml(enriched, {
            targetLanguage: starterLesson.targetLanguage,
            curriculumTitle: curriculum?.title || `${starterLesson.targetLanguage} Starter Path`,
            interest: curriculum?.interest || '',
        });

        const buffer = renderHtmlToPdfBuffer(html);
        if (!buffer || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
            console.error(`Failed to generate valid PDF for ${starterLesson.id}`);
            process.exit(1);
        }

        const outPath = path.join(LESSON_PDF_DIR, `${starterLesson.id}.pdf`);
        fs.writeFileSync(outPath, buffer);
        const filename = buildLessonPdfFilename(starterLesson.targetLanguage, starterLesson);
        manifest.push({
            id: starterLesson.id,
            targetLanguage: starterLesson.targetLanguage,
            cefrLevel: starterLesson.cefrLevel,
            unitNumber: starterLesson.unitNumber,
            title: starterLesson.title,
            url: `/lesson-pdfs/${starterLesson.id}.pdf`,
            downloadFilename: filename,
            sizeBytes: buffer.length,
        });
        console.log(`  ✓ ${starterLesson.id}.pdf (${Math.round(buffer.length / 1024)} KB)`);
    }

    const manifestPath = path.join(LESSON_PDF_DIR, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
        generatedAt: new Date().toISOString(),
        totalLessons: manifest.length,
        lessons: manifest,
    }, null, 2), 'utf-8');

    console.log(`Done. Wrote ${manifest.length} PDFs and manifest.json to ${LESSON_PDF_DIR}`);
}

main();
