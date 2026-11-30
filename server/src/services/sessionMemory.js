import { config } from '../config.js';
/**
 * Tier 1 Memory — Short-Term Session Buffer
 * Retains a rolling window of the latest 20 conversational turns per session
 * with configurable TTL expiration so multi-turn voice roleplay stays coherent.
 */
export class SessionMemoryService {
    sessions = new Map();
    remoteWriteQueue = Promise.resolve();
    maxTurns;
    ttlMs;
    get remoteEnabled() {
        return Boolean(config.upstashRedisRestUrl && config.upstashRedisRestToken);
    }
    sessionKey(userId, sessionId) {
        return `${userId}:${sessionId}`;
    }
    remoteKey(userId, sessionId) {
        return `session:${userId}:${sessionId}`;
    }
    queueRemoteSave(window) {
        if (!this.remoteEnabled)
            return;
        const value = JSON.stringify(window);
        this.remoteWriteQueue = this.remoteWriteQueue
            .then(async () => {
            await fetch(config.upstashRedisRestUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${config.upstashRedisRestToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(['SET', this.remoteKey(window.userId, window.sessionId), value, 'EX', String(Math.ceil(this.ttlMs / 1000))]),
            });
        })
            .catch(() => {
            // Continue with the in-memory session buffer if Redis is unavailable.
        });
    }
    async readRemote(sessionId, userId) {
        if (!this.remoteEnabled)
            return null;
        try {
            const response = await fetch(config.upstashRedisRestUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${config.upstashRedisRestToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(['GET', this.remoteKey(userId, sessionId)]),
            });
            if (!response.ok)
                return null;
            const payload = (await response.json());
            if (!payload.result)
                return null;
            const restored = JSON.parse(payload.result);
            restored.lastActiveAt = Date.now();
            this.sessions.set(this.sessionKey(userId, sessionId), restored);
            return restored;
        }
        catch {
            return null;
        }
    }
    constructor(maxTurns = 20, ttlMinutes = config.sessionTtlMinutes) {
        this.maxTurns = maxTurns;
        this.ttlMs = ttlMinutes * 60_000;
    }
    pruneExpired() {
        const now = Date.now();
        for (const [id, win] of this.sessions.entries()) {
            if (now - win.lastActiveAt > this.ttlMs) {
                this.sessions.delete(id);
            }
        }
    }
    getOrCreate(sessionId, userId) {
        this.pruneExpired();
        const key = this.sessionKey(userId, sessionId);
        const existing = this.sessions.get(key);
        if (existing) {
            existing.lastActiveAt = Date.now();
            return existing;
        }
        const created = {
            sessionId,
            userId,
            turns: [],
            lastActiveAt: Date.now(),
        };
        this.sessions.set(key, created);
        return created;
    }
    appendTurn(sessionId, userId, turn) {
        const win = this.getOrCreate(sessionId, userId);
        win.turns.push(turn);
        if (win.turns.length > this.maxTurns) {
            win.turns = win.turns.slice(-this.maxTurns);
        }
        win.lastActiveAt = Date.now();
        this.queueRemoteSave(win);
        return win.turns;
    }
    getTurns(sessionId, userId) {
        this.pruneExpired();
        return this.sessions.get(this.sessionKey(userId, sessionId))?.turns || [];
    }
    async getTurnsAsync(sessionId, userId) {
        this.pruneExpired();
        const key = this.sessionKey(userId, sessionId);
        const existing = this.sessions.get(key);
        if (existing)
            return existing.turns;
        const restored = await this.readRemote(sessionId, userId);
        return restored?.turns || [];
    }
    setResumptionHandle(sessionId, userId, handle) {
        const win = this.sessions.get(this.sessionKey(userId, sessionId));
        if (win) {
            win.resumptionHandle = handle;
            win.lastActiveAt = Date.now();
            this.queueRemoteSave(win);
        }
    }
    getResumptionHandle(sessionId, userId) {
        this.pruneExpired();
        return this.sessions.get(this.sessionKey(userId, sessionId))?.resumptionHandle;
    }
    async getResumptionHandleAsync(sessionId, userId) {
        this.pruneExpired();
        const existing = this.sessions.get(this.sessionKey(userId, sessionId));
        if (existing)
            return existing.resumptionHandle;
        return (await this.readRemote(sessionId, userId))?.resumptionHandle;
    }
    clearSession(sessionId, userId) {
        this.sessions.delete(this.sessionKey(userId, sessionId));
        if (this.remoteEnabled) {
            this.remoteWriteQueue = this.remoteWriteQueue.then(async () => {
                await fetch(config.upstashRedisRestUrl, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${config.upstashRedisRestToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(['DEL', this.remoteKey(userId, sessionId)]),
                });
            }).catch(() => { });
        }
    }
}
