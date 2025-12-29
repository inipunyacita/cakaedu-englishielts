// Audio Recorder for IELTS Speaking Test
class AudioRecorder {
    // Maximum recording duration in milliseconds (3 minutes = 180,000ms)
    static MAX_RECORDING_DURATION_MS = 10000; // 3 minutes max per recording

    constructor() {
        this.mediaRecorder = null;
        this.audioChunks = [];
        this.stream = null;
        this.isRecording = false;
        this.maxDurationTimeout = null;
        this.onMaxDurationReached = null; // Callback when max duration is reached
    }

    /**
     * Initialize the audio recorder and request microphone permission
     * @returns {Promise<boolean>} - Returns true if initialization is successful
     */
    async initialize() {
        try {
            // Request microphone access
            this.stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    sampleRate: 44100
                }
            });

            // Create MediaRecorder instance with lower bitrate to reduce file size
            this.mediaRecorder = new MediaRecorder(this.stream, {
                mimeType: this.getSupportedMimeType(),
                audioBitsPerSecond: 64000 // 64kbps - good quality for speech while keeping file size small
            });

            // Handle data available event
            this.mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    this.audioChunks.push(event.data);
                }
            };

            return true;
        } catch (error) {
            console.error('Error initializing audio recorder:', error);
            alert('Unable to access microphone. Please grant microphone permission.');
            return false;
        }
    }

    /**
     * Get raw MediaStream for WebRTC usage
     * @returns {Promise<MediaStream>}
     */
    async getStream() {
        if (!this.stream) {
            await this.initialize();
        }
        return this.stream;
    }

    /**
     * Get supported MIME type for recording
     * @returns {string} - MIME type
     */
    getSupportedMimeType() {
        const types = [
            'audio/webm',
            'audio/webm;codecs=opus',
            'audio/ogg;codecs=opus',
            'audio/mp4'
        ];

        for (const type of types) {
            if (MediaRecorder.isTypeSupported(type)) {
                return type;
            }
        }

        return 'audio/webm'; // fallback
    }

    /**
     * Start recording audio
     * @param {Function} onMaxDuration - Optional callback when max duration is reached
     * @returns {Promise<void>}
     */
    async start(onMaxDuration = null) {
        if (!this.mediaRecorder) {
            const initialized = await this.initialize();
            if (!initialized) {
                throw new Error('Failed to initialize recorder');
            }
        }

        // Store callback for max duration
        this.onMaxDurationReached = onMaxDuration;

        // Clear previous chunks and timeout
        this.audioChunks = [];
        if (this.maxDurationTimeout) {
            clearTimeout(this.maxDurationTimeout);
        }

        // Start recording
        this.mediaRecorder.start();
        this.isRecording = true;
        console.log('Recording started... (max duration: 3 minutes)');

        // Set auto-stop timer for max duration
        this.maxDurationTimeout = setTimeout(() => {
            if (this.isRecording) {
                console.log('[AudioRecorder] Max recording duration reached (3 minutes). Auto-stopping...');
                // Notify via callback if provided
                if (this.onMaxDurationReached) {
                    this.onMaxDurationReached();
                }
            }
        }, AudioRecorder.MAX_RECORDING_DURATION_MS);
    }

    /**
     * Stop recording and return the audio blob
     * @returns {Promise<Blob>} - The recorded audio as a Blob
     */
    stop() {
        return new Promise((resolve, reject) => {
            if (!this.mediaRecorder || !this.isRecording) {
                reject(new Error('Recorder is not recording'));
                return;
            }

            // Clear the auto-stop timeout
            if (this.maxDurationTimeout) {
                clearTimeout(this.maxDurationTimeout);
                this.maxDurationTimeout = null;
            }

            this.mediaRecorder.onstop = () => {
                const audioBlob = new Blob(this.audioChunks, {
                    type: this.mediaRecorder.mimeType
                });
                this.isRecording = false;
                console.log('Recording stopped. Size:', audioBlob.size);
                resolve(audioBlob);
            };

            this.mediaRecorder.stop();
        });
    }

    /**
     * Stop all tracks and release resources
     */
    cleanup() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
        this.audioChunks = [];
        this.mediaRecorder = null;
        this.stream = null;
        this.isRecording = false;
    }

    /**
     * Get recording status
     * @returns {boolean}
     */
    getIsRecording() {
        return this.isRecording;
    }
}
