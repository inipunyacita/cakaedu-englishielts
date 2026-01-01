# IELTS Speaking Test - Evaluation Scoring Guide

## Overview

This document explains how the IELTS Speaking Test scores are calculated and displayed in the Evaluation Breakdown section.

---

## Score Types

### 1. Azure Speech Assessment (Pronunciation & Fluency)

Azure returns raw scores on a **0-100 scale**:

| Raw Score | Description |
|-----------|-------------|
| **Accuracy** | How correctly words are pronounced |
| **Fluency** | Speed, rhythm, and natural pauses |
| **Prosody** | Intonation, stress patterns, rhythm |

### 2. AI Agent Analysis (Grammar & Lexical)

GPT analyzes the transcript and returns IELTS band scores directly (0-9 scale):

| Score | Description |
|-------|-------------|
| **Grammar** | Sentence structure, tense usage, complexity |
| **Lexical** | Vocabulary range, collocations, idiomatic expressions |

---

## Band Score Conversion

Azure raw scores (0-100) are converted to IELTS bands (0-9) using:

```javascript
const toIELTSBand = (rawScore) => {
  return Math.round((rawScore / 100) * 9 * 2) / 2;
};
```

### Conversion Examples

| Raw Score | Calculation | IELTS Band |
|-----------|-------------|------------|
| 68 | (68÷100)×9 = 6.12 | **6.0** |
| 83 | (83÷100)×9 = 7.47 | **7.5** |
| 55 | (55÷100)×9 = 4.95 | **5.0** |
| 92 | (92÷100)×9 = 8.28 | **8.0** |

---

## Final Output Structure

```json
{
  "session_id": "session_xxxxx",
  "user_id": "uuid",
  "raw": {
    "accuracy": 68,
    "fluency": 83,
    "prosody": 68,
    "lexical": 5.5,
    "grammar": 6.0
  },
  "bands": {
    "pronunciation": 6.0,
    "fluency": 7.5,
    "lexical": 5.5,
    "grammar": 6.0,
    "overall": 6.25
  }
}
```

---

## Overall Score Calculation

```javascript
const overall = (pronunciation + fluency + grammar + lexical) / 4;
```

Example: `(6.0 + 7.5 + 6.0 + 5.5) / 4 = 6.25`

---

## n8n Workflow Flow

```
Webhook (audio + transcript)
    ↓
┌───┴───┐
↓       ↓
HTTP    AI Agent
(Azure) (GPT)
↓       ↓
Code    │
↓       ↓
└───┬───┘
    ↓
  Merge
    ↓
  Code (combine scores)
    ↓
  Supabase (store)
    ↓
  Respond to Webhook
```

---

## Frontend Display

Scores are displayed in `stats.html` with these element IDs:

| Score | Element ID | Progress Bar ID |
|-------|------------|-----------------|
| Fluency & Coherence | `fluencyScore` | `fluencyBar` |
| Lexical Resource | `lexicalScore` | `lexicalBar` |
| Grammar & Accuracy | `grammarScore` | `grammarBar` |
| Pronunciation | `pronunciationScore` | `pronunciationBar` |

Updated by `updateScoreDisplay()` in `app.js`.
