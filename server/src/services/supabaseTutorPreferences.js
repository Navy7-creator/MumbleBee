import { config } from '../config.js';
const PERSONALITIES = [
    'warm_encouraging',
    'witty_playful',
    'chill_local',
    'structured_coach',
];
const PACES = [0.75, 1, 1.15];
const CORRECTION_PREFERENCES = ['gentle', 'balanced', 'detailed'];
function isConfigured() {
    return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}
function assertConfiguration() {
    if (!config.supabaseUrl && !config.supabaseServiceRoleKey) {
        throw new Error('Supabase tutor preferences are not configured.');
    }
    if (!isConfigured()) {
        throw new Error('Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.');
    }
}
function assertConfiguredOrAbsent() {
    if (Boolean(config.supabaseUrl) !== Boolean(config.supabaseServiceRoleKey)) {
        assertConfiguration();
    }
}
function asPreferences(row) {
    const preferences = {};
    if (typeof row.target_language === 'string')
        preferences.targetLanguage = row.target_language;
    if (typeof row.focus_track === 'string')
        preferences.focusTrack = row.focus_track;
    if (typeof row.tutor_name === 'string')
        preferences.tutorName = row.tutor_name;
    if (typeof row.tutor_personality === 'string' &&
        PERSONALITIES.includes(row.tutor_personality)) {
        preferences.tutorPersonality = row.tutor_personality;
    }
    if (typeof row.speaking_pace === 'number' && PACES.includes(row.speaking_pace)) {
        preferences.speakingPace = row.speaking_pace;
    }
    if (typeof row.onboarding_complete === 'boolean') {
        preferences.onboardingComplete = row.onboarding_complete;
    }
    if (typeof row.correction_preference === 'string' && CORRECTION_PREFERENCES.includes(row.correction_preference)) {
        preferences.correctionPreference = row.correction_preference;
    }
    return preferences;
}
async function requestSupabase(path, init) {
    assertConfiguration();
    return fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
        ...init,
        headers: {
            apikey: config.supabaseServiceRoleKey,
            Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
            'Content-Type': 'application/json',
            ...(init?.headers || {}),
        },
    });
}
export const supabaseTutorPreferences = {
    isConfigured,
    assertConfiguredOrAbsent,
    async get(userId) {
        assertConfiguredOrAbsent();
        if (!config.supabaseUrl && !config.supabaseServiceRoleKey)
            return null;
        try {
            const query = new URLSearchParams({
                user_id: `eq.${userId}`,
                select: 'target_language,focus_track,tutor_name,tutor_personality,speaking_pace,correction_preference,onboarding_complete',
                limit: '1',
            });
            const response = await requestSupabase(`learner_tutor_preferences?${query}`);
            if (response.status === 404)
                return null;
            if (!response.ok) {
                console.warn(`[server] Supabase preference read failed (HTTP ${response.status}); using local profile.`);
                return null;
            }
            const rows = (await response.json());
            return rows.length > 0 ? asPreferences(rows[0]) : null;
        }
        catch (error) {
            console.warn('[server] Supabase preference read unavailable; using local profile.', error?.message || error);
            return null;
        }
    },
    async upsert(userId, preferences) {
        try {
            const response = await requestSupabase('learner_tutor_preferences?on_conflict=user_id', {
                method: 'POST',
                headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
                body: JSON.stringify({
                    user_id: userId,
                    ...toDatabaseRow(preferences),
                    updated_at: new Date().toISOString(),
                }),
            });
            if (response.status === 404)
                return false;
            if (!response.ok) {
                console.warn(`[server] Supabase preference write failed (HTTP ${response.status}); using local profile.`);
                return false;
            }
            return true;
        }
        catch (error) {
            console.warn('[server] Supabase preference write unavailable; using local profile.', error?.message || error);
            return false;
        }
    },
};
export async function getProfileWithTutorPreferences(store, userId) {
    const [profile, preferences] = await Promise.all([
        store.getProfile(userId),
        supabaseTutorPreferences.get(userId),
    ]);
    return preferences ? { ...profile, ...preferences } : profile;
}
function toDatabaseRow(preferences) {
    const row = {};
    if (preferences.targetLanguage !== undefined)
        row.target_language = preferences.targetLanguage;
    if (preferences.focusTrack !== undefined)
        row.focus_track = preferences.focusTrack;
    if (preferences.tutorName !== undefined)
        row.tutor_name = preferences.tutorName;
    if (preferences.tutorPersonality !== undefined)
        row.tutor_personality = preferences.tutorPersonality;
    if (preferences.speakingPace !== undefined)
        row.speaking_pace = preferences.speakingPace;
    if (preferences.correctionPreference !== undefined)
        row.correction_preference = preferences.correctionPreference;
    if (preferences.onboardingComplete !== undefined) {
        row.onboarding_complete = preferences.onboardingComplete;
    }
    return row;
}
