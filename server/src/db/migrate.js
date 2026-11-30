import { createDataStore } from './store.js';
async function main() {
    const store = createDataStore();
    await store.init();
    console.log('[db:migrate] Database schema initialized.');
    process.exit(0);
}
main().catch((err) => {
    console.error('[db:migrate] Failed:', err);
    process.exit(1);
});
