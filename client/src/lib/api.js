import { cacheVocabularyOffline, clearPendingOfflineReviews, getOfflineLessons, getOfflineVocabulary, getPendingOfflineReviews, queueOfflineReview, } from './offlineDb';
export const API_BASE = import.meta.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export const WS_BASE = import.meta.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:4000';
async function request(path, init) {
    const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: {
            'Content-Type': 'application/json',
            ...(init?.headers || {}),
        },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.message || data.error || `HTTP ${res.status}`);
    }
    return data;
}
export const api = {
    health: () => request('/api/health'),
    getProfile: () => request('/api/profile'),
    updateProfile: (patch) => request('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
    }),
    getAnalytics: () => request('/api/analytics'),
    getLessons: async () => {
        try {
            return await request('/api/lessons');
        }
        catch {
            const cached = await getOfflineLessons();
            if (cached.length > 0)
                return cached;
            throw new Error('Offline and no cached lessons found.');
        }
    },
    completeLesson: (lessonId, score) => request('/api/lessons/' + encodeURIComponent(lessonId) + '/complete', {
        method: 'POST',
        body: JSON.stringify({ score }),
    }),
    getVocabulary: async (opts) => {
        const params = new URLSearchParams();
        if (opts?.dueOnly)
            params.set('dueOnly', 'true');
        if (opts?.sourceType)
            params.set('sourceType', opts.sourceType);
        if (opts?.status)
            params.set('status', opts.status);
        const qs = params.toString() ? `?${params.toString()}` : '';
        try {
            const items = await request(`/api/vocabulary${qs}`);
            if (!opts?.dueOnly && !opts?.sourceType && !opts?.status) {
                void cacheVocabularyOffline(items);
            }
            return items;
        }
        catch {
            const offline = await getOfflineVocabulary();
            const now = Date.now();
            return offline.filter((v) => {
                if (opts?.dueOnly && new Date(v.nextReviewAt).getTime() > now)
                    return false;
                if (opts?.sourceType && v.sourceType !== opts.sourceType)
                    return false;
                if (opts?.status && (v.status || 'learning') !== opts.status)
                    return false;
                return true;
            });
        }
    },
    saveVocabulary: (payload) => request('/api/vocabulary', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    saveVocabularyBatch: (payload) => request('/api/vocabulary/batch', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateVocabularyStatus: (vocabId, status) => request(`/api/vocabulary/${encodeURIComponent(vocabId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    }),
    lookupVocab: (payload) => request('/api/vocab/lookup', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    tutorLookup: (payload) => request('/api/tutor/lookup', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    tutorTextChat: (payload) => request('/api/tutor/chat', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    reviewVocabulary: async (vocabId, rating) => {
        try {
            return await request(`/api/vocabulary/${encodeURIComponent(vocabId)}/review`, {
                method: 'POST',
                body: JSON.stringify({ rating }),
            });
        }
        catch {
            await queueOfflineReview(vocabId, rating);
            return null;
        }
    },
    syncPendingOfflineReviews: async () => {
        const pending = await getPendingOfflineReviews();
        if (pending.length === 0)
            return 0;
        const res = await request('/api/vocabulary/sync-offline', {
            method: 'POST',
            body: JSON.stringify({
                reviews: pending.map((p) => ({ vocabId: p.vocabId, rating: p.rating })),
            }),
        });
        await clearPendingOfflineReviews();
        return res.synced;
    },
    tutorWordGloss: (word, sentence, targetLanguage = 'Spanish') => request('/api/tutor/word-gloss', {
        method: 'POST',
        body: JSON.stringify({ word, sentence, targetLanguage }),
    }),
    evaluatePronunciation: (payload) => request('/api/tutor/pronunciation', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    tts: (text, style, targetLanguage) => request('/api/tts', {
        method: 'POST',
        body: JSON.stringify({ text, style, targetLanguage }),
    }),
    getPlacement: () => request('/api/placement'),
    submitPlacement: (answers) => request('/api/placement/submit', {
        method: 'POST',
        body: JSON.stringify({ answers }),
    }),
};
