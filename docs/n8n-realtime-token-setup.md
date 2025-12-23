# n8n Webhook Setup for OpenAI Realtime Token

This guide explains how to create the n8n webhook that generates ephemeral tokens for the OpenAI Realtime API.

## Overview

The Realtime API requires an ephemeral token for WebRTC connections. This token:
- Is short-lived (expires in ~60 seconds)
- Keeps your OpenAI API key secure on the server
- Is safe to use in client-side JavaScript

## n8n Workflow Setup

### Step 1: Create New Workflow

1. Go to your n8n instance: `https://n8n.cakatech.cloud`
2. Create a new workflow
3. Name it: `Realtime Token Generator`

### Step 2: Add Webhook Node

1. Add a **Webhook** node
2. Configure it:
   - **HTTP Method**: GET
   - **Path**: `realtime-token`
   - **Response Mode**: Last Node

This creates the endpoint: `https://n8n.cakatech.cloud/webhook/realtime-token`

### Step 3: Add HTTP Request Node

1. Add an **HTTP Request** node after the Webhook
2. Configure it:

```
Method: POST
URL: https://api.openai.com/v1/realtime/sessions

Headers:
  Authorization: Bearer YOUR_OPENAI_API_KEY
  Content-Type: application/json

Body (JSON):
{
  "model": "gpt-4o-mini-realtime-preview-2024-12-17",
  "voice": "alloy"
}
```

### Step 4: Add Set Node (Extract Token)

1. Add a **Set** node after HTTP Request
2. Configure it to extract the token:

```javascript
// In Expression mode
{
  "client_secret": {{ $json.client_secret.value }}
}
```

### Step 5: Activate Workflow

1. Click "Active" toggle to enable the workflow
2. Note the webhook URL (should match `TOKEN_ENDPOINT` in n8n.config.js)

## Testing the Endpoint

```bash
curl -X GET "https://n8n.cakatech.cloud/webhook/realtime-token"
```

Expected response:
```json
{
  "client_secret": "ek_abc123..."
}
```

## Alternative: Use Credentials

Instead of hardcoding the API key, you can:
1. Go to n8n Settings → Credentials
2. Create new "OpenAI" credential
3. Use the credential in the HTTP Request node

## Security Notes

- The webhook is public, but only returns ephemeral tokens
- Ephemeral tokens expire quickly (~60 seconds)
- Consider adding authentication to the webhook for production:
  - Add a header check for your app's API key
  - Use n8n's built-in authentication options

## Workflow JSON (Import Ready)

```json
{
  "nodes": [
    {
      "parameters": {
        "httpMethod": "GET",
        "path": "realtime-token",
        "responseMode": "lastNode"
      },
      "name": "Webhook",
      "type": "n8n-nodes-base.webhook",
      "position": [250, 300]
    },
    {
      "parameters": {
        "url": "https://api.openai.com/v1/realtime/sessions",
        "sendHeaders": true,
        "headerParameters": {
          "parameters": [
            {
              "name": "Authorization",
              "value": "Bearer YOUR_OPENAI_API_KEY"
            },
            {
              "name": "Content-Type",
              "value": "application/json"
            }
          ]
        },
        "sendBody": true,
        "bodyParameters": {
          "parameters": [
            {
              "name": "model",
              "value": "gpt-4o-mini-realtime-preview-2024-12-17"
            },
            {
              "name": "voice", 
              "value": "alloy"
            }
          ]
        },
        "options": {}
      },
      "name": "Get Token",
      "type": "n8n-nodes-base.httpRequest",
      "position": [450, 300]
    },
    {
      "parameters": {
        "values": {
          "string": [
            {
              "name": "client_secret",
              "value": "={{ $json.client_secret.value }}"
            }
          ]
        },
        "options": {}
      },
      "name": "Format Response",
      "type": "n8n-nodes-base.set",
      "position": [650, 300]
    }
  ],
  "connections": {
    "Webhook": {
      "main": [[{"node": "Get Token", "type": "main", "index": 0}]]
    },
    "Get Token": {
      "main": [[{"node": "Format Response", "type": "main", "index": 0}]]
    }
  }
}
```

Replace `YOUR_OPENAI_API_KEY` with your actual OpenAI API key before importing.
