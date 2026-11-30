import Dexie from 'dexie';

const db = new Dexie('parlo-offline-db');
db.version(1).stores({
  lessons: 'id',
  vocabulary: 'id',
  pendingReviews: 'id',
});

export async function cacheLessonOffline(lesson) {
  await db.lessons.put(lesson);
}

export async function getOfflineLessons() {
  try {
    return await db.lessons.toArray();
  } catch {
    return [];
  }
}

export async function removeOfflineLesson(lessonId) {
  await db.lessons.delete(lessonId);
}

export async function cacheVocabularyOffline(items) {
  try {
    await db.vocabulary.bulkPut(items);
  } catch {
    // Keep online SRS usable when browser storage is unavailable.
  }
}

export async function getOfflineVocabulary() {
  try {
    return await db.vocabulary.toArray();
  } catch {
    return [];
  }
}

export async function queueOfflineReview(vocabId, rating) {
  await db.pendingReviews.put({
    id: `${vocabId}-${Date.now()}`,
    vocabId,
    rating,
    reviewedAt: new Date().toISOString(),
  });
}

export async function getPendingOfflineReviews() {
  try {
    return await db.pendingReviews.toArray();
  } catch {
    return [];
  }
}

export async function clearPendingOfflineReviews() {
  await db.pendingReviews.clear();
}
