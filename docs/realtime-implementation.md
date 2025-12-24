# IELTS Speaking Test: Real-Time API Documentation

A complete developer guide to understanding the architecture, data flow, and implementation of real-time voice AI.

---

## Table of Contents
1. [Architecture Overview](#1-architecture-overview)
2. [Key Technology Concepts](#2-key-technology-concepts)
3. [File Reference](#3-file-reference)
4. [Data Flow Diagrams](#4-data-flow-diagrams)
5. [How to Modify](#5-how-to-modify)
6. [Troubleshooting](#6-troubleshooting)

---

## 1. Architecture Overview

### Before: Click-Based Flow

```
User clicks Start → Records audio → Clicks Stop → 
Sends to n8n → Whisper transcribes → GPT responds → TTS generates audio →
User clicks Play → Listens → Repeat...
```

**Latency: 3-8 seconds per turn**

### After: Real-Time Flow

```
User clicks Start Test (once) →
WebRTC connection opens →
User speaks → AI responds instantly (auto-plays) →
Continuous conversation until exam ends
```

**Latency: <500ms**

---

## 2. Key Technology Concepts

### WebRTC (Web Real-Time Communication)

Enables peer-to-peer audio streaming directly in the browser.

```javascript
// Core WebRTC pattern
const peerConnection = new RTCPeerConnection();
const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
peerConnection.addTrack(stream.getAudioTracks()[0], stream);

peerConnection.ontrack = (event) => {
    audioElement.srcObject = event.streams[0]; // AI audio auto-plays
};
```

### OpenAI Realtime API

- Opens persistent WebRTC connection
- Streams audio both ways simultaneously
- Uses server-side VAD (Voice Activity Detection)
- Supports function calling mid-conversation

### Function Calling

AI can trigger functions via the data channel:

```javascript
// AI sends event → Frontend catches → Calls n8n → Returns result → AI continues
```

---

## 3. File Reference

### Configuration

| File | Purpose |
|------|---------|
| `src/config/n8n.config.js` | Mode toggle, endpoints, voice settings |

Key settings:
```javascript
REALTIME_MODE: true,  // Enable real-time (false = click-based)
REALTIME: {
    TOKEN_ENDPOINT: 'https://n8n.cakatech.cloud/webhook/realtime-token',
    UPDATE_EXAM_STATE_ENDPOINT: 'https://n8n.cakatech.cloud/webhook/update-exam-state',
    MODEL: 'gpt-4o-mini-realtime-preview-2024-12-17',
    VOICE: 'alloy', // Options: alloy, echo, shimmer, ash, ballad, coral, sage, verse
    TURN_DETECTION: 'server_vad',
    
    // Timeout settings
    USER_RESPONSE_TIMEOUT_MS: 7000,    // 7s - prompt if silent
    SESSION_WARNING_TIMEOUT_MS: 900000, // 15min - warn user
    SESSION_MAX_DURATION_MS: 1200000    // 20min - auto-end
}
```

### Core Files

| File | Purpose |
|------|---------|
| `src/js/realtimeClient.js` | WebRTC connection + function handling |
| `src/js/app.js` | UI logic, mode switching |
| `src/js/n8nClient.js` | Click-based mode (unchanged) |
| `src/js/audioRecorder.js` | Audio recording utilities |

### RealtimeClient Key Methods

```javascript
class RealtimeClient {
    connect()              // Establish WebRTC connection
    getEphemeralToken()    // Fetch token from n8n
    configureSession()     // Set voice, VAD, register tools
    sendSystemPrompt()     // Send IELTS examiner instructions
    handleFunctionCall()   // Catch AI function calls
    executeUpdateDatabase()// Call n8n webhook
    sendFunctionResult()   // Tell AI function completed
    disconnect()           // Clean up connection
}
```

### UI Files

| File | Purpose |
|------|---------|
| `src/speaking/index.html` | Speaking test page with status UI |
| `src/partials/audio-response.html` | Feedback display + transcript |

---

## 4. Data Flow Diagrams

### Token Generation
```
Frontend → GET /realtime-token → n8n → POST /v1/realtime/sessions → OpenAI
OpenAI → ephemeral token → n8n → { clientSecret: "..." } → Frontend
```

### WebRTC Connection
```
1. Frontend creates RTCPeerConnection
2. Gets microphone audio, adds track
3. Creates SDP offer, sends to OpenAI
4. OpenAI returns SDP answer
5. Connection established, audio flows both ways
```

### Function Call
```
1. User speaks → AI processes
2. AI sends function_call event via data channel
3. Frontend catches, calls n8n webhook
4. n8n updates Supabase
5. Frontend sends result to AI
6. AI continues conversation
```

---

## 5. How to Modify

### Change AI Voice
```javascript
// n8n.config.js
VOICE: 'shimmer', // Options: alloy, echo, shimmer, ash, ballad, coral, sage, verse
```

### Change Exam Instructions
```javascript
// realtimeClient.js - find IELTS_EXAMINER_PROMPT
const IELTS_EXAMINER_PROMPT = `Your custom instructions here...`;
```

### Add New Function
```javascript
// 1. Register in configureSession()
tools: [
    { name: 'update_database', ... },
    { name: 'your_new_function', description: '...', parameters: {...} }
]

// 2. Handle in handleFunctionCall()
if (name === 'your_new_function') {
    // Your logic here
}
```

### Switch Modes
```javascript
// n8n.config.js
REALTIME_MODE: true,  // Real-time WebRTC
REALTIME_MODE: false, // Click-based n8n
```

---

## 7. Mock Mode (Free Testing)

Mock Mode allows you to test the speaking test UI, database updates, and flow logic **without OpenAI API costs**.

### How to Enable Mock Mode

Open `src/config/n8n.config.js` and find the `MOCK_MODE` setting (around line 14):

```javascript
REALTIME: {
    // MOCK MODE - Set to true for free testing (uses browser TTS, no OpenAI API calls)
    MOCK_MODE: true,   // ← Change to TRUE for free testing
    
    // ... rest of config
}
```

### How to Switch Back to Real AI

```javascript
REALTIME: {
    MOCK_MODE: false,  // ← Change to FALSE for real OpenAI API
}
```

### Quick Reference

| Mode | MOCK_MODE Value | What Happens |
|------|-----------------|--------------|
| **Free Testing** | `true` | Uses browser TTS, no API costs, press Spacebar to advance |
| **Real AI** | `false` | Uses OpenAI Realtime API, costs money, real voice AI |

### Mock Mode Features

- ✅ **Browser TTS** - AI speaks using free browser speech synthesis
- ✅ **Full Test Flow** - Part 1 → Part 2 → Part 3 → Completion
- ✅ **Database Updates** - Still tests n8n + Supabase integration
- ✅ **No Credits Used** - Credit validation is skipped
- ⌨️ **Spacebar Control** - Press Spacebar to simulate user response

### Mock Mode Keyboard Controls

| Key | Action |
|-----|--------|
| **Spacebar** | Simulate user response → AI continues to next question |

### Files Involved in Mock Mode

| File | Purpose |
|------|---------|
| `src/config/n8n.config.js` | `MOCK_MODE` setting |
| `src/js/mockRealtimeClient.js` | Mock client with browser TTS |
| `src/js/app.js` | Conditional client selection + Spacebar handler |

---

## 6. Troubleshooting

| Error | Cause | Solution |
|-------|-------|----------|
| "Failed to get ephemeral token" | n8n not responding | Check n8n workflow is active |
| "WebRTC connection failed" | Network/firewall | Check WebRTC not blocked |
| Empty token response | n8n expression wrong | Fix Respond to Webhook node |
| No AI audio | Browser autoplay blocked | Trigger with user gesture |

---

## n8n Workflow Setup

### Token Generator Workflow
```
Webhook (GET) → HTTP Request (POST to OpenAI) → Respond to Webhook

HTTP Request body:
{
  "model": "gpt-4o-mini-realtime-preview-2024-12-17",
  "voice": "alloy"
}
```

### Database Listener Workflow
```
Webhook (POST) → Supabase Update (exam_states table)
```

---

## Cost Comparison

| Mode | Cost/Test | Latency | UX |
|------|-----------|---------|-----|
| Click-based | ~$0.10 | 3-8 sec | Manual |
| Real-time | ~$0.18 | <500ms | Seamless |
