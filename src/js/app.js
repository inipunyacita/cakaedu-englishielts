// IELTS Speaking Test Application
// Supports both Realtime Mode (WebRTC) and Traditional Mode (n8n workflow)

document.addEventListener('DOMContentLoaded', () => {
    // ==========================================
    // SESSION MANAGEMENT
    // ==========================================
    let sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
    console.log("Current Exam Session ID:", sessionId);

    // Function to reset the session for a new test
    async function resetSession() {
        sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
        creditsDeducted = false;
        console.log("New Exam Session ID generated:", sessionId);

        // Re-initialize auth to refresh the Supabase connection
        if (window.authService) {
            try {
                window.authService.initialized = false;
                await window.authService.initialize();
                console.log("Auth service re-initialized for new session");
            } catch (e) {
                console.warn("Failed to re-initialize auth:", e);
            }
        }
    }

    // ==========================================
    // CLIENT INITIALIZATION
    // ==========================================
    // Initialize clients based on mode
    const isRealtimeMode = N8N_CONFIG.REALTIME_MODE;
    let realtimeClient = null;
    let audioRecorder = null;
    let n8nClient = null;

    if (isRealtimeMode) {
        // Realtime mode: Use WebRTC with OpenAI Realtime API
        console.log('[App] Initializing in REALTIME MODE');
        realtimeClient = new RealtimeClient(N8N_CONFIG.REALTIME);
        setupRealtimeEventHandlers();
    } else {
        // Traditional mode: Use n8n workflow
        console.log('[App] Initializing in TRADITIONAL MODE');
        audioRecorder = new AudioRecorder();
        const N8N_SPEAKING_WEBHOOK = N8N_CONFIG.WEBHOOKS.speaking || 'https://n8n.cakatech.cloud/webhook/ielts-speaking';
        n8nClient = new N8nClient(N8N_SPEAKING_WEBHOOK);
    }

    // ==========================================
    // DOM ELEMENTS
    // ==========================================
    const recordButton = document.getElementById('recordButton');
    const buttonText = document.getElementById('buttonText');
    const recordingIndicator = document.getElementById('recordingIndicator');
    const recordingTimer = document.getElementById('recordingTimer');
    const statusMessage = document.getElementById('statusMessage');
    const audioResponseSection = document.getElementById('audioResponseSection');
    const responseAudio = document.getElementById('responseAudio');
    const feedbackText = document.getElementById('feedbackText');

    // Realtime-specific elements
    const realtimeStatus = document.getElementById('realtimeStatus');
    const connectionIndicator = document.getElementById('connectionIndicator');
    const connectionText = document.getElementById('connectionText');
    const liveTranscript = document.getElementById('liveTranscript');

    // ==========================================
    // STATE VARIABLES
    // ==========================================
    let timerInterval = null;
    let startTime = 0;
    let creditsDeducted = false;
    let examCompleted = false;

    // ==========================================
    // UTILITY FUNCTIONS
    // ==========================================
    function updateStatus(message, type = 'info') {
        statusMessage.textContent = message;
        statusMessage.className = `text-center text-muted min-h-[24px] text-sm sm:text-base px-4 ${type === 'error' ? 'text-accent' :
            type === 'success' ? 'text-accent' :
                type === 'processing' ? 'text-primary' :
                    'text-muted'
            }`;
    }

    function formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    function startTimer() {
        startTime = Date.now();
        timerInterval = setInterval(() => {
            const elapsed = Math.floor((Date.now() - startTime) / 1000);
            recordingTimer.textContent = formatTime(elapsed);
        }, 1000);
    }

    function stopTimer() {
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
        const duration = Math.floor((Date.now() - startTime) / 1000);
        return duration;
    }

    // ==========================================
    // REALTIME MODE SETUP
    // ==========================================
    function setupRealtimeEventHandlers() {
        if (!realtimeClient) return;

        realtimeClient.onConnected(() => {
            console.log('[App] Realtime connected');
            updateRealtimeUI('connected');
            updateStatus('Connected! Speak naturally with the examiner.', 'success');
        });

        realtimeClient.onDisconnected(() => {
            console.log('[App] Realtime disconnected');
            updateRealtimeUI('disconnected');
            updateStatus('Session ended.', 'info');
        });

        realtimeClient.onSpeechStarted(() => {
            updateRealtimeUI('speaking');
        });

        realtimeClient.onSpeechStopped(() => {
            updateRealtimeUI('listening');
        });

        realtimeClient.onTranscript((role, transcript) => {
            appendTranscript(role, transcript);
        });

        realtimeClient.onError((error) => {
            console.error('[App] Realtime error:', error);
            updateStatus(`Error: ${error.message}`, 'error');
            updateRealtimeUI('error');
        });

        realtimeClient.onSessionComplete(() => {
            console.log('[App] Exam completed!');
            examCompleted = true;
            handleExamComplete();
        });
    }

    function updateRealtimeUI(state) {
        if (!realtimeStatus) return;

        switch (state) {
            case 'connected':
                realtimeStatus.classList.remove('hidden');
                recordingIndicator.classList.remove('hidden');
                if (connectionIndicator) {
                    connectionIndicator.classList.remove('bg-red-500', 'bg-yellow-500');
                    connectionIndicator.classList.add('bg-green-500');
                }
                if (connectionText) {
                    connectionText.textContent = 'Connected - Speak naturally';
                }
                recordButton.classList.remove('bg-accent', 'hover:bg-accent/90');
                recordButton.classList.add('bg-primary', 'hover:bg-primary/90');
                buttonText.innerHTML = '<i class="fas fa-stop mr-2"></i>End Test';
                startTimer();
                break;

            case 'disconnected':
                realtimeStatus.classList.add('hidden');
                recordingIndicator.classList.add('hidden');
                recordButton.classList.remove('bg-primary', 'hover:bg-primary/90');
                recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
                buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
                stopTimer();
                recordingTimer.textContent = '00:00';
                break;

            case 'speaking':
                if (connectionIndicator) {
                    connectionIndicator.classList.remove('bg-green-500');
                    connectionIndicator.classList.add('bg-red-500');
                }
                if (connectionText) {
                    connectionText.textContent = 'You are speaking...';
                }
                break;

            case 'listening':
                if (connectionIndicator) {
                    connectionIndicator.classList.remove('bg-red-500');
                    connectionIndicator.classList.add('bg-green-500');
                }
                if (connectionText) {
                    connectionText.textContent = 'AI is listening...';
                }
                break;

            case 'error':
                if (connectionIndicator) {
                    connectionIndicator.classList.remove('bg-green-500');
                    connectionIndicator.classList.add('bg-red-500');
                }
                if (connectionText) {
                    connectionText.textContent = 'Connection error';
                }
                break;
        }
    }

    function appendTranscript(role, text) {
        if (!liveTranscript) return;

        liveTranscript.classList.remove('hidden');
        audioResponseSection.classList.remove('hidden');

        const prefix = role === 'user' ? '👤 You: ' : '🤖 Examiner: ';
        const newEntry = document.createElement('p');
        newEntry.className = role === 'user' ? 'text-primary mb-2' : 'text-muted mb-2 italic';
        newEntry.textContent = prefix + text;

        // Keep only last 5 entries to avoid overflow
        if (liveTranscript.children.length >= 5) {
            liveTranscript.removeChild(liveTranscript.firstChild);
        }
        liveTranscript.appendChild(newEntry);
        liveTranscript.scrollTop = liveTranscript.scrollHeight;
    }

    async function handleExamComplete() {
        recordButton.disabled = true;
        buttonText.innerHTML = '<i class="fas fa-check-circle mr-2"></i>Test Completed';
        updateStatus('🎉 Test completed! The page will refresh shortly.', 'success');

        // Disconnect realtime session
        if (realtimeClient && realtimeClient.getIsConnected()) {
            await realtimeClient.disconnect();
        }

        // Refresh after delay
        setTimeout(() => {
            window.location.reload();
        }, 5000);
    }

    // ==========================================
    // CREDIT VALIDATION (Shared between modes)
    // ==========================================
    async function validateAndDeductCredits() {
        if (window.creditsService && !creditsDeducted) {
            console.log('Validating credits...');
            const validation = await window.creditsService.validateForTest('speaking');
            console.log('Validation result:', validation);

            if (!validation.success) {
                if (validation.code === 'NOT_AUTHENTICATED') {
                    if (window.showCreditModal) {
                        window.showCreditModal(
                            'Login Required',
                            'Please login to take the speaking test.',
                            '/login/login.html',
                            'Login'
                        );
                    } else {
                        alert('Please login to take the speaking test.');
                        window.location.href = '/login/login.html';
                    }
                    throw new Error('Not authenticated');
                } else if (validation.code === 'INSUFFICIENT_CREDITS') {
                    if (window.showCreditModal) {
                        window.showCreditModal(
                            'Insufficient Credits',
                            validation.error,
                            '/pricing/pricing.html',
                            'Buy Credits'
                        );
                    } else {
                        alert(validation.error);
                    }
                    throw new Error('Insufficient credits');
                }
            }

            // Deduct credits
            updateStatus('Validating credits...', 'processing');
            const deductResult = await window.creditsService.deductCredits(1.5, 'speaking', sessionId);

            if (!deductResult.success) {
                updateStatus(`Error: ${deductResult.error}`, 'error');
                throw new Error(deductResult.error);
            }

            creditsDeducted = true;
            console.log('Credits deducted:', deductResult);
        }
    }

    // ==========================================
    // MAIN BUTTON HANDLER
    // ==========================================
    recordButton.addEventListener('click', async () => {
        console.log('Button clicked!');

        if (isRealtimeMode) {
            // Realtime mode handling
            await handleRealtimeModeClick();
        } else {
            // Traditional mode handling
            await handleTraditionalModeClick();
        }
    });

    // ==========================================
    // REALTIME MODE CLICK HANDLER
    // ==========================================
    async function handleRealtimeModeClick() {
        if (!realtimeClient.getIsConnected()) {
            // Start realtime session
            try {
                recordButton.disabled = true;
                updateStatus('Connecting to AI examiner...', 'processing');

                // Validate and deduct credits first
                await validateAndDeductCredits();

                // Connect to realtime API
                const connected = await realtimeClient.connect();
                if (!connected) {
                    throw new Error('Failed to connect to realtime API');
                }

                // Send the IELTS examiner prompt
                realtimeClient.sendSystemPrompt(IELTS_EXAMINER_PROMPT);

                recordButton.disabled = false;

            } catch (error) {
                console.error('Error starting realtime session:', error);
                if (!error.message.includes('authenticated') && !error.message.includes('credits')) {
                    updateStatus(`Error: ${error.message}`, 'error');
                }
                recordButton.disabled = false;
                updateRealtimeUI('disconnected');
            }
        } else {
            // End realtime session early
            recordButton.disabled = true;
            updateStatus('Ending session...', 'processing');
            await realtimeClient.disconnect();
            updateRealtimeUI('disconnected');
            updateStatus('Session ended. Click to start a new test.', 'info');
            recordButton.disabled = false;
            await resetSession();
        }
    }

    // ==========================================
    // TRADITIONAL MODE CLICK HANDLER
    // ==========================================
    async function handleTraditionalModeClick() {
        if (!audioRecorder.getIsRecording()) {
            // Start recording
            try {
                console.log('Entering start recording flow. creditsDeducted:', creditsDeducted, 'sessionId:', sessionId);

                await validateAndDeductCredits();

                console.log('Starting audio recorder...');
                await audioRecorder.start();
                console.log('Audio recorder started successfully');

                // Update UI
                recordButton.classList.remove('bg-accent', 'hover:bg-accent/90');
                recordButton.classList.add('bg-primary', 'hover:bg-primary/90');
                buttonText.innerHTML = '<i class="fas fa-stop mr-2"></i>Stop Recording';
                recordingIndicator.classList.remove('hidden');
                audioResponseSection.classList.add('hidden');
                updateStatus('Recording your response...', 'info');

                startTimer();

            } catch (error) {
                console.error('Error starting recording:', error);
                if (!error.message.includes('authenticated') && !error.message.includes('credits')) {
                    updateStatus('Failed to start recording. Please check microphone permission.', 'error');
                }
            }
        } else {
            // Stop recording
            try {
                recordButton.disabled = true;
                updateStatus('Processing your recording...', 'processing');

                const audioBlob = await audioRecorder.stop();
                const duration = stopTimer();

                console.log('Audio recorded:', {
                    size: audioBlob.size,
                    type: audioBlob.type,
                    duration: duration
                });

                // Update UI
                recordButton.classList.remove('bg-primary', 'hover:bg-primary/90');
                recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
                buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
                recordingIndicator.classList.add('hidden');
                recordingTimer.textContent = '00:00';

                updateStatus('Sending to AI for analysis...', 'processing');

                if (N8N_CONFIG.TEST_MODE) {
                    // Test mode simulation
                    console.log('TEST MODE: Simulating n8n response...');
                    await new Promise(resolve => setTimeout(resolve, 3000));

                    const response = {
                        success: true,
                        feedback: "**Test Mode Response**\n\nYour speaking test has been recorded successfully!\n\n**Duration:** " + duration + " seconds\n**Audio Size:** " + (audioBlob.size / 1024).toFixed(2) + " KB\n\n*This is a test response. Configure your n8n workflow and set TEST_MODE to false in n8n.config.js to get real AI feedback.*",
                        message: "Recording received successfully in test mode."
                    };

                    displayResults(response);
                    updateStatus('Test complete! (Using test mode)', 'success');
                    resetSession();
                } else {
                    // Send to n8n
                    console.log('Sending to n8n webhook');
                    const response = await n8nClient.sendAudio(audioBlob, {
                        duration: duration,
                        sessionId: sessionId,
                        userId: window.authService?.getUser()?.id || null
                    });

                    console.log('n8n Response:', response);
                    displayResults(response);
                    updateStatus('Analysis complete!', 'success');

                    // Check for exam completion
                    const examState = response.examState || {};
                    const nextPart = examState.nextPart || '';
                    const status = examState.status || '';

                    if (nextPart === 'FINISHED' || status === 'COMPLETED' || status === 'completed') {
                        examCompleted = true;
                        recordButton.disabled = true;
                        buttonText.innerHTML = '<i class="fas fa-check-circle mr-2"></i>Test Completed';
                        updateStatus('🎉 Test completed! Listen to the feedback, then page will refresh.', 'success');

                        const scheduleRefresh = () => {
                            updateStatus('🎉 Test completed! Refreshing in 3 seconds...', 'success');
                            setTimeout(() => window.location.reload(), 3000);
                        };

                        if (responseAudio && responseAudio.src && !responseAudio.classList.contains('hidden')) {
                            responseAudio.addEventListener('ended', scheduleRefresh, { once: true });
                            setTimeout(() => {
                                if (!responseAudio.ended) scheduleRefresh();
                            }, 60000);
                        } else {
                            scheduleRefresh();
                        }
                    }
                }

            } catch (error) {
                console.error('Error processing recording:', error);
                updateStatus(`Error: ${error.message || 'Please try again.'}`, 'error');

                recordButton.classList.remove('bg-primary', 'hover:bg-primary/90');
                recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
                buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
                recordingIndicator.classList.add('hidden');
                stopTimer();
            } finally {
                if (!examCompleted) {
                    recordButton.disabled = false;
                }
            }
        }
    }

    // ==========================================
    // DISPLAY RESULTS (Traditional mode)
    // ==========================================
    function displayResults(response) {
        console.log('=== DISPLAY RESULTS DEBUG ===');
        console.log('Full response:', JSON.stringify(response, null, 2));

        audioResponseSection.classList.remove('hidden');

        // Handle audio response
        if (response.audioUrl || response.audio_url || response.audioFile) {
            const audioUrl = response.audioUrl || response.audio_url || response.audioFile;
            responseAudio.src = audioUrl;
            responseAudio.classList.remove('hidden');
        } else if (response.audioBase64 || response.audio_base64) {
            const base64Audio = response.audioBase64 || response.audio_base64;
            const mimeType = response.mimeType || response.mime_type || 'audio/mpeg';
            const audioUrl = `data:${mimeType};base64,${base64Audio}`;
            responseAudio.src = audioUrl;
            responseAudio.classList.remove('hidden');
        } else {
            responseAudio.classList.add('hidden');
        }

        // Handle text feedback
        if (response.feedback || response.text || response.message) {
            const feedback = response.feedback || response.text || response.message;
            feedbackText.innerHTML = formatFeedback(feedback);
        } else {
            feedbackText.textContent = 'Analysis complete. Audio response available above.';
        }

        audioResponseSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function formatFeedback(text) {
        let formatted = text.replace(/\n/g, '<br>');
        formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        formatted = formatted.replace(/\*(.+?)\*/g, '<em>$1</em>');
        return formatted;
    }

    // ==========================================
    // CLEANUP
    // ==========================================
    window.addEventListener('beforeunload', () => {
        if (audioRecorder) {
            audioRecorder.cleanup();
        }
        if (realtimeClient && realtimeClient.getIsConnected()) {
            realtimeClient.disconnect();
        }
        stopTimer();
    });

    // ==========================================
    // INITIAL STATUS
    // ==========================================
    if (isRealtimeMode) {
        updateStatus('Click the button to start your real-time IELTS speaking test');
        buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
    } else {
        updateStatus('Click the button to start your IELTS speaking test');
    }
});
