import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';
let cachedClient = null;
let cachedBetaClient = null;
export function isGeminiConfigured() {
    return config.geminiApiKey.length > 0;
}
export function getGeminiClient() {
    if (!config.geminiApiKey)
        return null;
    if (!cachedClient) {
        cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
    }
    return cachedClient;
}
export function getGeminiBetaClient() {
    if (!config.geminiApiKey)
        return null;
    if (!cachedBetaClient) {
        cachedBetaClient = new GoogleGenAI({
            apiKey: config.geminiApiKey,
            httpOptions: { apiVersion: 'v1beta' },
        });
    }
    return cachedBetaClient;
}
export async function generateSpeechWav(text, style = 'natural, clear, warm conversational tone', voice = 'Kore') {
    const client = getGeminiBetaClient();
    if (!client)
        return null;
    const interaction = await client.interactions.create({
        model: config.models.tts,
        input: [
            {
                type: 'user_input',
                content: [
                    {
                        type: 'text',
                        text,
                        annotations: [
                            {
                                type: 'speech_metadata',
                                style,
                            },
                        ],
                    },
                ],
            },
        ],
        response_format: { type: 'audio' },
        generation_config: {
            speech_config: [{ voice }],
        },
    });
    if (!interaction.output_audio?.data)
        return null;
    return {
        audioBase64: interaction.output_audio.data,
        mimeType: interaction.output_audio.mime_type || 'audio/wav',
    };
}
export async function generateTextEmbedding(text) {
    const client = getGeminiClient();
    if (!client)
        return null;
    try {
        const res = await client.models.embedContent({
            model: config.models.embedding,
            contents: text,
            config: { outputDimensionality: 768 },
        });
        const values = res.embeddings?.[0]?.values;
        return values && values.length > 0 ? values : null;
    }
    catch {
        return null;
    }
}
