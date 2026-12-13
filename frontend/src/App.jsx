import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { apiService } from './services/apiService';

function isHealthyState(value = '') {
  const normalized = value.toLowerCase();
  return normalized === 'running' || normalized === 'succeeded';
}

export function App() {
  const [source, setSource] = useState('docker'); // 'docker' | 'k8s'

  // Resource list state
  const [items, setItems] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');
  const [namespaceFilter, setNamespaceFilter] = useState('');
  const [includeStopped, setIncludeStopped] = useState(true);

  // Selected item + details + logs
  const [selected, setSelected] = useState(null);
  const [selectedContainer, setSelectedContainer] = useState(''); // for multi-container k8s pods
  const [tail, setTail] = useState(200);
  const [logs, setLogs] = useState('');
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState('');

  // Gemini AI summary state
  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');

  const listRequestIdRef = useRef(0);

  async function loadResources(activeSource = source) {
    const requestId = ++listRequestIdRef.current;
    setLoadingList(true);
    setListError('');
    try {
      const data =
        activeSource === 'docker'
          ? await apiService.listContainers(includeStopped)
          : await apiService.listPods(namespaceFilter);

      if (requestId !== listRequestIdRef.current) return;
      setItems(activeSource === 'docker' ? data.containers || [] : data.pods || []);
    } catch (err) {
      if (requestId !== listRequestIdRef.current) return;
      setItems([]);
      setListError(err.message);
    } finally {
      if (requestId === listRequestIdRef.current) {
        setLoadingList(false);
      }
    }
  }

  useEffect(() => {
    loadResources(source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, includeStopped]);

  function handleSourceChange(nextSource) {
    if (nextSource === source) return;
    setItems([]);
    setListError('');
    setSelected(null);
    setLogs('');
    setLogsError('');
    setAnalysis(null);
    setAnalyzeError('');
    setSource(nextSource);
  }

  async function fetchLogsForItem(item, containerOverride, tailOverride = tail) {
    if (!item) return;
    setLoadingLogs(true);
    setLogsError('');
    try {
      if (source === 'docker') {
        const data = await apiService.getContainerLogs(item.id, { tail: tailOverride });
        setLogs(data.logs || '');
      } else {
        const container = containerOverride ?? (item.containers?.[0] || '');
        const data = await apiService.getPodLogs(item.name, {
          namespace: item.namespace || 'default',
          container: container || undefined,
          tail: tailOverride,
        });
        setLogs(data.logs || '');
      }
    } catch (err) {
      setLogs('');
      setLogsError(err.message);
    } finally {
      setLoadingLogs(false);
    }
  }

  function handleSelect(item) {
    setSelected(item);
    setAnalysis(null);
    setAnalyzeError('');
    const defaultContainer = source === 'k8s' ? item.containers?.[0] || '' : '';
    setSelectedContainer(defaultContainer);
    fetchLogsForItem(item, defaultContainer, tail);
  }

  async function handleAnalyze() {
    if (!selected) return;
    setAnalyzing(true);
    setAnalyzeError('');
    setAnalysis(null);
    try {
      const result =
        source === 'docker'
          ? await apiService.analyzeContainerLogs(selected.id, {
              logs: logs || undefined,
              tail,
            })
          : await apiService.analyzePodLogs(selected.name, {
              namespace: selected.namespace || 'default',
              container: selectedContainer || undefined,
              logs: logs || undefined,
              tail,
            });
      setAnalysis(result);
    } catch (err) {
      setAnalyzeError(err.message);
    } finally {
      setAnalyzing(false);
    }
  }

  function copyText(text) {
    if (!text) return;
    navigator.clipboard?.writeText(text);
  }

  const selectedTitle =
    source === 'docker'
      ? selected?.names?.[0] || selected?.id?.slice(0, 12)
      : selected
        ? `${selected.namespace}/${selected.name}`
        : '';

  return (
    <div className="app">
      <header className="header">
        <div className="header-title">Gemini Log Analyzer</div>
        <div className="tabs">
          <button
            className={`tab ${source === 'docker' ? 'active' : ''}`}
            onClick={() => handleSourceChange('docker')}
          >
            Docker Containers
          </button>
          <button
            className={`tab ${source === 'k8s' ? 'active' : ''}`}
            onClick={() => handleSourceChange('k8s')}
          >
            Kubernetes / Minikube Pods
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-controls">
            {source === 'k8s' ? (
              <input
                className="input"
                placeholder="Namespace (blank = all)"
                value={namespaceFilter}
                onChange={(e) => setNamespaceFilter(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadResources('k8s')}
              />
            ) : (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, flex: 1 }}>
                <input
                  type="checkbox"
                  checked={includeStopped}
                  onChange={(e) => setIncludeStopped(e.target.checked)}
                />
                Include stopped
              </label>
            )}
            <button className="btn" onClick={() => loadResources()} disabled={loadingList}>
              {loadingList ? 'Loading...' : 'Refresh'}
            </button>
          </div>

          {listError && <div className="error-banner">{listError}</div>}

          <div className="resource-list">
            {!loadingList && !listError && items.length === 0 && (
              <div className="empty-state">
                {source === 'docker' ? 'No Docker containers found.' : 'No Kubernetes pods found.'}
              </div>
            )}

            {items.map((item, idx) => {
              const key = source === 'docker' ? item.id || idx : `${item.namespace}/${item.name}`;
              const isSelected =
                source === 'docker'
                  ? Boolean(item.id && selected?.id === item.id)
                  : Boolean(item.name && selected?.name === item.name && selected?.namespace === item.namespace);
              const name = source === 'docker' ? item.names?.[0] || item.id?.slice(0, 12) || 'unknown' : item.name;
              const stateText = source === 'docker' ? item.state : item.phase;
              const subtitle =
                source === 'docker'
                  ? `${item.image} • ${item.status}`
                  : `${item.namespace} • ${item.containers?.length || 0} container(s)`;

              return (
                <button
                  key={key}
                  className={`resource-item ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleSelect(item)}
                >
                  <div className="resource-row">
                    <span className="resource-name">{name}</span>
                    <span className={`badge ${isHealthyState(stateText) ? 'ok' : 'err'}`}>
                      {stateText || 'unknown'}
                    </span>
                  </div>
                  <div className="resource-meta">{subtitle}</div>
                </button>
              );
            })}
          </div>
        </aside>

        <main className="main">
          {!selected ? (
            <div className="card">
              <div className="empty-state">
                Select a {source === 'docker' ? 'Docker container' : 'Kubernetes pod'} from the left to view logs and generate an AI summary.
              </div>
            </div>
          ) : (
            <>
              <div className="toolbar">
                <div>
                  <div className="card-title">{selectedTitle}</div>
                  <div className="resource-meta">
                    {source === 'docker' ? selected.image : `Node: ${selected.nodeName || 'N/A'} • Phase: ${selected.phase || 'N/A'}`}
                  </div>
                </div>

                <div className="toolbar-actions">
                  {source === 'k8s' && selected.containers?.length > 1 && (
                    <select
                      className="input"
                      style={{ width: 'auto' }}
                      value={selectedContainer}
                      onChange={(e) => {
                        setSelectedContainer(e.target.value);
                        fetchLogsForItem(selected, e.target.value, tail);
                      }}
                    >
                      {selected.containers.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    className="input"
                    style={{ width: 'auto' }}
                    value={tail}
                    onChange={(e) => {
                      const nextTail = Number(e.target.value);
                      setTail(nextTail);
                      fetchLogsForItem(selected, selectedContainer, nextTail);
                    }}
                  >
                    <option value={100}>Last 100 lines</option>
                    <option value={200}>Last 200 lines</option>
                    <option value={500}>Last 500 lines</option>
                  </select>

                  <button
                    className="btn"
                    onClick={() => fetchLogsForItem(selected, selectedContainer, tail)}
                    disabled={loadingLogs}
                  >
                    {loadingLogs ? 'Fetching...' : 'Refresh Logs'}
                  </button>

                  <button
                    className="btn btn-primary"
                    onClick={handleAnalyze}
                    disabled={analyzing || loadingLogs}
                  >
                    {analyzing ? 'Analyzing...' : 'Analyze with Gemini'}
                  </button>
                </div>
              </div>

              {/* AI Summary */}
              <section className="card">
                <div className="card-header">
                  <span className="card-title">
                    AI Summary {analysis?.model ? `(${analysis.model})` : ''}
                  </span>
                  {analysis?.analysis && (
                    <button className="btn" onClick={() => copyText(analysis.analysis)}>
                      Copy Summary
                    </button>
                  )}
                </div>

                {analyzing && <div className="empty-state">Calling Gemini API to analyze logs...</div>}
                {analyzeError && <div className="error-banner">{analyzeError}</div>}
                {!analyzing && !analyzeError && !analysis && (
                  <div className="empty-state">Click &quot;Analyze with Gemini&quot; to summarize errors, root causes, and fixes.</div>
                )}
                {analysis?.analysis && (
                  <div className="summary-markdown">
                    <Markdown remarkPlugins={[remarkGfm]}>{analysis.analysis}</Markdown>
                  </div>
                )}
              </section>

              {/* Logs */}
              <section className="card">
                <div className="card-header">
                  <span className="card-title">Logs</span>
                  {logs && (
                    <button className="btn" onClick={() => copyText(logs)}>
                      Copy Logs
                    </button>
                  )}
                </div>

                {logsError && <div className="error-banner">{logsError}</div>}
                {loadingLogs ? (
                  <div className="empty-state">Loading logs...</div>
                ) : (
                  <pre className="logs-box">{logs || 'No logs returned.'}</pre>
                )}
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
