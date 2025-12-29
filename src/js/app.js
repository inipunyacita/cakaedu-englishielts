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
    // Current mode (can be switched via tabs)
    let currentMode = N8N_CONFIG.REALTIME_MODE ? 'realtime' : 'clickbased';
    let realtimeClient = null;
    let audioRecorder = null;
    let n8nClient = null;

    // Initialize client based on current mode
    function initializeClient(mode) {
        // Cleanup existing clients if any
        if (realtimeClient) {
            realtimeClient.disconnect?.();
            realtimeClient = null;
        }

        if (mode === 'realtime') {
            const isMockMode = N8N_CONFIG.REALTIME.MOCK_MODE === true;
            if (isMockMode) {
                console.log('[App] Initializing in MOCK MODE (free testing, no API calls)');
                realtimeClient = new MockRealtimeClient(N8N_CONFIG.REALTIME);
            } else {
                console.log('[App] Initializing in REALTIME MODE (OpenAI API)');
                realtimeClient = new RealtimeClient(N8N_CONFIG.REALTIME);
            }
            setupRealtimeEventHandlers();
        } else {
            console.log('[App] Initializing in CLICK-BASED MODE');
            if (!audioRecorder) {
                audioRecorder = new AudioRecorder();
            }
            if (!n8nClient) {
                const N8N_SPEAKING_WEBHOOK = N8N_CONFIG.WEBHOOKS.speaking || 'https://n8n.cakatech.cloud/webhook/ielts-speaking';
                n8nClient = new N8nClient(N8N_SPEAKING_WEBHOOK);
            }
        }
        currentMode = mode;
    }

    // Initial client setup
    initializeClient(currentMode);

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
    let sessionActive = false; // Tracks if a test session is in progress

    // ==========================================
    // MODE TAB SWITCHING
    // ==========================================
    const realtimeTab = document.getElementById('realtimeTab');
    const clickBasedTab = document.getElementById('clickBasedTab');
    const modeDescText = document.getElementById('modeDescText');

    const modeDescriptions = {
        realtime: 'Continuous AI conversation with instant responses',
        clickbased: 'Record your answer, then receive AI feedback'
    };

    function updateTabUI(selectedMode) {
        // Update tab visual state
        if (selectedMode === 'realtime') {
            realtimeTab?.classList.add('bg-white', 'text-primary', 'shadow-sm');
            realtimeTab?.classList.remove('text-muted');
            clickBasedTab?.classList.remove('bg-white', 'text-primary', 'shadow-sm');
            clickBasedTab?.classList.add('text-muted');
        } else {
            clickBasedTab?.classList.add('bg-white', 'text-primary', 'shadow-sm');
            clickBasedTab?.classList.remove('text-muted');
            realtimeTab?.classList.remove('bg-white', 'text-primary', 'shadow-sm');
            realtimeTab?.classList.add('text-muted');
        }

        // Update description
        if (modeDescText) {
            modeDescText.textContent = modeDescriptions[selectedMode];
        }

        // Update button text
        if (buttonText) {
            buttonText.innerHTML = selectedMode === 'realtime'
                ? '<i class="fas fa-microphone mr-2"></i>Start Speaking Test'
                : '<i class="fas fa-circle text-red-500 mr-2"></i>Start Recording';
        }
    }

    // Tab click handlers
    realtimeTab?.addEventListener('click', () => {
        if (currentMode !== 'realtime') {
            // Prevent switching if a session is active
            if (sessionActive) {
                updateStatus('Cannot switch modes while a test is in progress. Please end the current test first.', 'error');
                console.log('[App] Mode switch blocked - session active');
                return;
            }
            console.log('[App] Switching to Real-Time AI mode');
            updateTabUI('realtime');
            initializeClient('realtime');
            updateStatus('', 'info'); // Clear any previous status
            // Reset session and credits when switching modes
            resetSession();
            console.log('[App] Session reset for mode switch');
        }
    });

    clickBasedTab?.addEventListener('click', () => {
        if (currentMode !== 'clickbased') {
            // Prevent switching if a session is active
            if (sessionActive) {
                updateStatus('Cannot switch modes while a test is in progress. Please end the current test first.', 'error');
                console.log('[App] Mode switch blocked - session active');
                return;
            }
            console.log('[App] Switching to Click-Based mode');
            updateTabUI('clickbased');
            initializeClient('clickbased');
            updateStatus('', 'info'); // Clear any previous status
            // Reset session and credits when switching modes
            resetSession();
            console.log('[App] Session reset for mode switch');
        }
    });

    // Set initial tab state
    updateTabUI(currentMode);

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
            // Only show session ended message if we're in realtime mode
            if (currentMode === 'realtime') {
                updateStatus('Session ended.', 'info');
            }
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
            // Auto-reload page after exam completion
            setTimeout(() => {
                window.location.reload();
            }, 2000); // 2 second delay to show completion message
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

        // Mark session as no longer active
        sessionActive = false;
        console.log('[App] Session no longer active (exam complete)');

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
    // MOCK MODE KEYBOARD SHORTCUT
    // ==========================================
    if (N8N_CONFIG.REALTIME?.MOCK_MODE === true) {
        console.log('[App] Mock Mode: Press SPACEBAR to simulate user response');
        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && realtimeClient?.isConnected && !e.target.matches('input, textarea')) {
                e.preventDefault();
                console.log('[MockMode] Simulating user response...');
                realtimeClient.simulateUserResponse?.();
            }
        });
    }

    // ==========================================
    // CREDIT VALIDATION (Shared between modes)
    // ==========================================
    async function validateAndDeductCredits() {
        // Skip credit validation in mock mode
        if (N8N_CONFIG.REALTIME?.MOCK_MODE === true) {
            console.log('[MockMode] Skipping credit validation');
            return;
        }

        if (window.creditsService && !creditsDeducted) {
            // Determine credit requirement based on mode
            const creditAmount = currentMode === 'realtime' ? 5 : 1.5;
            console.log(`[Credits] Validating ${creditAmount} credits for ${currentMode} mode`);
            const validation = await window.creditsService.validateForTest('speaking', creditAmount);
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

            // Deduct credits - use same amount as validated above
            updateStatus('Deducting credits...', 'processing');
            console.log(`[Credits] Deducting ${creditAmount} credits for ${currentMode} mode`);
            const deductResult = await window.creditsService.deductCredits(creditAmount, 'speaking', sessionId);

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
        console.log('Button clicked! Mode:', currentMode);

        if (currentMode === 'realtime') {
            // Realtime mode handling
            await handleRealtimeModeClick();
        } else {
            // Click-based/Traditional mode handling
            await handleTraditionalModeClick();
        }
    });

    // ==========================================
    // REALTIME MODE CLICK HANDLER
    // ==========================================
    async function handleRealtimeModeClick() {
        if (!realtimeClient.getIsConnected()) {
            // Confirm before starting test
            const startConfirm = await Swal.fire({
                title: 'Start Speaking Test?',
                html: `
                    <p class="mb-2">You are about to begin the IELTS Speaking Test.</p>
                    <ul class="text-left text-sm text-gray-600 mt-3">
                        <li>• This will deduct <strong>1 credit</strong> from your account</li>
                        <li>• The test takes approximately <strong>11-14 minutes</strong></li>
                        <li>• Ensure your <strong>microphone is working</strong></li>
                        <li>• Find a <strong>quiet environment</strong></li>
                    </ul>
                `,
                icon: 'info',
                showCancelButton: true,
                confirmButtonColor: '#F97316',
                cancelButtonColor: '#6B7280',
                confirmButtonText: 'Start Test',
                cancelButtonText: 'Cancel'
            });

            if (!startConfirm.isConfirmed) {
                return; // User cancelled
            }

            // Start realtime session
            try {
                recordButton.disabled = true;
                updateStatus('Connecting to AI examiner...', 'processing');

                // Cache auth token NOW (before connection, while everything is stable)
                try {
                    const session = await window.supabase?.auth?.getSession?.();
                    window.cachedAuthToken = session?.data?.session?.access_token;
                    console.log('[App] Cached auth token at start:', !!window.cachedAuthToken);
                } catch (e) {
                    console.warn('[App] Failed to cache auth token at start:', e);
                }

                // Validate and deduct credits first
                await validateAndDeductCredits();

                // Connect to realtime API
                const connected = await realtimeClient.connect();
                if (!connected) {
                    throw new Error('Failed to connect to realtime API');
                }

                // Send the IELTS examiner prompt
                realtimeClient.sendSystemPrompt(IELTS_EXAMINER_PROMPT);

                // Mark session as active to prevent mode switching
                sessionActive = true;
                console.log('[App] Session now active');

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
            // Confirm before ending test
            const endConfirm = await Swal.fire({
                title: 'End Speaking Test?',
                text: 'Are you sure you want to end the test early? Your progress will be saved.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#EF4444',
                cancelButtonColor: '#6B7280',
                confirmButtonText: 'Yes, End Test',
                cancelButtonText: 'Continue Test'
            });

            if (!endConfirm.isConfirmed) {
                return; // User cancelled
            }

            // End realtime session - STOP AI IMMEDIATELY
            recordButton.disabled = true;
            updateStatus('Ending session...', 'processing');

            // CACHE session info immediately
            const cachedSessionId = realtimeClient?.sessionId;
            const cachedTurnCount = realtimeClient?.turnCounter || 1;
            console.log('[App] Cached session ID:', cachedSessionId);
            console.log('[App] Cached turn count:', cachedTurnCount);

            // DISCONNECT IMMEDIATELY - don't wait for anything
            realtimeClient.disconnect().catch(e => console.warn('Disconnect error:', e));

            // Get auth token - use cached token from session start (priority 1)
            let authToken = window.cachedAuthToken;
            console.log('[App] Using cached auth token from start:', !!authToken);

            // Fallback: try getSession if no cached token
            if (!authToken) {
                try {
                    const session = await Promise.race([
                        window.supabase?.auth?.getSession?.(),
                        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500))
                    ]);
                    authToken = session?.data?.session?.access_token;
                    console.log('[App] Got auth token from getSession:', !!authToken);
                } catch (e) {
                    console.warn('[App] getSession failed:', e.message);
                }
            }

            // Fallback 2: try localStorage directly
            if (!authToken) {
                try {
                    const supabaseUrl = 'https://pdmgqwsprnymhjqxfqxc.supabase.co';
                    const storageKey = `sb-${supabaseUrl.split('//')[1].split('.')[0]}-auth-token`;
                    const stored = localStorage.getItem(storageKey);
                    if (stored) {
                        const parsed = JSON.parse(stored);
                        authToken = parsed?.access_token;
                        console.log('[App] Got auth token from localStorage:', !!authToken);
                    }
                } catch (e) {
                    console.warn('[App] localStorage fallback failed:', e);
                }
            }

            updateRealtimeUI('disconnected');
            updateStatus('Saving progress...', 'processing');

            console.log('[App] Auth check - token:', !!authToken, 'sessionId:', !!cachedSessionId);

            // Update database - ALWAYS try if we have sessionId
            if (cachedSessionId) {
                try {
                    const endpoint = 'https://n8n.cakatech.cloud/webhook/update-exam-state';

                    console.log('[App] Sending database update...');

                    const response = await fetch(endpoint, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
                        },
                        body: JSON.stringify({
                            session_id: cachedSessionId,
                            user_id: window.authService?.getUser()?.id || null,
                            turn_count: cachedTurnCount,
                            current_part: 'FINISHED',
                            status: 'completed',
                            timestamp: new Date().toISOString(),
                            // Include transcript from conversation history (user messages only, Turn X: format)
                            // Use ||| separator instead of newlines to avoid n8n/PostgreSQL issues
                            transcript: realtimeClient?.conversationHistory?.length > 0
                                ? realtimeClient.conversationHistory
                                    .filter(t => t.role === 'user')
                                    .map((t, i) => `Turn ${i}: ${t.content}`)
                                    .join(' ||| ')
                                : null
                        })
                    });

                    console.log('[App] Database update response:', response.status);
                } catch (e) {
                    console.warn('[App] Database update error:', e.message);
                }
            } else {
                console.warn('[App] No session ID available');
            }

            // Wait a moment for database write to complete
            console.log('[App] Waiting for database write to commit...');
            await new Promise(r => setTimeout(r, 1000));

            // Mark session as no longer active
            sessionActive = false;
            console.log('[App] Session no longer active (manual end)');

            updateStatus('Session ended. Reloading page...', 'info');

            // Reset session (ignore errors, with timeout)
            try {
                const resetPromise = resetSession();
                await Promise.race([resetPromise, new Promise(r => setTimeout(r, 1000))]);
            } catch (e) {
                console.warn('Reset session error:', e);
            }

            // Force reload page (hard refresh)
            console.log('[App] Forcing page reload...');
            window.location.href = window.location.href;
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

                // Define auto-stop callback for max duration
                const autoStopRecording = async () => {
                    console.log('[App] Auto-stopping recording due to max duration...');
                    updateStatus('Maximum recording time (3 min) reached. Processing...', 'processing');
                    // Trigger the stop recording flow by simulating button click
                    recordButton.click();
                };

                console.log('Starting audio recorder...');
                await audioRecorder.start(autoStopRecording);
                console.log('Audio recorder started successfully');

                // Update UI
                recordButton.classList.remove('bg-accent', 'hover:bg-accent/90');
                recordButton.classList.add('bg-primary', 'hover:bg-primary/90');
                buttonText.innerHTML = '<i class="fas fa-stop mr-2"></i>Stop Recording (max 3 min)';
                recordingIndicator.classList.remove('hidden');
                audioResponseSection.classList.add('hidden');
                updateStatus('Recording your response... (max 3 minutes)', 'info');

                // Mark session as active to prevent mode switching
                sessionActive = true;
                console.log('[App] Session now active (click-based)');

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
                        sessionActive = false; // Mark session as no longer active
                        console.log('[App] Session no longer active (click-based complete)');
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
    if (currentMode === 'realtime') {
        updateStatus('Click the button to start your real-time IELTS speaking test');
        buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
    } else {
        updateStatus('Click the button to start your IELTS speaking test');
    }
});
