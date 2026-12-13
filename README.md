# Gemini Log Analyzer

A lightweight full-stack tool for inspecting Docker container and Kubernetes/Minikube pod logs and generating AI-powered summaries, root-cause diagnoses, and fix suggestions using the Google Gemini API.

## Prerequisites

- **Node.js** 22+ (uses built-in `process.loadEnvFile`)
- **Docker** daemon (for Docker container logs)
- **Minikube / Kubernetes** with a configured `kubeconfig` (for pod logs)
- **Gemini API Key** from Google AI Studio

## Setup

### 1. Backend

```bash
cd backend
npm install
```

Update `backend/.env` with your Gemini API key:

```env
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
PORT=3000
```

Start the backend server:

```bash
npm run dev
```

### 2. Frontend

In a new terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite (typically `http://localhost:5173`). Vite proxies `/api` requests to `http://localhost:3000`.

## API Endpoints

- **Docker**
  - `GET /api/docker/containers` — List containers (`?all=false` for running only)
  - `GET /api/docker/containers/:id` — Inspect a container
  - `GET /api/docker/containers/:id/logs` — Fetch container logs (`?tail=200&timestamps=true`)
  - `POST /api/docker/containers/:id/analyze` — Analyze container logs with Gemini
- **Kubernetes / Minikube**
  - `GET /api/k8s/pods` — List pods (`?namespace=...` optional)
  - `GET /api/k8s/pods/:name` — Inspect a pod (`?namespace=default`)
  - `GET /api/k8s/pods/:name/logs` — Fetch pod logs (`?namespace=default&container=...&tail=200`)
  - `POST /api/k8s/pods/:name/analyze` — Analyze pod logs with Gemini


## Hackathon details

A HackDay Arranged by CNCF Peshawar x MLH and hosted at FAST NUCES Peshawar Campus.

My Team Members:

- Muhammad Ammar Zia
- Lariab Waheed
- Fizza
