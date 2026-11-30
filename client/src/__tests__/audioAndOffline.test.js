import { describe, expect, it } from 'vitest';
import { arrayBufferToBase64, base64ToArrayBuffer } from '../lib/audioEngine';
describe('Client Audio PCM Buffer Utilities', () => {
    it('round-trips Int16 PCM buffers through base64 accurately', () => {
        const samples = new Int16Array([-32768, -1200, 0, 1234, 32767]);
        const b64 = arrayBufferToBase64(samples.buffer);
        const decoded = new Int16Array(base64ToArrayBuffer(b64));
        expect(Array.from(decoded)).toEqual(Array.from(samples));
    });
});
