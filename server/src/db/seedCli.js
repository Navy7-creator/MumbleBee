import { createDataStore } from './store.js';
async function main() {
    const store = createDataStore();
    await store.init();
    await store.seedIfEmpty();
    console.log('[db:seed] Seed data populated.');
    process.exit(0);
}
main().catch((err) => {
    console.error('[db:seed] Failed:', err);
    process.exit(1);
});
