# Frontend & Deployment Guide — Gemini Log Analyzer

**Owner:** Fizza Asghar (Frontend & Deployment Lead)  
**Team:** Muhammad Ammar Zia (Backend/Tech Lead), Laraib (Gemini/AI), Saif (Platform/Gestures), Fizza Asghar (Frontend/Deployment)

---

## 🚀 Overview of Completed Implementation

All 11 user-facing specifications (F1 – F11) plus the 12-slide template have been constructed, modularized, and verified with zero build errors:

### ✅ Implemented Features

1. **F1 — React Application Shell**
   - High-contrast developer theme (`#0a0d14`, `#121824`, `#182032`).
   - Large, accessible typography (24px+ headlines).
   - Sticky navigation header with status indicators.

2. **F2 — AI Analysis Result Card**
   - Severity badges (CRITICAL, HIGH, MEDIUM, LOW).
   - Clear plain-language root cause explanation.
   - Dynamic confidence progress meter.
   - One-line actionable fix highlight.

3. **F3 — Detailed Evidence View**
   - Terminal-style raw log viewer with color-coded levels (`FATAL`, `ERROR`, `WARN`, `INFO`).
   - Highlighted root cause log line (`ROOT CAUSE LINE` badge).
   - Kubernetes cluster events stream.
   - Tab switching via gesture (`VICTORY` / `Tab`).

4. **F4 — Low Confidence and Security Warnings**
   - Dedicated "Not sure. Here is what I would check next" screen when confidence < 70%.
   - Missing info list and diagnostic next checks.
   - Prompt-injection quarantine warning with intercepted adversarial signature display.

5. **F5 — Action Confirmation Overlay**
   - Displays exact `kubectl rollout restart` command.
   - Server-provided dry-run preview diff.
   - Mandatory **15-second safety countdown lock** before execution unlocks.
   - Explicit confirmation only (zero automatic execution).

6. **F6 & F7 — Gesture Interaction UI & Webcam Interface**
   - MediaPipe gesture feed box with live hand landmark overlay simulation.
   - Hold-progress circular ring indicator.
   - 8 supported gestures with keyboard accessibility fallbacks:
     - `OPEN_PALM` (`Escape`) — Reset
     - `THUMBS_UP` (`Enter`) — Confirm
     - `THUMBS_DOWN` (`Backspace`) — Dismiss
     - `POINTING_INDEX` (`Space`) — Select
     - `VICTORY` (`Tab`) — Switch Evidence
     - `PINCH` (`E`) — Expand Details
     - `SWIPE_LEFT` / `SWIPE_RIGHT` (`ArrowLeft` / `ArrowRight`) — Navigate Pods
   - Demo simulation bar to easily trigger gestures during the presentation without webcam glitches.

7. **F8 — Resource Selection**
   - Namespace selector pills (`production`, `default`, `database`, `kube-system`).
   - Pod selection cards limited to 3–4 items per screen for gesture ergonomics.
   - Pointing cursor highlight.

8. **F9 — Spoken Results**
   - Native Web Speech API integration (`useSpeech.js`).
   - Reads the headline and recommended fix aloud with natural voice synthesis.

9. **F10 — Audit Log Viewer**
   - Table displaying immutable audit trail logs, actions, timestamps, and dry-run verifications.

10. **F11 — Landing Page & Deployment**
    - High-conversion public landing portal with hero section, video placeholder, architecture highlights, and team bio.
    - Cloud deployment ready for Vercel/Netlify (`npm run build` generated `dist/`).

11. **Presentation Template & 12-Slide Deck**
    - Built-in slide presentation viewer.
    - Full slide template with pre-filled content for Fizza's slides (Slide 1, Slide 3, Slide 9) and placeholder contracts for teammates' slides.

---

## 🛠️ How to Run Locally

```bash
cd "frontend"
npm run dev
```

Visit `http://localhost:5173` to test the application!
