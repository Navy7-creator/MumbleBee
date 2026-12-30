import fs from 'node:fs';
import path from 'node:path';
import { findHeadlessBrowser, renderHtmlToPdfBuffer } from '../src/services/lessonPdf.js';
import {
    STUDY_GUIDE_DIR,
    getAllStarterGuideDefinitions,
    renderStudyGuideHtml,
} from '../src/services/studyGuidePdf.js';

function main() {
    const browserPath = findHeadlessBrowser();
    if (!browserPath) {
        console.error('No headless Chrome or Edge browser found. Set CHROME_PATH or EDGE_PATH and try again.');
        process.exit(1);
    }

    fs.mkdirSync(STUDY_GUIDE_DIR, { recursive: true });
    const defs = getAllStarterGuideDefinitions();
    console.log(`Generating ${defs.length} bonus study guide PDFs using: ${browserPath}`);

    const manifest = [];
    for (const def of defs) {
        const html = renderStudyGuideHtml({
            language: def.targetLanguage,
            kind: def.kind,
            topicLesson: def.topicLesson || null,
            allLessons: def.lessons || null,
        });
        const buffer = renderHtmlToPdfBuffer(html);
        if (!buffer || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
            console.error(`Failed to generate valid PDF for ${def.id}`);
            process.exit(1);
        }

        const outPath = path.join(STUDY_GUIDE_DIR, `${def.id}.pdf`);
        fs.writeFileSync(outPath, buffer);
        manifest.push({
            id: def.id,
            kind: def.kind,
            lessonId: def.lessonId || null,
            targetLanguage: def.targetLanguage,
            cefrLevel: def.cefrLevel,
            unitNumber: def.unitNumber,
            title: def.title,
            subtitle: def.subtitle,
            accent: def.accent,
            chapterCount: def.chapterCount,
            url: `/study-guides/${def.id}.pdf`,
            downloadFilename: def.downloadFilename,
            sizeBytes: buffer.length,
        });
        console.log(`  ✓ ${def.id}.pdf (${Math.round(buffer.length / 1024)} KB)`);
    }

    const manifestPath = path.join(STUDY_GUIDE_DIR, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
        generatedAt: new Date().toISOString(),
        totalGuides: manifest.length,
        guides: manifest,
    }, null, 2), 'utf-8');

    console.log(`Done. Wrote ${manifest.length} bonus study guides and manifest.json to ${STUDY_GUIDE_DIR}`);
}

main();
