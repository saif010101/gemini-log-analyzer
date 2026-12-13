import express from 'express';
import Docker from 'dockerode';
import * as k8s from '@kubernetes/client-node';
import { GoogleGenAI } from '@google/genai';

try {
  process.loadEnvFile('.env');
} catch (err) {
  if (err.code !== 'ENOENT') {
    throw err;
  }
}

const app = express();
const PORT = process.env.PORT || 3000;
const docker = new Docker();
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

function getK8sClient() {
  const kc = new k8s.KubeConfig();
  kc.loadFromDefault();
  return kc.makeApiClient(k8s.CoreV1Api);
}

function isNotFoundError(err) {
  return err?.statusCode === 404 || err?.code === 404 || err?.body?.code === 404;
}

async function analyzeLogsWithGemini({ logs, model, customPrompt, targetLabel }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY environment variable is not set');
    err.statusCode = 500;
    throw err;
  }

  if (!logs || !logs.trim()) {
    const err = new Error('No logs available to analyze');
    err.statusCode = 400;
    throw err;
  }

  const ai = new GoogleGenAI({ apiKey });
  const usedModel = model || GEMINI_MODEL;
  const instruction =
    customPrompt ||
    `Analyze the following ${targetLabel} logs. Provide a concise summary of health, highlight any errors or warnings, identify probable root causes, and suggest actionable fixes.`;

  const response = await ai.models.generateContent({
    model: usedModel,
    contents: `${instruction}\n\n---\n${logs}`,
  });

  return { model: usedModel, analysis: response.text };
}

function demuxDockerLogs(raw) {
  if (!Buffer.isBuffer(raw)) {
    return String(raw ?? '');
  }

  const chunks = [];
  let offset = 0;

  while (offset + 8 <= raw.length) {
    const streamType = raw[offset];
    const zeroBytes = raw[offset + 1] === 0 && raw[offset + 2] === 0 && raw[offset + 3] === 0;
    const payloadSize = raw.readUInt32BE(offset + 4);

    if ((streamType !== 1 && streamType !== 2) || !zeroBytes || offset + 8 + payloadSize > raw.length) {
      return raw.toString('utf8');
    }

    chunks.push(raw.subarray(offset + 8, offset + 8 + payloadSize));
    offset += 8 + payloadSize;
  }

  if (offset !== raw.length) {
    return raw.toString('utf8');
  }

  return Buffer.concat(chunks).toString('utf8');
}

async function fetchContainerLogs(id, { tail = 200, timestamps = true, since } = {}) {
  const container = docker.getContainer(id);
  const options = {
    stdout: true,
    stderr: true,
    follow: false,
    timestamps,
    tail: tail === 'all' ? 'all' : Number(tail) || 200,
  };

  if (since !== undefined) {
    options.since = Number(since);
  }

  const raw = await container.logs(options);
  return demuxDockerLogs(raw);
}

// Middleware to parse JSON request bodies
app.use(express.json());

// Basic health route
app.get('/', (req, res) => {
  res.json({ message: 'Hello from Express!' });
});

// Example route demonstrating request handling
app.get('/api/ping', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// List all Docker containers
app.get('/api/docker/containers', async (req, res) => {
  try {
    const includeAll = req.query.all !== 'false';
    const containers = await docker.listContainers({ all: includeAll });

    const formatted = containers.map((c) => ({
      id: c.Id,
      names: c.Names?.map((n) => n.replace(/^\//, '')) || [],
      image: c.Image,
      imageId: c.ImageID,
      state: c.State,
      status: c.Status,
      created: c.Created,
      ports: c.Ports || [],
      labels: c.Labels || {},
    }));

    res.json({ containers: formatted });
  } catch (err) {
    console.error('Failed to list Docker containers:', err);
    res.status(500).json({
      error: 'Failed to list Docker containers',
      details: err.message,
    });
  }
});

// Fetch a specific Docker container by ID or name
app.get('/api/docker/containers/:id', async (req, res) => {
  try {
    const container = docker.getContainer(req.params.id);
    const info = await container.inspect();

    res.json({
      container: {
        id: info.Id,
        name: info.Name?.replace(/^\//, ''),
        image: info.Config?.Image,
        imageId: info.Image,
        created: info.Created,
        state: info.State,
        restartCount: info.RestartCount,
        platform: info.Platform,
        config: {
          hostname: info.Config?.Hostname,
          env: info.Config?.Env || [],
          cmd: info.Config?.Cmd || [],
          labels: info.Config?.Labels || {},
        },
        networkSettings: info.NetworkSettings,
        mounts: info.Mounts || [],
      },
    });
  } catch (err) {
    console.error(`Failed to inspect Docker container ${req.params.id}:`, err);
    const status = err.statusCode === 404 ? 404 : 500;
    res.status(status).json({
      error:
        status === 404
          ? `Docker container '${req.params.id}' not found`
          : 'Failed to fetch Docker container',
      details: err.message,
    });
  }
});

// Fetch logs for a specific Docker container
app.get('/api/docker/containers/:id/logs', async (req, res) => {
  try {
    const { tail = '200', timestamps = 'true', since } = req.query;
    const logs = await fetchContainerLogs(req.params.id, {
      tail,
      timestamps: timestamps !== 'false',
      since,
    });

    res.json({
      containerId: req.params.id,
      logs,
      lines: logs ? logs.split('\n').filter(Boolean) : [],
    });
  } catch (err) {
    console.error(`Failed to fetch logs for container ${req.params.id}:`, err);
    const status = err.statusCode === 404 ? 404 : 500;
    res.status(status).json({
      error:
        status === 404
          ? `Docker container '${req.params.id}' not found`
          : 'Failed to fetch Docker container logs',
      details: err.message,
    });
  }
});

// Analyze Docker container logs using Gemini API
app.post('/api/docker/containers/:id/analyze', async (req, res) => {
  try {
    const { logs: providedLogs, tail = 200, model, prompt: customPrompt } = req.body || {};
    const logs =
      typeof providedLogs === 'string'
        ? providedLogs
        : await fetchContainerLogs(req.params.id, { tail, timestamps: true });

    const result = await analyzeLogsWithGemini({
      logs,
      model,
      customPrompt,
      targetLabel: 'Docker container',
    });

    res.json({
      containerId: req.params.id,
      ...result,
    });
  } catch (err) {
    console.error(`Failed to analyze logs for container ${req.params.id}:`, err);
    const status = err.statusCode || (isNotFoundError(err) ? 404 : 500);
    res.status(status).json({
      error:
        status === 404
          ? `Docker container '${req.params.id}' not found`
          : err.message || 'Failed to analyze Docker container logs',
      details: err.message,
    });
  }
});

async function fetchPodLogs(name, { namespace = 'default', container, tail = 200, timestamps = true, sinceSeconds } = {}) {
  const k8sApi = getK8sClient();
  const params = {
    name,
    namespace,
    timestamps,
  };

  if (container) {
    params.container = container;
  }
  if (tail !== 'all') {
    params.tailLines = Number(tail) || 200;
  }
  if (sinceSeconds !== undefined) {
    params.sinceSeconds = Number(sinceSeconds);
  }

  return k8sApi.readNamespacedPodLog(params);
}

// List all Kubernetes / Minikube pods
app.get('/api/k8s/pods', async (req, res) => {
  try {
    const k8sApi = getK8sClient();
    const { namespace } = req.query;
    const response = namespace
      ? await k8sApi.listNamespacedPod({ namespace })
      : await k8sApi.listPodForAllNamespaces();

    const pods = (response.items || []).map((pod) => ({
      name: pod.metadata?.name,
      namespace: pod.metadata?.namespace,
      uid: pod.metadata?.uid,
      phase: pod.status?.phase,
      podIP: pod.status?.podIP,
      nodeName: pod.spec?.nodeName,
      created: pod.metadata?.creationTimestamp,
      containers: (pod.spec?.containers || []).map((c) => c.name),
      containerStatuses: (pod.status?.containerStatuses || []).map((cs) => ({
        name: cs.name,
        ready: cs.ready,
        restartCount: cs.restartCount,
        image: cs.image,
        state: cs.state,
      })),
      labels: pod.metadata?.labels || {},
    }));

    res.json({ pods });
  } catch (err) {
    console.error('Failed to list Kubernetes pods:', err);
    res.status(500).json({
      error: 'Failed to list Kubernetes pods',
      details: err.message,
    });
  }
});

// Fetch a specific Kubernetes / Minikube pod by name
app.get('/api/k8s/pods/:name', async (req, res) => {
  const namespace = req.query.namespace || 'default';
  try {
    const k8sApi = getK8sClient();
    const pod = await k8sApi.readNamespacedPod({
      name: req.params.name,
      namespace,
    });

    res.json({
      pod: {
        name: pod.metadata?.name,
        namespace: pod.metadata?.namespace,
        uid: pod.metadata?.uid,
        created: pod.metadata?.creationTimestamp,
        labels: pod.metadata?.labels || {},
        annotations: pod.metadata?.annotations || {},
        nodeName: pod.spec?.nodeName,
        restartPolicy: pod.spec?.restartPolicy,
        status: pod.status,
        containers: (pod.spec?.containers || []).map((c) => ({
          name: c.name,
          image: c.image,
          ports: c.ports || [],
          env: c.env || [],
        })),
      },
    });
  } catch (err) {
    console.error(`Failed to fetch Kubernetes pod ${namespace}/${req.params.name}:`, err);
    const status = isNotFoundError(err) ? 404 : 500;
    res.status(status).json({
      error:
        status === 404
          ? `Kubernetes pod '${namespace}/${req.params.name}' not found`
          : 'Failed to fetch Kubernetes pod',
      details: err.message,
    });
  }
});

// Fetch logs for a specific Kubernetes / Minikube pod
app.get('/api/k8s/pods/:name/logs', async (req, res) => {
  const namespace = req.query.namespace || 'default';
  try {
    const { container, tail = '200', timestamps = 'true', sinceSeconds } = req.query;
    const logs = await fetchPodLogs(req.params.name, {
      namespace,
      container,
      tail,
      timestamps: timestamps !== 'false',
      sinceSeconds,
    });

    res.json({
      pod: req.params.name,
      namespace,
      container: container || null,
      logs: logs || '',
      lines: logs ? logs.split('\n').filter(Boolean) : [],
    });
  } catch (err) {
    console.error(`Failed to fetch logs for pod ${namespace}/${req.params.name}:`, err);
    const status = isNotFoundError(err) ? 404 : 500;
    res.status(status).json({
      error:
        status === 404
          ? `Kubernetes pod '${namespace}/${req.params.name}' not found`
          : 'Failed to fetch Kubernetes pod logs',
      details: err.message,
    });
  }
});

// Analyze Kubernetes / Minikube pod logs using Gemini API
app.post('/api/k8s/pods/:name/analyze', async (req, res) => {
  const {
    logs: providedLogs,
    namespace = 'default',
    container,
    tail = 200,
    model,
    prompt: customPrompt,
  } = req.body || {};

  try {
    const logs =
      typeof providedLogs === 'string'
        ? providedLogs
        : await fetchPodLogs(req.params.name, {
            namespace,
            container,
            tail,
            timestamps: true,
          });

    const result = await analyzeLogsWithGemini({
      logs,
      model,
      customPrompt,
      targetLabel: 'Kubernetes pod',
    });

    res.json({
      pod: req.params.name,
      namespace,
      container: container || null,
      ...result,
    });
  } catch (err) {
    console.error(`Failed to analyze logs for pod ${namespace}/${req.params.name}:`, err);
    const status = err.statusCode || (isNotFoundError(err) ? 404 : 500);
    res.status(status).json({
      error:
        status === 404
          ? `Kubernetes pod '${namespace}/${req.params.name}' not found`
          : err.message || 'Failed to analyze Kubernetes pod logs',
      details: err.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
