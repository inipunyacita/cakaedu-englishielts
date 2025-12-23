// IELTS Speaking Test Application
document.addEventListener('DOMContentLoaded', () => {
    // 1. Generate a unique ID for this exam session
    // This creates a random string like "session_9b1deb4d"
    const sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
    console.log("Current Exam Session ID:", sessionId);
    // Initialize audio recorder
    const audioRecorder = new AudioRecorder();

    // Initialize n8n client - UPDATE THIS WITH YOUR n8n WEBHOOK URL
    const N8N_SPEAKING_WEBHOOK = N8N_CONFIG.WEBHOOKS.speaking || 'https://n8n.cakatech.cloud/webhook/ielts-speaking';
    const n8nClient = new N8nClient(N8N_SPEAKING_WEBHOOK);

    // DOM elements
    const recordButton = document.getElementById('recordButton');
    const buttonText = document.getElementById('buttonText');
    const recordingIndicator = document.getElementById('recordingIndicator');
    const recordingTimer = document.getElementById('recordingTimer');
    const statusMessage = document.getElementById('statusMessage');
    const audioResponseSection = document.getElementById('audioResponseSection');
    const responseAudio = document.getElementById('responseAudio');
    const feedbackText = document.getElementById('feedbackText');

    // Timer variables
    let timerInterval = null;
    let startTime = 0;

    // Update status message
    function updateStatus(message, type = 'info') {
        statusMessage.textContent = message;
        statusMessage.className = `text-center text-muted min-h-[24px] text-sm sm:text-base px-4 ${type === 'error' ? 'text-accent' :
            type === 'success' ? 'text-accent' :
                type === 'processing' ? 'text-primary' :
                    'text-muted'
            }`;
    }

    // Format time for timer display
    function formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    // Start recording timer
    function startTimer() {
        startTime = Date.now();
        timerInterval = setInterval(() => {
            const elapsed = Math.floor((Date.now() - startTime) / 1000);
            recordingTimer.textContent = formatTime(elapsed);
        }, 1000);
    }

    // Stop recording timer
    function stopTimer() {
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
        const duration = Math.floor((Date.now() - startTime) / 1000);
        return duration;
    }

    // Track if credits have been deducted for this session
    let creditsDeducted = false;

    // Handle record button click
    recordButton.addEventListener('click', async () => {
        if (!audioRecorder.getIsRecording()) {
            // Start recording - validate credits first
            try {
                // Check if creditsService is available (module loaded)
                if (window.creditsService && !creditsDeducted) {
                    const validation = await window.creditsService.validateForTest('speaking');

                    if (!validation.success) {
                        // Show appropriate modal based on error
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
                            return;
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
                            return;
                        }
                    }

                    // Deduct credits before starting
                    updateStatus('Validating credits...', 'processing');
                    const deductResult = await window.creditsService.deductCredits(1.5, 'speaking', sessionId);

                    if (!deductResult.success) {
                        updateStatus(`Error: ${deductResult.error}`, 'error');
                        return;
                    }

                    creditsDeducted = true;
                    console.log('Credits deducted:', deductResult);
                }

                await audioRecorder.start();

                // Update UI
                recordButton.classList.remove('bg-accent', 'hover:bg-accent/90');
                recordButton.classList.add('bg-primary', 'hover:bg-primary/90');
                buttonText.innerHTML = '<i class="fas fa-stop mr-2"></i>Stop Recording';
                recordingIndicator.classList.remove('hidden');
                audioResponseSection.classList.add('hidden');
                updateStatus('Recording your response...', 'info');

                // Start timer
                startTimer();

            } catch (error) {
                console.error('Error starting recording:', error);
                updateStatus('Failed to start recording. Please check microphone permission.', 'error');
            }
        } else {
            // Stop recording
            try {
                // Disable button during processing
                recordButton.disabled = true;
                updateStatus('Processing your recording...', 'processing');

                // Stop recording and get audio blob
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

                // Check if test mode is enabled
                if (N8N_CONFIG.TEST_MODE) {
                    console.log('TEST MODE: Simulating n8n response...');
                    // Simulate a delay
                    const simulationDelay = new Promise((resolve, reject) => {
                        setTimeout(() => {
                            resolve("Success!");
                        }, 3000);
                    })

                    simulationDelay.then((message) => {
                        console.log('Success:', message);
                    }).catch((error) => {
                        console.error(error);
                    });


                    // Create mock response
                    const response = {
                        success: true,
                        feedback: "**Test Mode Response**\n\nYour speaking test has been recorded successfully!\n\n**Duration:** " + duration + " seconds\n**Audio Size:** " + (audioBlob.size / 1024).toFixed(2) + " KB\n\n*This is a test response. Configure your n8n workflow and set TEST_MODE to false in n8n.config.js to get real AI feedback.*",
                        message: "Recording received successfully in test mode."
                    };

                    console.log('Test response:', response);
                    displayResults(response);
                    updateStatus('Test complete! (Using test mode)', 'success');
                } else {
                    // Send audio to n8n workflow
                    console.log('Sending to n8n webhook:', N8N_SPEAKING_WEBHOOK);
                    const response = await n8nClient.sendAudio(audioBlob, {
                        duration: duration,
                        sessionId: sessionId,
                        userId: window.authService?.getUser()?.id || null
                    });

                    // Alternative: Use base64 if your n8n workflow expects it
                    // const response = await n8nClient.sendAudioAsBase64(audioBlob, { duration });

                    console.log('n8n Response:', response);

                    // Display results
                    displayResults(response);

                    updateStatus('Analysis complete!', 'success');
                }

            } catch (error) {
                console.error('Error processing recording:', error);
                console.error('Error details:', {
                    message: error.message,
                    stack: error.stack
                });
                updateStatus(`Error: ${error.message || 'Please try again.'}`, 'error');

                // Reset UI on error
                recordButton.classList.remove('bg-primary', 'hover:bg-primary/90');
                recordButton.classList.add('bg-accent', 'hover:bg-accent/90');
                buttonText.innerHTML = '<i class="fas fa-microphone mr-2"></i>Start Speaking Test';
                recordingIndicator.classList.add('hidden');
                stopTimer();
            } finally {
                recordButton.disabled = false;
            }
        }
    });

    // Display AI feedback and audio response
    function displayResults(response) {
        console.log('=== DISPLAY RESULTS DEBUG ===');
        console.log('Full response:', JSON.stringify(response, null, 2));
        console.log('Has audioUrl?', !!(response.audioUrl || response.audio_url || response.audioFile));
        console.log('Has audioBase64?', !!(response.audioBase64 || response.audio_base64));
        console.log('Has feedback?', !!(response.feedback || response.text || response.message));
        console.log('audioResponseSection element:', audioResponseSection);

        // Show the response section
        audioResponseSection.classList.remove('hidden');
        console.log('✓ Removed hidden class from audioResponseSection');

        // Handle audio response
        if (response.audioUrl || response.audio_url || response.audioFile) {
            const audioUrl = response.audioUrl || response.audio_url || response.audioFile;
            responseAudio.src = audioUrl;
            responseAudio.classList.remove('hidden');
        } else if (response.audioBase64 || response.audio_base64) {
            // If audio is returned as base64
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

        // Scroll to results
        audioResponseSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Format feedback text (handle markdown-like formatting if needed)
    function formatFeedback(text) {
        // Convert newlines to <br>
        let formatted = text.replace(/\n/g, '<br>');

        // Convert **bold** to <strong>
        formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

        // Convert *italic* to <em>
        formatted = formatted.replace(/\*(.+?)\*/g, '<em>$1</em>');

        return formatted;
    }

    // Cleanup on page unload
    window.addEventListener('beforeunload', () => {
        audioRecorder.cleanup();
        stopTimer();
    });

    // Initial status
    updateStatus('Click the button to start your IELTS speaking test');
});
