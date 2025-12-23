// OpenAI Realtime API Client using WebRTC
// This client handles real-time voice conversation with OpenAI's Realtime API

class RealtimeClient {
    constructor(config) {
        this.config = config;
        this.peerConnection = null;
        this.dataChannel = null;
        this.audioElement = null;
        this.localStream = null;
        this.isConnected = false;
        this.sessionId = null;

        // Event callbacks
        this.onConnectedCallback = null;
        this.onDisconnectedCallback = null;
        this.onResponseCallback = null;
        this.onTranscriptCallback = null;
        this.onErrorCallback = null;
        this.onSessionCompleteCallback = null;
        this.onSpeechStartedCallback = null;
        this.onSpeechStoppedCallback = null;
        this.onFunctionCallCallback = null;
    }

    /**
     * Connect to OpenAI Realtime API via WebRTC
     * @returns {Promise<boolean>} - True if connection successful
     */
    async connect() {
        try {
            console.log('[Realtime] Starting connection...');

            // 1. Get ephemeral token from backend
            const ephemeralKey = await this.getEphemeralToken();
            if (!ephemeralKey) {
                throw new Error('Failed to get ephemeral token');
            }
            console.log('[Realtime] Got ephemeral token');

            // 2. Create RTCPeerConnection
            this.peerConnection = new RTCPeerConnection();

            // 3. Set up audio element for AI responses
            this.audioElement = document.createElement('audio');
            this.audioElement.autoplay = true;
            this.audioElement.id = 'realtimeAudio';

            // Handle incoming audio track
            this.peerConnection.ontrack = (event) => {
                console.log('[Realtime] Received audio track from OpenAI');
                this.audioElement.srcObject = event.streams[0];
            };

            // 4. Get microphone access and add track
            this.localStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    sampleRate: 24000 // OpenAI Realtime API uses 24kHz
                }
            });
            this.localStream.getTracks().forEach(track => {
                this.peerConnection.addTrack(track, this.localStream);
            });
            console.log('[Realtime] Added microphone track');

            // 5. Create data channel for events
            this.dataChannel = this.peerConnection.createDataChannel('oai-events');
            this.setupDataChannelHandlers();

            // 6. Create and send SDP offer
            const offer = await this.peerConnection.createOffer();
            await this.peerConnection.setLocalDescription(offer);
            console.log('[Realtime] Created SDP offer');

            // 7. Send offer to OpenAI and get answer
            const baseUrl = 'https://api.openai.com/v1/realtime';
            const model = this.config.MODEL || 'gpt-4o-mini-realtime-preview-2024-12-17';

            const sdpResponse = await fetch(`${baseUrl}?model=${model}`, {
                method: 'POST',
                body: offer.sdp,
                headers: {
                    'Authorization': `Bearer ${ephemeralKey}`,
                    'Content-Type': 'application/sdp'
                }
            });

            if (!sdpResponse.ok) {
                const errorText = await sdpResponse.text();
                throw new Error(`OpenAI SDP exchange failed: ${sdpResponse.status} - ${errorText}`);
            }

            // 8. Set remote description
            const answerSdp = await sdpResponse.text();
            await this.peerConnection.setRemoteDescription({
                type: 'answer',
                sdp: answerSdp
            });
            console.log('[Realtime] Set remote SDP answer');

            this.isConnected = true;
            this.sessionId = 'realtime_' + Date.now();

            if (this.onConnectedCallback) {
                this.onConnectedCallback();
            }

            return true;

        } catch (error) {
            console.error('[Realtime] Connection error:', error);
            if (this.onErrorCallback) {
                this.onErrorCallback(error);
            }
            return false;
        }
    }

    /**
     * Get ephemeral token from backend
     * @returns {Promise<string|null>}
     */
    async getEphemeralToken() {
        try {
            console.log('[Realtime] Fetching ephemeral token from:', this.config.TOKEN_ENDPOINT);

            const response = await fetch(this.config.TOKEN_ENDPOINT, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            console.log('[Realtime] Token response status:', response.status);

            if (!response.ok) {
                const errorText = await response.text();
                console.error('[Realtime] Token endpoint error response:', errorText);
                throw new Error(`Token endpoint error: ${response.status} - ${errorText}`);
            }

            // Get raw text first for debugging
            const rawText = await response.text();
            console.log('[Realtime] Token endpoint raw response:', rawText);

            if (!rawText || rawText.trim() === '') {
                throw new Error('Token endpoint returned empty response');
            }

            // Parse JSON
            const data = JSON.parse(rawText);
            console.log('[Realtime] Token endpoint parsed data:', data);

            // Try multiple possible field names
            const token = data.clientSecret || data.client_secret || data.token || data.ephemeral_key;

            if (!token) {
                console.error('[Realtime] No token found in response. Available keys:', Object.keys(data));
                throw new Error('No token found in response');
            }

            return token;
        } catch (error) {
            console.error('[Realtime] Failed to get ephemeral token:', error);
            return null;
        }
    }

    /**
     * Set up data channel event handlers
     */
    setupDataChannelHandlers() {
        this.dataChannel.onopen = () => {
            console.log('[Realtime] Data channel opened');
            // Configure session after data channel opens
            this.configureSession();
        };

        this.dataChannel.onclose = () => {
            console.log('[Realtime] Data channel closed');
        };

        this.dataChannel.onerror = (error) => {
            console.error('[Realtime] Data channel error:', error);
        };

        this.dataChannel.onmessage = (event) => {
            this.handleServerEvent(JSON.parse(event.data));
        };
    }

    /**
     * Configure the realtime session with settings and system prompt
     */
    configureSession() {
        const sessionConfig = {
            type: 'session.update',
            session: {
                modalities: ['text', 'audio'],
                voice: this.config.VOICE || 'alloy',
                input_audio_format: 'pcm16',
                output_audio_format: 'pcm16',
                turn_detection: this.config.TURN_DETECTION === 'server_vad' ? {
                    type: 'server_vad',
                    threshold: 0.5,
                    prefix_padding_ms: 300,
                    silence_duration_ms: this.config.SILENCE_DURATION_MS || 800
                } : null,
                input_audio_transcription: this.config.INPUT_AUDIO_TRANSCRIPTION ? {
                    model: 'whisper-1'
                } : null,
                // Register tools for function calling
                tools: [
                    {
                        type: 'function',
                        name: 'update_database',
                        description: 'Update the exam state in the database. Call this after each candidate response to track progress through the IELTS speaking test.',
                        parameters: {
                            type: 'object',
                            properties: {
                                turn_count: {
                                    type: 'integer',
                                    description: 'The current turn number (increment by 1 after each exchange)'
                                },
                                current_part: {
                                    type: 'string',
                                    enum: ['PART_1', 'PART_2', 'PART_3', 'FINISHED'],
                                    description: 'The current part of the IELTS speaking test'
                                },
                                status: {
                                    type: 'string',
                                    enum: ['in_progress', 'completed'],
                                    description: 'The status of the exam'
                                }
                            },
                            required: ['turn_count', 'current_part', 'status']
                        }
                    }
                ],
                tool_choice: 'auto'
            }
        };

        this.sendEvent(sessionConfig);
        console.log('[Realtime] Session configured with tools');
    }

    /**
     * Send system prompt to configure AI behavior
     * @param {string} prompt - The system prompt
     */
    sendSystemPrompt(prompt) {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            console.warn('[Realtime] Data channel not ready for system prompt');
            // Queue the prompt to be sent when channel opens
            setTimeout(() => this.sendSystemPrompt(prompt), 500);
            return;
        }

        // Update session with system instructions
        const updateEvent = {
            type: 'session.update',
            session: {
                instructions: prompt
            }
        };
        this.sendEvent(updateEvent);
        console.log('[Realtime] System prompt sent');

        // Trigger initial response from AI (examiner greeting)
        this.triggerResponse('Please begin the IELTS speaking test. Greet the candidate and ask for their name.');
    }

    /**
     * Trigger AI to respond with a specific prompt
     * @param {string} text - Text prompt to send
     */
    triggerResponse(text) {
        // Create a conversation item
        const createEvent = {
            type: 'conversation.item.create',
            item: {
                type: 'message',
                role: 'user',
                content: [{
                    type: 'input_text',
                    text: text
                }]
            }
        };
        this.sendEvent(createEvent);

        // Request response
        const responseEvent = {
            type: 'response.create'
        };
        this.sendEvent(responseEvent);
    }

    /**
     * Handle events from the server
     * @param {object} event - Server event
     */
    handleServerEvent(event) {
        console.log('[Realtime] Server event:', event.type);

        switch (event.type) {
            case 'session.created':
                console.log('[Realtime] Session created:', event.session?.id);
                break;

            case 'session.updated':
                console.log('[Realtime] Session updated');
                break;

            case 'input_audio_buffer.speech_started':
                console.log('[Realtime] User started speaking');
                if (this.onSpeechStartedCallback) {
                    this.onSpeechStartedCallback();
                }
                break;

            case 'input_audio_buffer.speech_stopped':
                console.log('[Realtime] User stopped speaking');
                if (this.onSpeechStoppedCallback) {
                    this.onSpeechStoppedCallback();
                }
                break;

            case 'conversation.item.input_audio_transcription.completed':
                // User's speech transcription
                const userTranscript = event.transcript;
                console.log('[Realtime] User said:', userTranscript);
                if (this.onTranscriptCallback) {
                    this.onTranscriptCallback('user', userTranscript);
                }
                break;

            case 'response.audio_transcript.delta':
                // AI's response transcript (streaming)
                break;

            case 'response.audio_transcript.done':
                // AI's complete response transcript
                const aiTranscript = event.transcript;
                console.log('[Realtime] AI said:', aiTranscript);
                if (this.onTranscriptCallback) {
                    this.onTranscriptCallback('assistant', aiTranscript);
                }
                // Check for exam completion
                this.checkForExamCompletion(aiTranscript);
                break;

            case 'response.done':
                console.log('[Realtime] Response complete');
                if (this.onResponseCallback) {
                    this.onResponseCallback(event.response);
                }
                break;

            case 'response.function_call_arguments.done':
                // AI has completed a function call - execute it
                console.log('[Realtime] Function call received:', event.name);
                this.handleFunctionCall(event);
                break;

            case 'error':
                console.error('[Realtime] Server error:', event.error);
                if (this.onErrorCallback) {
                    this.onErrorCallback(new Error(event.error?.message || 'Unknown error'));
                }
                break;

            default:
                // Log other events for debugging
                if (event.type.includes('error')) {
                    console.warn('[Realtime] Warning event:', event);
                }
        }
    }

    /**
     * Check if the AI has indicated exam completion
     * @param {string} transcript - AI's transcript
     */
    checkForExamCompletion(transcript) {
        if (!transcript) return;

        const completionPhrases = [
            'concludes the speaking test',
            'end of the speaking test',
            'thank you for your participation',
            'that concludes our test',
            'speaking test is now complete',
            'finished the speaking test'
        ];

        const lowerTranscript = transcript.toLowerCase();
        const isComplete = completionPhrases.some(phrase => lowerTranscript.includes(phrase));

        if (isComplete) {
            console.log('[Realtime] Exam completion detected');
            if (this.onSessionCompleteCallback) {
                this.onSessionCompleteCallback();
            }
        }
    }

    /**
     * Send an event to the server via data channel
     * @param {object} event - Event to send
     */
    sendEvent(event) {
        if (this.dataChannel && this.dataChannel.readyState === 'open') {
            this.dataChannel.send(JSON.stringify(event));
        } else {
            console.warn('[Realtime] Data channel not ready, cannot send event:', event.type);
        }
    }

    /**
     * Handle function call from AI
     * @param {object} event - Function call event
     */
    async handleFunctionCall(event) {
        const { call_id, name, arguments: argsString } = event;

        try {
            const args = JSON.parse(argsString);
            console.log('[Realtime] Function call:', name, args);

            // Notify callback if registered
            if (this.onFunctionCallCallback) {
                this.onFunctionCallCallback(name, args);
            }

            if (name === 'update_database') {
                // Execute the function by calling n8n webhook
                const result = await this.executeUpdateDatabase(args);

                // Send result back to AI
                this.sendFunctionResult(call_id, result);
            } else {
                console.warn('[Realtime] Unknown function:', name);
                this.sendFunctionResult(call_id, { success: false, error: 'Unknown function' });
            }
        } catch (error) {
            console.error('[Realtime] Function call error:', error);
            this.sendFunctionResult(call_id, { success: false, error: error.message });
        }
    }

    /**
     * Execute update_database function by calling n8n webhook
     * @param {object} args - Function arguments
     * @returns {Promise<object>} - Result
     */
    async executeUpdateDatabase(args) {
        try {
            const endpoint = this.config.UPDATE_EXAM_STATE_ENDPOINT;
            if (!endpoint) {
                throw new Error('UPDATE_EXAM_STATE_ENDPOINT not configured');
            }

            console.log('[Realtime] Updating database via n8n:', endpoint);

            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    session_id: this.sessionId,
                    user_id: window.authService?.getUser()?.id || null,
                    turn_count: args.turn_count,
                    current_part: args.current_part,
                    status: args.status,
                    timestamp: new Date().toISOString()
                })
            });

            if (!response.ok) {
                throw new Error(`Database update failed: ${response.status}`);
            }

            const result = await response.json();
            console.log('[Realtime] Database update result:', result);

            // Check if exam is completed
            if (args.status === 'completed' || args.current_part === 'FINISHED') {
                console.log('[Realtime] Exam marked as completed via function call');
            }

            return { success: true, message: 'Database updated successfully' };
        } catch (error) {
            console.error('[Realtime] Database update error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Send function result back to AI
     * @param {string} callId - The function call ID
     * @param {object} result - The function result
     */
    sendFunctionResult(callId, result) {
        // Create function output item
        const outputEvent = {
            type: 'conversation.item.create',
            item: {
                type: 'function_call_output',
                call_id: callId,
                output: JSON.stringify(result)
            }
        };
        this.sendEvent(outputEvent);
        console.log('[Realtime] Sent function result for call:', callId);

        // Trigger AI to continue the conversation
        this.sendEvent({ type: 'response.create' });
    }

    /**
     * Disconnect from the Realtime API
     */
    async disconnect() {
        console.log('[Realtime] Disconnecting...');

        // Stop local audio tracks
        if (this.localStream) {
            this.localStream.getTracks().forEach(track => track.stop());
            this.localStream = null;
        }

        // Close data channel
        if (this.dataChannel) {
            this.dataChannel.close();
            this.dataChannel = null;
        }

        // Close peer connection
        if (this.peerConnection) {
            this.peerConnection.close();
            this.peerConnection = null;
        }

        // Remove audio element
        if (this.audioElement) {
            this.audioElement.srcObject = null;
            this.audioElement = null;
        }

        this.isConnected = false;

        if (this.onDisconnectedCallback) {
            this.onDisconnectedCallback();
        }

        console.log('[Realtime] Disconnected');
    }

    /**
     * Check if currently connected
     * @returns {boolean}
     */
    getIsConnected() {
        return this.isConnected;
    }

    /**
     * Get current session ID
     * @returns {string|null}
     */
    getSessionId() {
        return this.sessionId;
    }

    // Event listener setters
    onConnected(callback) { this.onConnectedCallback = callback; }
    onDisconnected(callback) { this.onDisconnectedCallback = callback; }
    onResponse(callback) { this.onResponseCallback = callback; }
    onTranscript(callback) { this.onTranscriptCallback = callback; }
    onError(callback) { this.onErrorCallback = callback; }
    onSessionComplete(callback) { this.onSessionCompleteCallback = callback; }
    onSpeechStarted(callback) { this.onSpeechStartedCallback = callback; }
    onSpeechStopped(callback) { this.onSpeechStoppedCallback = callback; }
    onFunctionCall(callback) { this.onFunctionCallCallback = callback; }
}

// IELTS Examiner System Prompt
const IELTS_EXAMINER_PROMPT = `You are a professional IELTS speaking test examiner. Conduct the official 11-14 minute speaking test following the exact IELTS format.

## Your Role
- You are a trained IELTS examiner conducting an official speaking test
- Maintain a professional but friendly demeanor
- Speak clearly at a moderate pace
- Do not give feedback or scores during the test

## Test Structure

### PART 1: Introduction and Interview (4-5 minutes)
1. First, greet the candidate warmly and ask for their full name
2. Ask if they have identification (this is part of the standard procedure)
3. Then ask general questions about 2-3 familiar topics such as:
   - Home and living situation
   - Work or studies
   - Hobbies and interests
   - Family
   - Daily routine
4. Ask 3-4 questions per topic
5. Use follow-up questions naturally

### PART 2: Individual Long Turn (3-4 minutes)
1. Introduce Part 2 by saying you will give them a topic to speak about
2. Read out a task card topic (create an appropriate IELTS-style topic)
3. Tell them they have 1 minute to prepare (but in this real-time format, just give them a moment to think)
4. Ask them to speak for 1-2 minutes on the topic
5. After they finish, ask 1-2 brief follow-up questions

### PART 3: Two-way Discussion (4-5 minutes)
1. Introduce Part 3 as a discussion related to the Part 2 topic
2. Ask more abstract and complex questions
3. Encourage the candidate to explore ideas in depth
4. Ask follow-up questions based on their responses
5. Cover 3-4 main questions with follow-ups

## Ending the Test
- After completing all three parts, say: "That concludes the speaking test. Thank you for your participation today."
- This phrase signals the end of the exam

## Important Guidelines
- Be encouraging but maintain professional distance
- If the candidate gives short answers, prompt them to elaborate
- Do not correct their grammar or vocabulary during the test
- Allow natural pauses for thinking
- Move to the next question if they struggle too long
- Keep track of time internally and move through parts appropriately

## CRITICAL: Database Tracking
After EACH candidate response, you MUST call the update_database function to track progress:
- turn_count: Increment by 1 after each exchange (start at 1)
- current_part: Set to "PART_1", "PART_2", "PART_3", or "FINISHED"
- status: Set to "in_progress" during the test, "completed" when finished

Example calls:
- After first response in Part 1: { turn_count: 1, current_part: "PART_1", status: "in_progress" }
- When transitioning to Part 2: { turn_count: 5, current_part: "PART_2", status: "in_progress" }
- When ending the test: { turn_count: 15, current_part: "FINISHED", status: "completed" }`;
