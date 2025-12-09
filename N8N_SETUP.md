# IELTS Speaking Test - n8n Workflow Setup Guide

## Overview
This document explains how to set up the n8n workflow to handle audio from the IELTS Speaking Test website.

## Workflow Requirements

Your n8n workflow needs to:
1. Receive audio file from the website (via webhook)
2. Process the audio (transcription, analysis, etc.)
3. Generate AI feedback
4. Return audio response back to the website

## n8n Workflow Structure

### Method 1: Using FormData (Recommended)

```
1. Webhook Node (Trigger)
   - Method: POST
   - Path: /ielts-speaking
   - Response Mode: When Last Node Finishes
   - Accept binary files: YES

2. Process Audio
   - Use the binary data from webhook
   - Access file: {{$binary.audio}}

3. AI Processing (Example nodes you might use)
   - OpenAI Node (Whisper API for transcription)
   - ChatGPT Node (for feedback generation)
   - ElevenLabs Node (for text-to-speech response)

4. Return Response
   - Use "Respond to Webhook" node
   - Return JSON with audio URL or base64
```

### Method 2: Using Base64 JSON

If you prefer JSON with base64 audio, the website supports it. In your n8n workflow:

```
1. Webhook Node
   - Method: POST
   - Path: /ielts-speaking
   - Response Mode: When Last Node Finishes

2. Extract Data
   - Audio base64: {{$json.audio}}
   - MIME type: {{$json.mimeType}}
   - Timestamp: {{$json.timestamp}}

3. Convert base64 to binary if needed
   - Use Function node to decode

4. Process as above
```

## Example n8n Workflow Response Format

Your n8n workflow should return JSON in one of these formats:

### Option 1: Audio URL
```json
{
  "success": true,
  "audioUrl": "https://your-cdn.com/response-audio.mp3",
  "feedback": "Your pronunciation was clear. Grammar: 8/9, Fluency: 7/9, Pronunciation: 8/9",
  "score": {
    "grammar": 8,
    "fluency": 7,
    "pronunciation": 8
  }
}
```

### Option 2: Base64 Audio
```json
{
  "success": true,
  "audioBase64": "SGVsbG8gd29ybGQh...",
  "mimeType": "audio/mpeg",
  "feedback": "Good job! Your response was well-structured.",
  "transcription": "Hello, my name is John..."
}
```

## Sample n8n Workflow Nodes

### 1. Webhook (Trigger)
```
Name: Receive Audio
Method: POST
Path: ielts-speaking
Authentication: None (or add as needed)
Response: When Last Node Finishes
```

### 2. OpenAI Whisper (Transcription)
```
Name: Transcribe Audio
Operation: Transcribe
Binary Property: audio
Model: whisper-1
```

### 3. ChatGPT (Analysis)
```
Name: Analyze Speaking
Model: gpt-4
Prompt: "You are an IELTS examiner. Analyze this transcript and provide feedback on grammar, fluency, and pronunciation: {{$json.text}}"
```

### 4. ElevenLabs (Text-to-Speech)
```
Name: Generate Response Audio
Text: {{$json.feedback}}
Voice: Professional English
```

### 5. Respond to Webhook
```
Name: Send Response
Response Code: 200
Body:
{
  "success": true,
  "audioUrl": "{{$json.audioUrl}}",
  "feedback": "{{$json.analysis}}",
  "transcription": "{{$node["Transcribe Audio"].json.text}}"
}
```

## Configuration Steps

1. **Create n8n Workflow**
   - Go to your n8n instance
   - Create new workflow
   - Add the nodes as described above

2. **Get Webhook URL**
   - Click on Webhook node
   - Copy the "Production URL"
   - It looks like: `https://your-n8n.com/webhook/abc123`

3. **Update Website Config**
   - Open `src/config/n8n.config.js`
   - Replace the speaking webhook URL:
   ```javascript
   WEBHOOKS: {
       speaking: 'https://your-n8n.com/webhook/abc123'
   }
   ```

4. **Test the Workflow**
   - Activate your n8n workflow
   - Open the website
   - Click "Start Speaking Test"
   - Record a test message
   - Check n8n executions for any errors

## API Integration Examples

### OpenAI Whisper API (Direct)
If you want to call OpenAI directly from n8n:

```javascript
// HTTP Request Node
Method: POST
URL: https://api.openai.com/v1/audio/transcriptions
Headers:
  Authorization: Bearer YOUR_OPENAI_KEY
Body:
  FormData with 'file' field containing audio
  model: whisper-1
```

### Response Processing
Use Function node to format response:

```javascript
// Function Node
const transcription = items[0].json.text;
const feedback = items[0].json.analysis;

return [{
  json: {
    success: true,
    audioUrl: items[0].json.audioUrl,
    feedback: feedback,
    transcription: transcription,
    timestamp: new Date().toISOString()
  }
}];
```

## Troubleshooting

### Audio Not Received
- Check webhook is activated
- Verify URL in config matches n8n
- Check browser console for errors
- Ensure n8n accepts binary data

### Processing Timeout
- Increase TIMEOUT in n8n.config.js
- Add timeout handling in n8n workflow
- Consider async processing with status polling

### Audio Format Issues
- Website records in WebM format (or fallback)
- Convert if needed using FFmpeg node
- Most AI services accept WebM, MP3, WAV

## Testing

Test your workflow with:
```bash
curl -X POST \
  https://your-n8n.com/webhook/ielts-speaking \
  -F "audio=@test-audio.webm" \
  -F 'metadata={"duration":10,"testType":"ielts-speaking"}'
```

## Security Considerations

1. **Add Authentication**
   - Use API Key in headers
   - Add Basic Auth to webhook
   - Implement rate limiting

2. **File Size Limits**
   - Set max file size in n8n
   - Add validation in website

3. **CORS**
   - Configure CORS in n8n if needed
   - Whitelist your domain

## Need Help?

Check your n8n workflow execution logs for detailed error messages. The website console will also show any errors during the audio upload process.
