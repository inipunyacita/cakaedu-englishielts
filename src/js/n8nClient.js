// n8n Workflow Integration Client
class N8nClient {
    constructor(webhookUrl) {
        this.webhookUrl = webhookUrl;
    }

    /**
     * Send a message to the n8n workflow
     * @param {string} message - The user's message
     * @param {object} additionalData - Any additional data to send
     * @returns {Promise<object>} - The response from n8n
     */
    async sendMessage(message, additionalData = {}) {
        try {
            const response = await fetch(this.webhookUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    message: message,
                    timestamp: new Date().toISOString(),
                    ...additionalData
                })
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data = await response.json();
            return data;
        } catch (error) {
            console.error('Error calling n8n webhook:', error);
            throw error;
        }
    }

    /**
     * Send a GET request to n8n workflow
     * @param {object} params - Query parameters
     * @returns {Promise<object>} - The response from n8n
     */
    async getData(params = {}) {
        try {
            const queryString = new URLSearchParams(params).toString();
            const url = `${this.webhookUrl}?${queryString}`;

            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                }
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data = await response.json();
            return data;
        } catch (error) {
            console.error('Error calling n8n webhook:', error);
            throw error;
        }
    }

    /**
     * Send audio file to n8n workflow for IELTS speaking test
     * @param {Blob} audioBlob - The recorded audio file
     * @param {object} metadata - Additional metadata (e.g., duration, timestamp)
     * @returns {Promise<object>} - The response from n8n including audio URL
     */
    async sendAudio(audioBlob, metadata = {}) {
        try {
            console.log('Sending audio to n8n...');

            const formData = new FormData();
            const audioFile = new File([audioBlob], 'speaking-test.webm', { type: audioBlob.type });
            formData.append('audio', audioFile);

            // Add metadata if needed
            formData.append('metadata', JSON.stringify({
                timestamp: new Date().toISOString(),
                // Extract sessionId from the metadata object we passed in Step 1
                sessionId: metadata.sessionId,
                // Extract userId from the metadata object we passed in Step 1
                userId: metadata.userId,
                ...metadata
            }));

            const response = await fetch(this.webhookUrl, {
                method: 'POST',
                body: formData
            });

            console.log(metadata)

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            // --- NEW LOGIC TO HANDLE AUDIO RESPONSE ---
            const contentType = response.headers.get('content-type');

            // If n8n sends back an audio file (Binary)
            if (contentType && contentType.includes('audio')) {
                console.log('Received audio response from n8n');
                const responseBlob = await response.blob();
                // Create a URL for the audio and return it so your app can play it
                const audioUrl = URL.createObjectURL(responseBlob);
                return { success: true, audioUrl: audioUrl, type: 'audio' };
            }

            // If n8n sends back JSON (Text)
            else if (contentType && contentType.includes('application/json')) {
                return await response.json();
            }

            return { success: false, message: "Unknown response format" };

        } catch (error) {
            console.error('Error sending audio to n8n:', error);
            throw error;
        }
    }

    /**
     * Alternative method: Send audio as base64 encoded string
     * Use this if your n8n workflow expects JSON with base64 audio
     * @param {Blob} audioBlob - The recorded audio file
     * @param {object} metadata - Additional metadata
     * @returns {Promise<object>} - The response from n8n
     */
    async sendAudioAsBase64(audioBlob, metadata = {}) {
        try {
            // Convert blob to base64
            const base64Audio = await this.blobToBase64(audioBlob);

            const response = await fetch(this.webhookUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    audio: base64Audio,
                    mimeType: audioBlob.type,
                    timestamp: new Date().toISOString(),
                    testType: 'ielts-speaking',
                    ...metadata
                })
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data = await response.json();
            return data;
        } catch (error) {
            console.error('Error sending base64 audio to n8n:', error);
            throw error;
        }
    }

    /**
     * Helper method to convert Blob to base64
     * @param {Blob} blob - The blob to convert
     * @returns {Promise<string>} - Base64 encoded string
     */
    blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                // Remove data:audio/webm;base64, prefix
                const base64 = reader.result.split(',')[1];
                resolve(base64);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }
}
