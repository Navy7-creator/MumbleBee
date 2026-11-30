import cors from 'cors';
import express from 'express';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { createDataStore } from './db/store.js';
import { createApiRouter } from './routes/api.js';
import { SessionMemoryService } from './services/sessionMemory.js';
import { attachTutorWebSocket } from './ws/tutorRelay.js';
export async function createApp() {
    const store = createDataStore();
    await store.init();
    await store.seedIfEmpty();
    const sessionMemory = new SessionMemoryService(20, config.sessionTtlMinutes);
    const app = express();
    app.use(cors({ origin: config.corsOrigin, credentials: true }));
    app.use(express.json({ limit: '10mb' }));
    app.use('/api', createApiRouter(store, sessionMemory));
    app.use((err, _req, res, _next) => {
        console.error('[server] Request error:', err);
        res.status(400).json({ error: err.name, message: err.message });
    });
    const server = http.createServer(app);
    const wss = new WebSocketServer({ server, path: '/ws/tutor' });
    attachTutorWebSocket(wss, store, sessionMemory);
    return { app, server, store, sessionMemory };
}
if (process.env.NODE_ENV !== 'test') {
    createApp()
        .then(({ server }) => {
        server.listen(config.port, () => {
            console.log(`[mumblebee-server] Listening on http://localhost:${config.port}`);
            console.log(`[mumblebee-server] WebSocket relay at ws://localhost:${config.port}/ws/tutor`);
        });
    })
        .catch((err) => {
        console.error('[mumblebee-server] Fatal startup error:', err);
        process.exit(1);
    });
}
