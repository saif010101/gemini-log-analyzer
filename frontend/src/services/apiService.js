const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.details ? `${data.error}: ${data.details}` : data.error || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export const apiService = {
  ping() {
    return request('/ping');
  },

  // Docker
  listContainers(all = true) {
    return request(`/docker/containers?all=${all}`);
  },

  getContainer(id) {
    return request(`/docker/containers/${encodeURIComponent(id)}`);
  },

  getContainerLogs(id, { tail = 200, timestamps = true } = {}) {
    return request(
      `/docker/containers/${encodeURIComponent(id)}/logs?tail=${encodeURIComponent(tail)}&timestamps=${timestamps}`
    );
  },

  analyzeContainerLogs(id, { logs, tail = 200 } = {}) {
    return request(`/docker/containers/${encodeURIComponent(id)}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ logs, tail }),
    });
  },

  // Kubernetes / Minikube
  listPods(namespace = '') {
    const query = namespace.trim() ? `?namespace=${encodeURIComponent(namespace.trim())}` : '';
    return request(`/k8s/pods${query}`);
  },

  getPod(name, namespace = 'default') {
    return request(
      `/k8s/pods/${encodeURIComponent(name)}?namespace=${encodeURIComponent(namespace)}`
    );
  },

  getPodLogs(name, { namespace = 'default', container, tail = 200, timestamps = true } = {}) {
    const params = new URLSearchParams({
      namespace,
      tail: String(tail),
      timestamps: String(timestamps),
    });
    if (container) params.set('container', container);
    return request(`/k8s/pods/${encodeURIComponent(name)}/logs?${params.toString()}`);
  },

  analyzePodLogs(name, { namespace = 'default', container, logs, tail = 200 } = {}) {
    return request(`/k8s/pods/${encodeURIComponent(name)}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ namespace, container, logs, tail }),
    });
  },
};
