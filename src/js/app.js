// IELTS Speaking Test Application
// Supports both Realtime Mode (WebRTC) and Traditional Mode (n8n workflow)

document.addEventListener('DOMContentLoaded', () => {
    // ==========================================
    // SESSION MANAGEMENT
    // ==========================================
    let sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
    let recordedAudioBlobs = []; // Collect audio for Azure assessment
    let collectedTranscripts = []; // Collect user transcripts for grammar/lexical analysis


    // Function to reset the session for a new test
    async function resetSession() {
        sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
        creditsDeducted = false;
        recordedAudioBlobs = []; // Clear audio blobs for new test
        collectedTranscripts = []; // Clear transcripts for new test


        // Re-initialize auth to refresh the Supabase connection
        if (window.authService) {
            try {
                window.authService.initialized = false;
                await window.authService.initialize();

            } catch (e) {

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

                realtimeClient = new MockRealtimeClient(N8N_CONFIG.REALTIME);
            } else {

                realtimeClient = new RealtimeClient(N8N_CONFIG.REALTIME);
            }
            setupRealtimeEventHandlers();
        } else {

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
    const endTestButton = document.getElementById('endTestButton');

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
    let autoRecordCountdownTimer = null; // For 10-second auto-start countdown
    const AUTO_RECORD_DELAY = 3; // 10 seconds delay before auto-recording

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
                : '<i class="fas fa-microphone mr-2"></i>Start Recording';
        }
    }

    // Tab click handlers
    realtimeTab?.addEventListener('click', () => {
        if (currentMode !== 'realtime') {
            // Prevent switching if a session is active
            if (sessionActive) {
                updateStatus('Cannot switch modes while a test is in progress. Please end the current test first.', 'error');

                return;
            }

            updateTabUI('realtime');
            initializeClient('realtime');
            updateStatus('', 'info'); // Clear any previous status
            // Reset session and credits when switching modes
            resetSession();

        }
    });

    clickBasedTab?.addEventListener('click', () => {
        if (currentMode !== 'clickbased') {
            // Prevent switching if a session is active
            if (sessionActive) {
                updateStatus('Cannot switch modes while a test is in progress. Please end the current test first.', 'error');

                return;
            }

            updateTabUI('clickbased');
            initializeClient('clickbased');
            updateStatus('', 'info'); // Clear any previous status
            // Reset session and credits when switching modes
            resetSession();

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

            updateRealtimeUI('connected');
            updateStatus('Connected! Speak naturally with the examiner.', 'success');
        });

        realtimeClient.onDisconnected(() => {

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

            updateStatus(`Error: ${error.message}`, 'error');
            updateRealtimeUI('error');
        });

        realtimeClient.onSessionComplete(() => {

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

        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && realtimeClient?.isConnected && !e.target.matches('input, textarea')) {
                e.preventDefault();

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

            return;
        }

        if (window.creditsService && !creditsDeducted) {
            // Determine credit requirement based on mode
            const creditAmount = currentMode === 'realtime' ? 5 : 1.5;

            const validation = await window.creditsService.validateForTest('speaking', creditAmount);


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

            const deductResult = await window.creditsService.deductCredits(creditAmount, 'speaking', sessionId);

            if (!deductResult.success) {
                updateStatus(`Error: ${deductResult.error}`, 'error');
                throw new Error(deductResult.error);
            }

            creditsDeducted = true;

        }
    }

    // ==========================================
    // MAIN BUTTON HANDLER
    // ==========================================
    recordButton.addEventListener('click', async () => {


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

                } catch (e) {

                }

                // Validate and deduct credits first
                await validateAndDeductCredits();

                // Connect to realtime API
                const connected = await realtimeClient.connect();
                if (!connected) {
                    throw new Error('Failed to connect to realtime API');
                }

                // Send the IELTS examiner prompt
                realtimeClient.sendSystemPrompt(window.IELTS_EXAMINER_PROMPT);

                // Mark session as active to prevent mode switching
                sessionActive = true;


                recordButton.disabled = false;

            } catch (error) {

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

            // CACHE conversation history BEFORE disconnect (disconnect clears state)
            // Only include user messages, formatted as "Turn N: content"
            const cachedTranscript = realtimeClient?.conversationHistory?.length > 0
                ? encodeURIComponent(
                    realtimeClient.conversationHistory
                        .filter(t => t.role === 'user')
                        .map((t, i) => `Turn ${i}: ${t.content}`)
                        .join(' ||| ')
                )
                : null;




            // DISCONNECT from realtime session
            try {
                await realtimeClient.disconnect();
            } catch (e) {
                console.error('[App] Disconnect error:', e);
            }

            // Get auth token - use cached token from session start (priority 1)
            let authToken = window.cachedAuthToken;


            // Fallback: try getSession if no cached token
            if (!authToken) {
                try {
                    const session = await Promise.race([
                        window.supabase?.auth?.getSession?.(),
                        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500))
                    ]);
                    authToken = session?.data?.session?.access_token;

                } catch (e) {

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

                    }
                } catch (e) {

                }
            }

            updateRealtimeUI('disconnected');
            updateStatus('Saving progress...', 'processing');



            // Update database - ALWAYS try if we have sessionId
            if (cachedSessionId) {
                try {
                    const endpoint = 'https://n8n.cakatech.cloud/webhook/update-exam-state';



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
                            // Use CACHED transcript (captured before disconnect)
                            transcript: cachedTranscript
                        })
                    });


                } catch (e) {


                }
            } else {

            }

            // Wait a moment for database write to complete

            await new Promise(r => setTimeout(r, 1000));

            // Mark session as no longer active
            sessionActive = false;


            updateStatus('Session ended. Reloading page...', 'info');

            // Reset session (ignore errors, with timeout)
            try {
                const resetPromise = resetSession();
                await Promise.race([resetPromise, new Promise(r => setTimeout(r, 1000))]);
            } catch (e) {
                // Ignore reset errors
            }

            // Force reload page (hard refresh)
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


                await validateAndDeductCredits();

                // Define auto-stop callback for max duration
                const autoStopRecording = async () => {

                    updateStatus('Maximum recording time (3 min) reached. Processing...', 'processing');
                    // Trigger the stop recording flow by simulating button click
                    recordButton.click();
                };


                await audioRecorder.start(autoStopRecording);


                // Update UI
                recordButton.classList.remove('bg-accent', 'hover:bg-accent/90');
                recordButton.classList.add('bg-primary', 'hover:bg-primary/90');
                buttonText.innerHTML = '<i class="fas fa-stop mr-2"></i>Stop Recording (max 3 min)';
                recordingIndicator.classList.remove('hidden');
                audioResponseSection.classList.add('hidden');
                updateStatus('Recording your response... (max 3 minutes)', 'info');

                // Mark session as active to prevent mode switching
                sessionActive = true;

                // Show End Test button
                endTestButton?.classList.remove('hidden');

                startTimer();

            } catch (error) {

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
                recordedAudioBlobs.push(audioBlob); // Collect for Azure assessment
                const duration = stopTimer();

                // Update UI
                recordButton.classList.remove('bg-primary', 'hover:bg-primary/90');
                recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
                buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
                recordingIndicator.classList.add('hidden');
                recordingTimer.textContent = '00:00';

                updateStatus('Sending to AI for analysis...', 'processing');

                if (N8N_CONFIG.TEST_MODE) {
                    // Test mode simulation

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

                    const response = await n8nClient.sendAudio(audioBlob, {
                        duration: duration,
                        sessionId: sessionId,
                        userId: window.authService?.getUser()?.id || null
                    });


                    displayResults(response);

                    // Collect transcript for grammar/lexical analysis
                    // Debug: log what's in the response
                    console.log('[App] n8n response keys:', Object.keys(response));
                    console.log('[App] Looking for transcript in response:', {
                        transcription: response.transcription,
                        transcript: response.transcript,
                        userTranscript: response.userTranscript,
                        text: response.text
                    });

                    const userText = response.transcription || response.transcript || response.userTranscript || response.text;
                    if (userText) {
                        collectedTranscripts.push(userText);
                        console.log('[App] Collected transcript, total count:', collectedTranscripts.length);
                    } else {
                        console.log('[App] No transcript found in this response');
                    }

                    updateStatus('Analysis complete!', 'success');

                    // Check for exam completion
                    const examState = response.examState || {};
                    const nextPart = examState.nextPart || '';
                    const status = examState.status || '';
                    const isExamFinished = (nextPart === 'FINISHED' || status === 'COMPLETED' || status === 'completed');

                    // Setup auto-recording ONLY if exam is not finished
                    if (currentMode === 'clickbased' && !isExamFinished && sessionActive) {
                        setupAudioEndedListener();
                    }

                    if (isExamFinished) {
                        examCompleted = true;
                        sessionActive = false; // Mark session as no longer active

                        // IMPORTANT: Remove auto-recording listener to prevent countdown on final audio
                        responseAudio.removeEventListener('ended', handleAudioEnded);
                        clearAutoRecordCountdown(); // Clear any existing countdown

                        recordButton.disabled = true;
                        endTestButton?.classList.add('hidden'); // Hide End Test button
                        buttonText.innerHTML = '<i class="fas fa-check-circle mr-2"></i>Test Completed';
                        updateStatus('🎉 Test completed! Listen to the AI examiner feedback...', 'success');

                        // Function to run scoring and refresh AFTER audio ends
                        const runScoringAndRefresh = async () => {
                            updateStatus('🎉 Running pronunciation assessment...', 'success');

                            // Send audio to Azure for pronunciation assessment
                            try {
                                await sendForPronunciationAssessment();
                            } catch (e) {
                                console.error('[App] Azure assessment failed:', e);
                            }

                            updateStatus('🎉 Assessment complete! Refreshing in 3 seconds...', 'success');
                            setTimeout(() => window.location.reload(), 3000);
                        };

                        // Wait for AI audio to finish before scoring
                        if (responseAudio && responseAudio.src && !responseAudio.classList.contains('hidden')) {
                            responseAudio.addEventListener('ended', runScoringAndRefresh, { once: true });
                            // Fallback after 30 seconds if audio doesn't end
                            setTimeout(() => {
                                if (!responseAudio.ended) runScoringAndRefresh();
                            }, 30000);
                        } else {
                            // No audio, run scoring immediately
                            await runScoringAndRefresh();
                        }
                    }
                }

            } catch (error) {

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
    // END TEST BUTTON HANDLER (Click-based mode)
    // ==========================================
    endTestButton?.addEventListener('click', async () => {
        // Confirm before ending test early
        const endConfirm = await Swal.fire({
            title: 'End Test Early?',
            html: `
                <p class="mb-2">Are you sure you want to end the test now?</p>
                <ul class="text-left text-sm text-gray-600 mt-3">
                    <li>• Your progress will be saved up to this point</li>
                    <li>• You will receive feedback for completed parts only</li>
                    <li>• Credits already deducted will not be refunded</li>
                </ul>
            `,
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

        // Stop any ongoing recording
        if (audioRecorder?.getIsRecording()) {
            try {
                await audioRecorder.stop();
            } catch (e) {
                // Ignore stop errors
            }
        }

        // Clear any countdown
        clearAutoRecordCountdown();
        stopTimer();

        // Update UI
        recordButton.disabled = true;
        endTestButton.classList.add('hidden');
        buttonText.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Ending Test...';
        recordingIndicator.classList.add('hidden');
        updateStatus('Saving your progress...', 'processing');

        // Mark session as ended
        examCompleted = true;
        sessionActive = false;

        // Send audio for pronunciation assessment (if any recordings exist)
        if (recordedAudioBlobs.length > 0) {
            try {
                updateStatus('Running pronunciation assessment...', 'processing');
                await sendForPronunciationAssessment();
            } catch (e) {
                console.error('[App] Azure assessment failed on early end:', e);
            }
        }

        // Update database to mark session as ended early
        try {
            const authToken = window.cachedAuthToken ||
                (await window.supabase?.auth?.getSession?.())?.data?.session?.access_token;

            await fetch('https://n8n.cakatech.cloud/webhook/update-exam-state', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
                },
                body: JSON.stringify({
                    session_id: sessionId,
                    user_id: window.authService?.getUser()?.id || null,
                    current_part: 'FINISHED',
                    status: 'completed',
                    timestamp: new Date().toISOString()
                })
            });
        } catch (e) {
            // Continue even if update fails
        }

        // Show completion and reload
        buttonText.innerHTML = '<i class="fas fa-check-circle mr-2"></i>Test Ended';
        updateStatus('Test ended. The page will refresh shortly...', 'success');

        setTimeout(() => {
            window.location.reload();
        }, 2000);
    });

    // ==========================================
    // DISPLAY RESULTS (Traditional mode)
    // ==========================================
    function displayResults(response) {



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

        // One-time playback only - disable audio after it finishes playing
        const disableAfterPlay = () => {
            responseAudio.removeAttribute('controls');
            responseAudio.style.pointerEvents = 'none';
            responseAudio.style.opacity = '0.5';
            // Show "played" indicator
            const playedLabel = document.createElement('div');
            playedLabel.className = 'text-sm text-muted mt-1';
            playedLabel.innerHTML = '<i class="fas fa-check-circle text-green-500 mr-1"></i>Audio played';
            responseAudio.parentNode.insertBefore(playedLabel, responseAudio.nextSibling);
        };
        responseAudio.addEventListener('ended', disableAfterPlay, { once: true });

        // Handle text feedback
        if (response.feedback || response.text || response.message) {
            const feedback = response.feedback || response.text || response.message;
            feedbackText.innerHTML = formatFeedback(feedback);
        } else {
            feedbackText.textContent = 'Analysis complete. Audio response available above.';
        }

        audioResponseSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

        // NOTE: Auto-recording listener is now set up in handleTraditionalModeClick
        // after checking exam completion status
    }

    function formatFeedback(text) {
        let formatted = text.replace(/\n/g, '<br>');
        formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        formatted = formatted.replace(/\*(.+?)\*/g, '<em>$1</em>');
        return formatted;
    }

    // ==========================================
    // AUTO-RECORDING COUNTDOWN (Click-based mode)
    // ==========================================
    // Countdown overlay elements
    const countdownOverlay = document.getElementById('countdownOverlay');
    const countdownNumber = document.getElementById('countdownNumber');
    const skipCountdownBtn = document.getElementById('skipCountdownBtn');
    const cancelCountdownBtn = document.getElementById('cancelCountdownBtn');

    function showCountdownOverlay() {
        if (countdownOverlay) {
            countdownOverlay.style.display = 'flex';
            setTimeout(() => {
                countdownOverlay.classList.remove('opacity-0', 'pointer-events-none');
                countdownOverlay.classList.add('opacity-100');
            }, 10);
        }
    }

    function hideCountdownOverlay() {
        if (countdownOverlay) {
            countdownOverlay.classList.remove('opacity-100');
            countdownOverlay.classList.add('opacity-0', 'pointer-events-none');
            setTimeout(() => {
                countdownOverlay.style.display = 'none';
            }, 300);
        }
    }

    function clearAutoRecordCountdown() {
        if (autoRecordCountdownTimer) {
            clearInterval(autoRecordCountdownTimer);
            autoRecordCountdownTimer = null;
        }
        hideCountdownOverlay();
    }

    function startAutoRecordCountdown() {
        // Only for click-based mode and when exam is not completed
        if (currentMode !== 'clickbased' || examCompleted) {
            return;
        }

        // Clear any existing countdown
        clearAutoRecordCountdown();

        let countdown = AUTO_RECORD_DELAY;

        // Show the countdown overlay
        showCountdownOverlay();
        if (countdownNumber) {
            countdownNumber.textContent = countdown;
        }

        // Update status with initial countdown
        updateStatus(`🎤 Get ready! Recording starts in ${countdown} seconds...`, 'processing');

        // Update button to show countdown state
        buttonText.innerHTML = `<i class="fas fa-hourglass-half mr-2 animate-pulse"></i>Recording in ${countdown}s...`;
        recordButton.classList.remove('bg-accent', 'hover:bg-accent/90');
        recordButton.classList.add('bg-yellow-500', 'hover:bg-yellow-600');

        autoRecordCountdownTimer = setInterval(() => {
            countdown--;

            // Update the overlay countdown number
            if (countdownNumber) {
                countdownNumber.textContent = countdown;
                // Add scale animation effect on each tick
                countdownNumber.style.transform = 'scale(1.2)';
                setTimeout(() => {
                    countdownNumber.style.transform = 'scale(1)';
                }, 150);
            }

            if (countdown <= 0) {
                clearAutoRecordCountdown();

                // Reset button appearance before triggering click
                recordButton.classList.remove('bg-yellow-500', 'hover:bg-yellow-600');
                recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
                buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Recording';

                // Auto-start recording
                if (!audioRecorder.getIsRecording() && !examCompleted) {
                    updateStatus('🔴 Recording started automatically!', 'info');
                    recordButton.click();
                }
            } else {
                // Update countdown display
                updateStatus(`🎤 Get ready! Recording starts in ${countdown} seconds...`, 'processing');
                buttonText.innerHTML = `<i class="fas fa-hourglass-half mr-2 animate-pulse"></i>Recording in ${countdown}s...`;
            }
        }, 1000);
    }

    // Skip button - start recording immediately
    skipCountdownBtn?.addEventListener('click', () => {
        clearAutoRecordCountdown();

        // Reset button appearance
        recordButton.classList.remove('bg-yellow-500', 'hover:bg-yellow-600');
        recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
        buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Recording';

        // Start recording immediately
        if (!audioRecorder.getIsRecording() && !examCompleted) {
            updateStatus('🔴 Recording started!', 'info');
            recordButton.click();
        }
    });

    // Cancel button - cancel auto-recording
    cancelCountdownBtn?.addEventListener('click', () => {
        clearAutoRecordCountdown();

        // Reset button appearance
        recordButton.classList.remove('bg-yellow-500', 'hover:bg-yellow-600');
        recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
        buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Recording';

        updateStatus('Auto-recording cancelled. Click the button when you\'re ready.', 'info');
    });

    function setupAudioEndedListener() {
        // Remove any existing listener first
        responseAudio.removeEventListener('ended', handleAudioEnded);
        responseAudio.addEventListener('ended', handleAudioEnded);
    }

    function handleAudioEnded() {
        // Only start countdown if exam is not completed and we're in click-based mode
        if (!examCompleted && currentMode === 'clickbased' && sessionActive) {
            startAutoRecordCountdown();
        }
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
        clearAutoRecordCountdown();
    });

    // ==========================================
    // INITIAL STATUS
    // ==========================================
    if (currentMode === 'realtime') {
        updateStatus('Once you started the speaking test, you must to finish it!');
        buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
    } else {
        updateStatus('After starting the speaking test, you must to finished it');
    }

    // ==========================================
    // AUTO-LOAD EVALUATION DATA ON PAGE LOAD
    // ==========================================
    async function loadLatestEvaluationData() {
        // Wait for authService to be fully initialized
        const authService = window.authService;
        if (!authService) {
            console.log('[App] AuthService not available yet');
            return;
        }

        // If auth is not initialized yet, wait for it
        if (!authService.initialized) {
            console.log('[App] Waiting for auth initialization...');
            return; // Will be called again via authStateChanged event
        }

        // Check if user is authenticated
        const user = authService.getUser();
        if (!user) {
            console.log('[App] User not authenticated, skipping evaluation data load');
            return;
        }

        try {
            // Use testResultsService to get latest scored result
            const testResultsService = window.testResultsService;
            if (!testResultsService) {
                console.log('[App] TestResultsService not available');
                return;
            }

            const result = await testResultsService.getLatestResult();

            if (result?.success && result?.data) {
                // Update score display with latest results
                updateScoreDisplay(result.data);
                console.log('[App] Loaded latest evaluation data on page load');
            } else if (result?.noData) {
                // No data yet - this is normal for new users, don't log as error
                console.log('[App] No evaluation data available yet');
            } else if (result?.error) {
                console.log('[App] Could not load evaluation data:', result.error);
            }
        } catch (error) {
            console.log('[App] Could not load evaluation data:', error);
        }
    }

    // Load evaluation data when auth state changes (user logs in or auth initializes)
    window.addEventListener('authStateChanged', (event) => {
        // Check if user is actually logged in from the event
        if (event.detail?.user) {
            // Small delay to ensure all services are ready
            setTimeout(loadLatestEvaluationData, 300);
        }
    });

    // ==========================================
    // AZURE PRONUNCIATION ASSESSMENT
    // ==========================================
    async function sendForPronunciationAssessment() {
        if (recordedAudioBlobs.length === 0) {
            console.log('[App] No audio blobs to assess');
            return;
        }

        console.log('[App] Sending audio for pronunciation assessment...');

        // Combine all recorded blobs
        const combined = new Blob(recordedAudioBlobs, { type: 'audio/webm' });

        let base64 = null;

        // Try to convert to WAV with timeout
        try {
            console.log('[App] Converting audio to WAV 16kHz mono...');

            // Add timeout for conversion (15 seconds max)
            const conversionPromise = convertToWav16kMono(combined);
            const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Audio conversion timeout')), 15000)
            );

            const wavBlob = await Promise.race([conversionPromise, timeoutPromise]);
            console.log('[App] WAV blob created, converting to base64...');
            base64 = await blobToBase64(wavBlob);
            console.log('[App] Audio conversion successful, base64 length:', base64?.length || 0);
        } catch (conversionError) {
            console.warn('[App] Audio conversion failed:', conversionError.message);
            console.log('[App] Falling back to raw WebM audio...');

            // Fallback: send raw WebM audio as base64
            try {
                base64 = await blobToBase64(combined);
                console.log('[App] Using raw WebM audio');
            } catch (fallbackError) {
                console.error('[App] Failed to convert audio to base64:', fallbackError);
                // Continue without audio - still try to get transcript-based scoring
            }
        }

        // n8n workflow will fetch transcript from exam_states table directly
        // Frontend just sends audio and user_id
        console.log('[App] Preparing to send assessment. Audio available:', !!base64);

        // Only send if we have audio
        if (!base64) {
            console.log('[App] No audio available, skipping assessment (n8n will fetch transcript from DB)');
        }

        try {
            console.log('[App] Sending to speech-assessment webhook...');
            const response = await fetch('https://n8n.cakatech.cloud/webhook/speech-assessment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    session_id: sessionId,
                    user_id: window.authService?.getUser()?.id || null,
                    audio_base64: base64
                    // NOTE: transcript will be fetched by n8n from exam_states table
                })
            });
            console.log('[App] Webhook response status:', response.status);

            if (!response.ok) {
                throw new Error(`Assessment failed: ${response.status}`);
            }

            // Parse response and update score display
            try {
                const result = await response.json();
                updateScoreDisplay(result);
            } catch (e) {
                console.log('[App] Could not parse assessment response:', e);
            }

            console.log('[App] Pronunciation assessment complete');
        } catch (fetchError) {
            console.error('[App] Failed to send assessment:', fetchError);
        }

        recordedAudioBlobs = []; // Clear memory
        collectedTranscripts = []; // Clear transcripts
    }

    /**
     * Update the score display UI with assessment results
     */
    function updateScoreDisplay(scores) {
        const elements = {
            fluency: { score: 'fluencyScore', bar: 'fluencyBar' },
            lexical: { score: 'lexicalScore', bar: 'lexicalBar' },
            grammar: { score: 'grammarScore', bar: 'grammarBar' },
            pronunciation: { score: 'pronunciationScore', bar: 'pronunciationBar' }
        };

        const toPercent = (val) => ((val || 0) / 9 * 100).toFixed(0);

        Object.entries(elements).forEach(([key, ids]) => {
            const value = scores[`${key}_score`] || scores[key];
            const scoreEl = document.getElementById(ids.score);
            const barEl = document.getElementById(ids.bar);

            if (scoreEl && value !== undefined && value !== null) {
                scoreEl.textContent = Number(value).toFixed(1);
            }
            if (barEl && value !== undefined && value !== null) {
                barEl.style.width = `${toPercent(value)}%`;
            }
        });

        console.log('[App] Score display updated:', scores);
    }

    /**
     * Convert audio blob to WAV format (16kHz, mono, 16-bit PCM)
     * Required format for Azure Speech API
     */
    async function convertToWav16kMono(audioBlob) {
        // Create audio context with target sample rate
        const audioContext = new (window.AudioContext || window.webkitAudioContext)({
            sampleRate: 16000
        });

        // Decode the audio blob to audio buffer
        const arrayBuffer = await audioBlob.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

        // Convert to mono by averaging channels
        const numberOfChannels = audioBuffer.numberOfChannels;
        const length = audioBuffer.length;
        const sampleRate = 16000;

        // Create offline context for resampling if needed
        const offlineContext = new OfflineAudioContext(1, length * sampleRate / audioBuffer.sampleRate, sampleRate);
        const source = offlineContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(offlineContext.destination);
        source.start();

        const resampledBuffer = await offlineContext.startRendering();
        const samples = resampledBuffer.getChannelData(0);

        // Create WAV file
        const wavBuffer = createWavBuffer(samples, sampleRate);

        audioContext.close();

        return new Blob([wavBuffer], { type: 'audio/wav' });
    }

    /**
     * Create WAV file buffer from audio samples
     */
    function createWavBuffer(samples, sampleRate) {
        const numChannels = 1;
        const bitsPerSample = 16;
        const bytesPerSample = bitsPerSample / 8;
        const blockAlign = numChannels * bytesPerSample;
        const byteRate = sampleRate * blockAlign;
        const dataSize = samples.length * bytesPerSample;
        const headerSize = 44;
        const totalSize = headerSize + dataSize;

        const buffer = new ArrayBuffer(totalSize);
        const view = new DataView(buffer);

        // WAV header
        writeString(view, 0, 'RIFF');
        view.setUint32(4, totalSize - 8, true);
        writeString(view, 8, 'WAVE');
        writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true); // Subchunk1Size
        view.setUint16(20, 1, true);  // AudioFormat (PCM)
        view.setUint16(22, numChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, byteRate, true);
        view.setUint16(32, blockAlign, true);
        view.setUint16(34, bitsPerSample, true);
        writeString(view, 36, 'data');
        view.setUint32(40, dataSize, true);

        // Write audio samples as 16-bit PCM
        let offset = 44;
        for (let i = 0; i < samples.length; i++) {
            const sample = Math.max(-1, Math.min(1, samples[i]));
            const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
            view.setInt16(offset, intSample, true);
            offset += 2;
        }

        return buffer;
    }

    function writeString(view, offset, string) {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    }

    function blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result.split(',')[1]);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    // ==========================================
    // GET LATEST TEST RESULT BUTTON
    // ==========================================
    const getLatestResultBtn = document.getElementById('getLatestResultBtn');

    if (getLatestResultBtn) {
        getLatestResultBtn.addEventListener('click', async () => {
            // Check if user is authenticated
            const user = window.authService?.getUser();
            if (!user) {
                Swal.fire({
                    icon: 'warning',
                    title: 'Login Required',
                    text: 'Please login to view your test results.',
                    confirmButtonColor: '#F97316'
                });
                return;
            }

            // Set loading state
            const originalContent = getLatestResultBtn.innerHTML;
            getLatestResultBtn.disabled = true;
            getLatestResultBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Waiting for latest test data...';

            try {
                // Poll for results
                const result = await window.testResultsService.pollForResults((progress) => {
                    getLatestResultBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${progress.message}`;
                });

                if (result.success) {
                    // Update score display
                    updateScoreDisplay(result.data);

                    // Show success state briefly
                    getLatestResultBtn.innerHTML = '<i class="fas fa-check"></i> Scores Updated!';
                    getLatestResultBtn.classList.remove('bg-accent');
                    getLatestResultBtn.classList.add('bg-green-500');

                    setTimeout(() => {
                        getLatestResultBtn.innerHTML = originalContent;
                        getLatestResultBtn.classList.remove('bg-green-500');
                        getLatestResultBtn.classList.add('bg-accent');
                        getLatestResultBtn.disabled = false;
                    }, 2000);
                } else if (result.timeout) {
                    // Scoring still in progress
                    Swal.fire({
                        icon: 'info',
                        title: 'Scoring In Progress',
                        text: 'Your test is still being scored. Please wait a moment and try again.',
                        confirmButtonColor: '#F97316'
                    });
                    getLatestResultBtn.innerHTML = originalContent;
                    getLatestResultBtn.disabled = false;
                } else {
                    // No tests found
                    Swal.fire({
                        icon: 'info',
                        title: 'No Results Found',
                        text: 'No scored test results found. Complete a speaking test first.',
                        confirmButtonColor: '#F97316'
                    });
                    getLatestResultBtn.innerHTML = originalContent;
                    getLatestResultBtn.disabled = false;
                }
            } catch (error) {
                console.error('[App] Error fetching results:', error);
                Swal.fire({
                    icon: 'error',
                    title: 'Error',
                    text: 'Failed to fetch test results. Please try again.',
                    confirmButtonColor: '#F97316'
                });
                getLatestResultBtn.innerHTML = originalContent;
                getLatestResultBtn.disabled = false;
            }
        });
    }
});
