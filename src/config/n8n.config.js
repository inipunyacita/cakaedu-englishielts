// n8n Configuration
const N8N_CONFIG = {
    // ========================================
    // REALTIME MODE CONFIGURATION
    // ========================================
    // Enable realtime mode (uses OpenAI Realtime API instead of n8n workflow)
    // Set to true for seamless real-time conversation
    // Set to false to use traditional click-based n8n workflow
    REALTIME_MODE: false, // Changed to false - Click-based mode is now default

    // Realtime API configuration
    REALTIME: {
        // MOCK MODE - Set to true for free testing (uses browser TTS, no OpenAI API calls)
        MOCK_MODE: false,

        // Endpoint to fetch ephemeral token (your n8n webhook or custom endpoint)
        TOKEN_ENDPOINT: 'https://n8n.cakatech.cloud/webhook/realtime-token-v2',
        // Endpoint to update exam state in database (called when AI triggers function)
        UPDATE_EXAM_STATE_ENDPOINT: 'https://n8n.cakatech.cloud/webhook/update-exam-state',
        // OpenAI Realtime model to use
        MODEL: 'gpt-4o-mini-realtime-preview-2024-12-17',
        // Voice for AI responses: 'alloy', 'echo', 'shimmer', 'ash', 'ballad', 'coral', 'sage', 'verse'
        VOICE: 'alloy',
        // Turn detection mode: 'server_vad' (recommended) or 'none' (manual)
        TURN_DETECTION: 'server_vad',
        // Silence threshold in ms before AI starts responding (only for server_vad)
        SILENCE_DURATION_MS: 800,
        // Input audio transcription (for debugging/display)
        INPUT_AUDIO_TRANSCRIPTION: true,

        // ========================================
        // SESSION TIMEOUT SETTINGS
        // ========================================
        // Time in ms to wait before prompting silent user
        USER_PROMPT_TIMEOUT_MS: 15000, // 15 seconds - prompt user if silent
        // Time in ms after prompt to skip to next question
        USER_SKIP_TIMEOUT_MS: 300000, // 300 seconds after prompt - skip
        // Time in ms before warning user that test is taking too long
        SESSION_WARNING_TIMEOUT_MS: 900000, // 15 minutes
        // Maximum session duration in ms before auto-ending
        SESSION_MAX_DURATION_MS: 1200000 // 20 minutes
    },

    // ========================================
    // TRADITIONAL N8N WORKFLOW CONFIGURATION
    // ========================================
    // production n8n webhook URLs
    // WEBHOOK_URL: 'https://your-n8n-instance.com/webhook/your-webhook-id',
    // dev n8n webhook URLs
    // WEBHOOK_URL: 'https://n8n.cakatech.cloud/webhook/ielts-speaking',

    // Alternative webhooks for different workflows
    WEBHOOKS: {
        chat: 'https://your-n8n-instance.com/webhook/chat',
        quiz: 'https://your-n8n-instance.com/webhook/quiz',
        feedback: 'https://your-n8n-instance.com/webhook/feedback',
        speaking: 'https://n8n.cakatech.cloud/webhook/ielts-speaking' // IELTS Speaking Test webhook
        // UPDATE THIS URL ↑ with your actual n8n webhook URL
    },

    // Enable test mode (simulates n8n response without actual API call)
    TEST_MODE: false, // Set to false when your n8n workflow is ready and ACTIVE

    // Timeout settings
    TIMEOUT: 30000, // 30 seconds

    // Retry settings
    MAX_RETRIES: 3,
    RETRY_DELAY: 1000 // 1 second
};

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = N8N_CONFIG;
}
