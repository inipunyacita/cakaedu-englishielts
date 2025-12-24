/**
 * Mock Realtime Client for Free Testing
 * Simulates IELTS speaking test without OpenAI API calls
 * Uses browser's Web Speech API for TTS (free)
 */

class MockRealtimeClient {
    constructor(config = {}) {
        this.config = config;
        this.isConnected = false;
        this.sessionId = null;
        this.turnCounter = 0;
        this.currentPart = 0; // 0=not started, 1=Part1, 2=Part2, 3=Part3, 4=finished

        // Callbacks
        this.onConnectedCallback = null;
        this.onDisconnectedCallback = null;
        this.onResponseCallback = null;
        this.onTranscriptCallback = null;
        this.onErrorCallback = null;
        this.onSessionCompleteCallback = null;
        this.onSpeechStartedCallback = null;
        this.onSpeechStoppedCallback = null;
        this.onFunctionCallCallback = null;
        this.onTimeoutWarningCallback = null;

        // Speech synthesis
        this.synth = window.speechSynthesis;
        this.isSpeaking = false;

        // Mock responses for each part
        this.mockResponses = {
            greeting: "Good afternoon. My name is Sarah and I'll be your examiner today. Could you tell me your full name please?",
            part1Questions: [
                "Thank you. Now, in this first part, I'd like to ask you some questions about yourself. Let's talk about your home. Do you live in a house or an apartment?",
                "What do you like most about your home?",
                "How long have you lived there?",
                "Now let's talk about your hobbies. What do you enjoy doing in your free time?",
                "How often do you do this activity?"
            ],
            part2Transition: "Now let's move to Part 2. I'm going to give you a topic and I'd like you to talk about it for one to two minutes. Here is your topic: Describe a memorable trip you have taken. You should say where you went, who you went with, what you did there, and explain why it was memorable. You have one minute to prepare.",
            part2FollowUp: "Thank you. Did you take any photos during that trip?",
            part3Transition: "Now let's move to Part 3. We've been talking about travel and now I'd like to discuss some more general questions related to this topic.",
            part3Questions: [
                "Why do you think people enjoy traveling to new places?",
                "How has tourism changed in recent years?",
                "What are the advantages and disadvantages of international travel?"
            ],
            closing: "That's all for the speaking test. Thank you for your participation today. Goodbye."
        };

        this.questionIndex = 0;
    }

    /**
     * Connect to mock session
     */
    async connect() {
        console.log('[MockRealtime] Connecting to mock session...');

        // Simulate connection delay
        await new Promise(r => setTimeout(r, 500));

        this.sessionId = `mock_session_${Date.now()}`;
        this.isConnected = true;
        this.turnCounter = 0;
        this.currentPart = 0;
        this.questionIndex = 0;

        if (this.onConnectedCallback) {
            this.onConnectedCallback();
        }

        console.log('[MockRealtime] Connected with session:', this.sessionId);

        // Start with greeting after short delay
        setTimeout(() => this.speakAndProcess(this.mockResponses.greeting), 1000);

        return true;
    }

    /**
     * Disconnect from mock session
     */
    async disconnect() {
        console.log('[MockRealtime] Disconnecting...');

        // Stop any ongoing speech
        this.synth.cancel();
        this.isSpeaking = false;

        this.isConnected = false;

        if (this.onDisconnectedCallback) {
            this.onDisconnectedCallback();
        }

        return true;
    }

    /**
     * Speak text using browser TTS and trigger callbacks
     */
    speakAndProcess(text) {
        if (!this.isConnected) return;

        console.log('[MockRealtime] AI speaking:', text.substring(0, 50) + '...');

        this.isSpeaking = true;
        if (this.onSpeechStartedCallback) {
            this.onSpeechStartedCallback();
        }

        // Create speech utterance
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        // Try to get a good English voice
        const voices = this.synth.getVoices();
        const englishVoice = voices.find(v => v.lang.includes('en-') && v.name.includes('Female'))
            || voices.find(v => v.lang.includes('en-'));
        if (englishVoice) {
            utterance.voice = englishVoice;
        }

        utterance.onend = () => {
            this.isSpeaking = false;
            if (this.onSpeechStoppedCallback) {
                this.onSpeechStoppedCallback();
            }
        };

        // Speak
        this.synth.speak(utterance);

        // Trigger transcript callback
        if (this.onTranscriptCallback) {
            this.onTranscriptCallback(text, 'assistant');
        }

        // Check for part transitions (same logic as real client)
        this.checkForExamCompletion(text);

        this.turnCounter++;
    }

    /**
     * Check for part transitions (mirrors real client logic)
     */
    async checkForExamCompletion(transcript) {
        if (!transcript) return;

        const lowerTranscript = transcript.toLowerCase();

        // Part 1 detection
        if (lowerTranscript.includes('your full name') || lowerTranscript.includes('your name please')) {
            this.currentPart = 1;
            console.log('[MockRealtime] Part 1 detected');
            await this.autoUpdateDatabase(1, 'PART_1', 'in_progress');
        }

        // Part 2 detection
        if (lowerTranscript.includes("now let's move to part 2") || lowerTranscript.includes("let's move to part 2")) {
            this.currentPart = 2;
            console.log('[MockRealtime] Part 2 detected');
            await this.autoUpdateDatabase(this.turnCounter, 'PART_2', 'in_progress');
        }

        // Part 3 detection
        if (lowerTranscript.includes("now let's move to part 3") || lowerTranscript.includes("let's move to part 3")) {
            this.currentPart = 3;
            console.log('[MockRealtime] Part 3 detected');
            await this.autoUpdateDatabase(this.turnCounter, 'PART_3', 'in_progress');
        }

        // Completion detection
        if (lowerTranscript.includes('thank you for your participation')) {
            this.currentPart = 4;
            console.log('[MockRealtime] Test completed');
            await this.autoUpdateDatabase(this.turnCounter, 'FINISHED', 'completed');

            if (this.onSessionCompleteCallback) {
                this.onSessionCompleteCallback();
            }
        }
    }

    /**
     * Auto-update database (same as real client)
     */
    async autoUpdateDatabase(turnCount, currentPart, status) {
        try {
            const endpoint = this.config.UPDATE_EXAM_STATE_ENDPOINT;
            if (!endpoint) {
                console.warn('[MockRealtime] UPDATE_EXAM_STATE_ENDPOINT not configured');
                return;
            }

            const authToken = await this.getAuthToken();

            console.log('[MockRealtime] Updating database:', { turnCount, currentPart, status });

            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify({
                    session_id: this.sessionId,
                    user_id: window.authService?.getUser()?.id || null,
                    turn_count: turnCount,
                    current_part: currentPart,
                    status: status,
                    timestamp: new Date().toISOString()
                })
            });

            console.log('[MockRealtime] Database response:', response.status);
        } catch (error) {
            console.error('[MockRealtime] Database update error:', error);
        }
    }

    /**
     * Get auth token (same as real client)
     */
    async getAuthToken() {
        // Try cached token first
        if (window.cachedAuthToken) {
            return window.cachedAuthToken;
        }

        try {
            const session = await window.supabase?.auth?.getSession?.();
            return session?.data?.session?.access_token || null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Send system prompt (no-op in mock mode)
     */
    sendSystemPrompt(prompt) {
        console.log('[MockRealtime] System prompt received (mock mode - ignored)');
    }

    /**
     * Simulate user input detection
     * Call this when you want to advance the conversation
     */
    simulateUserResponse() {
        if (!this.isConnected || this.isSpeaking) return;

        // User spoke - advance to next response
        if (this.onTranscriptCallback) {
            this.onTranscriptCallback("User's response here...", 'user');
        }

        // Determine next AI response
        let nextResponse = '';

        if (this.currentPart === 0 || this.currentPart === 1) {
            // Part 1 questions
            if (this.questionIndex < this.mockResponses.part1Questions.length) {
                nextResponse = this.mockResponses.part1Questions[this.questionIndex];
                this.questionIndex++;
            } else {
                nextResponse = this.mockResponses.part2Transition;
            }
        } else if (this.currentPart === 2) {
            if (this.questionIndex === this.mockResponses.part1Questions.length) {
                nextResponse = this.mockResponses.part2FollowUp;
                this.questionIndex++;
            } else {
                nextResponse = this.mockResponses.part3Transition;
            }
        } else if (this.currentPart === 3) {
            const p3Index = this.questionIndex - this.mockResponses.part1Questions.length - 2;
            if (p3Index < this.mockResponses.part3Questions.length) {
                nextResponse = this.mockResponses.part3Questions[p3Index];
                this.questionIndex++;
            } else {
                nextResponse = this.mockResponses.closing;
            }
        }

        if (nextResponse) {
            setTimeout(() => this.speakAndProcess(nextResponse), 1500);
        }
    }

    /**
     * Send text message (triggers simulated response)
     */
    sendTextMessage(text) {
        console.log('[MockRealtime] User text:', text);
        if (this.onTranscriptCallback) {
            this.onTranscriptCallback(text, 'user');
        }
        this.simulateUserResponse();
    }

    // Event listener setters (same interface as real client)
    onConnected(callback) { this.onConnectedCallback = callback; }
    onDisconnected(callback) { this.onDisconnectedCallback = callback; }
    onResponse(callback) { this.onResponseCallback = callback; }
    onTranscript(callback) { this.onTranscriptCallback = callback; }
    onError(callback) { this.onErrorCallback = callback; }
    onSessionComplete(callback) { this.onSessionCompleteCallback = callback; }
    onSpeechStarted(callback) { this.onSpeechStartedCallback = callback; }
    onSpeechStopped(callback) { this.onSpeechStoppedCallback = callback; }
    onFunctionCall(callback) { this.onFunctionCallCallback = callback; }
    onTimeoutWarning(callback) { this.onTimeoutWarningCallback = callback; }

    // Getters
    getSessionId() { return this.sessionId; }
    getIsConnected() { return this.isConnected; }
}

// Export
if (typeof module !== 'undefined' && module.exports) {
    module.exports = MockRealtimeClient;
}
