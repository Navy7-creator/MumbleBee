# MumbleBee 🐝 — Real-Time Voice & Vision Language Learning App

MumbleBee combines CEFR-aligned learning, spaced repetition, and a customizable real-time voice-and-vision **Tutor** powered by Gemini Live, with target-language-first transcripts and three-tier learner memory.

The dedicated `/tutor` workspace brings together Tutor chat, past conversations, adaptive interest-based curriculums, and generated study resources. Curriculum vocabulary is stored in the same vocabulary bank as transcript lookups and flashcards; grammar practice and lesson completion are persisted alongside the learner profile. Study workbooks can be printed or saved as PDF from the browser.

## Architecture
- **Frontend (`client/`)**: React 19 + Vite + Tailwind CSS v4, custom Web Audio `AudioWorklet` processors (`16kHz` PCM16 capture + `24kHz` PCM16 ring-buffer playback with instant barge-in flush and `0.75x` slow playback), webcam 1 FPS / snap vision capture, and IndexedDB offline deck & SRS review caching.
- **Backend (`server/`)**: Node.js + Express + WebSocket relay (`/ws/tutor`) + PostgreSQL (`pgvector`) with a local file store fallback when `DATABASE_URL` is omitted. Optional Upstash Redis REST stores the Tier 1 short-term session window; the server falls back to an in-memory TTL buffer when Redis is not configured.
  - **Real-Time Relay**: Streams bidirectional audio, 1 FPS JPEG frames, live input/output transcriptions, context window compression, session resumption, and barge-in signals via `@google/genai`.
  - **Tier 1 Memory**: Rolling 20-turn session window (`SessionMemoryService`).
  - **Tier 2 Memory**: Async background extraction worker using the configured Gemini text model to write new words, context sentences, `source_type`, and embeddings to `vocabulary_bank`.
  - **Tier 3 Memory**: Compact learner profile tracking CEFR level, interests, and top 3 recurring weak spots (implicit recasting < 3 occurrences; explicit grammar explanation at 3+).
  - **Unified learning state**: `user_curriculums`, `curriculum_lessons`, `grammar_progress`, `vocabulary_bank`, and `study_workbooks` hold shared curriculum, vocabulary, grammar, and workbook data. Session memory is scoped by both user and session ID.

## Setup
1. Copy `.env.example` to `.env` and fill in `GEMINI_API_KEY` (and `DATABASE_URL` for PostgreSQL + `pgvector`):
   ```bash
   cp .env.example .env
   ```
   Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the server to sync onboarding preferences to Supabase. Apply the Supabase migrations in timestamp order, including `supabase/migrations/20261130103000_unified_learning_state.sql`, to provision curriculum, grammar-progress, and workbook tables. Keep the service-role key out of client-side environment variables and source control.
   Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to persist the short-term session buffer across server restarts. They are optional.
2. Install dependencies:
   ```bash
   npm install
   npm --prefix server install
   npm --prefix client install
   ```
3. (Optional, when using PostgreSQL + `pgvector`) Run schema migration & seed:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. Start both server (`:4000`) and client (`:3000`):
   ```bash
   npm run dev
   ```
5. Run tests & production builds:
   ```bash
   npm run test
   npm run build
   ```
