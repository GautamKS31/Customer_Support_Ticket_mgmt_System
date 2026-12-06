import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Flame,
  Link2,
  Megaphone,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Users,
  ShieldAlert,
  Save,
} from 'lucide-react';
import {
  createIncidentApi,
  draftIncidentBroadcastApi,
  getIncidentsOverviewApi,
  resolveIncidentApi,
  updateIncidentApi,
} from '../api/incidentApi';
import { useToast } from '../context/ToastContext';
import { PriorityBadge, StatusBadge } from '../components/common/Badge';
import EmptyState from '../components/common/EmptyState';
import { formatDateTime } from '../utils/formatters';

const INCIDENT_STATUS_LABELS = {
  investigating: 'Investigating',
  identified: 'Root Cause Identified',
  monitoring: 'Monitoring Fix',
  resolved: 'Resolved',
};

const IncidentsPage = () => {
  const { showToast } = useToast();

  const [data, setData] = useState({
    detectedClusters: [],
    activeIncidents: [],
    resolvedIncidents: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  // Per-incident editable Stage 3 summary & Stage 4 broadcast text
  const [summaryDrafts, setSummaryDrafts] = useState({});
  const [statusDrafts, setStatusDrafts] = useState({});
  const [broadcastDrafts, setBroadcastDrafts] = useState({});

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getIncidentsOverviewApi();
      const next = res.data || {
        detectedClusters: [],
        activeIncidents: [],
        resolvedIncidents: [],
      };
      setData(next);

      const nextSummaries = {};
      const nextStatuses = {};
      (next.activeIncidents || []).forEach((inc) => {
        nextSummaries[inc._id] = inc.summary || '';
        nextStatuses[inc._id] = inc.status || 'investigating';
      });
      setSummaryDrafts((prev) => ({ ...nextSummaries, ...prev }));
      setStatusDrafts((prev) => ({ ...nextStatuses, ...prev }));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleLinkCluster = async (cluster) => {
    setBusyId(cluster.clusterKey);
    try {
      const res = await createIncidentApi({
        title: cluster.suggestedTitle,
        category: cluster.category,
        ticketIds: cluster.tickets.map((t) => t._id),
      });
      showToast(res.message, 'success');
      await fetchOverview();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateIncident = async (incidentId) => {
    setBusyId(incidentId);
    try {
      await updateIncidentApi(incidentId, {
        status: statusDrafts[incidentId],
        summary: summaryDrafts[incidentId],
      });
      showToast('Incident root-cause status saved!', 'success');
      await fetchOverview();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAiDraftBroadcast = async (incidentId) => {
    setBusyId(`draft-${incidentId}`);
    try {
      const res = await draftIncidentBroadcastApi(incidentId);
      setBroadcastDrafts((prev) => ({
        ...prev,
        [incidentId]: res.data?.draft || '',
      }));
      showToast(
        `Broadcast reply drafted by ${res.data?.provider || 'AI'}! Review before sending.`,
        'info'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveAndBroadcast = async (incidentId) => {
    const msg = (broadcastDrafts[incidentId] || '').trim();
    if (msg.length < 10) {
      showToast(
        'Please write or AI-draft a resolution broadcast message (10+ chars) first.',
        'error'
      );
      return;
    }

    setBusyId(`resolve-${incidentId}`);
    try {
      const res = await resolveIncidentApi(incidentId, {
        resolutionMessage: msg,
      });
      showToast(res.message, 'success');
      await fetchOverview();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const { detectedClusters, activeIncidents, resolvedIncidents } = data;

  return (
    <div>
      {/* Header Banner */}
      <div className="welcome-banner">
        <div>
          <h1>Major Incidents &amp; Cross-Customer Outages</h1>
          <p>
            When <strong>different customers</strong> report the same outage,
            never merge private threads — link them to{' '}
            <strong>1 Master Incident</strong>, fix the root cause once, and{' '}
            <strong>broadcast &amp; resolve all affected tickets in 1 click</strong>.
          </p>
        </div>
        <button
          type="button"
          className="btn-banner-cta"
          onClick={fetchOverview}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? 'spin-icon' : ''} />
          Scan for Spikes
        </button>
      </div>

      {/* STAGE 1: Auto-Detected Cross-Customer Spike Clusters */}
      <div className="surface-card" style={{ marginBottom: '20px' }}>
        <div className="card-head-row">
          <h3 className="detail-section-title" style={{ marginBottom: 0 }}>
            <Flame size={16} color="#dc2626" />
            Stage 1: Auto-Detected Cross-Customer Incident Spikes (
            {detectedClusters.length})
          </h3>
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Requires &ge; 2 distinct customer emails reporting the same issue
          </span>
        </div>

        {loading ? (
          <div className="panel-loading">
            Scanning active tickets with Vector RAG clustering...
          </div>
        ) : detectedClusters.length === 0 ? (
          <EmptyState
            icon={ShieldAlert}
            title="No unlinked cross-customer outages detected"
            description="When 2 or more different customers report the same issue (e.g., 'Ticket Management is not working'), it will automatically appear here for 1-click incident linking."
          />
        ) : (
          <div className="incident-list">
            {detectedClusters.map((cluster) => (
              <div key={cluster.clusterKey} className="incident-cluster-card">
                <div className="incident-cluster-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="badge badge-priority-urgent">
                        <Flame size={11} /> Widespread Spike Detected
                      </span>
                      <span className="badge badge-status-open">
                        <Users size={11} /> {cluster.affectedCustomersCount}{' '}
                        Distinct Customers ({cluster.affectedTicketCount} tickets)
                      </span>
                      <span className="ai-vec-tag">
                        {cluster.avgSimilarityPct}% Cluster Match
                      </span>
                    </div>
                    <h4 style={{ marginTop: '8px', fontSize: '1.05rem' }}>
                      {cluster.suggestedTitle}
                    </h4>
                  </div>

                  <button
                    type="button"
                    className="btn-primary"
                    style={{ width: 'auto', padding: '9px 16px' }}
                    disabled={busyId === cluster.clusterKey}
                    onClick={() => handleLinkCluster(cluster)}
                  >
                    <Link2 size={15} />
                    {busyId === cluster.clusterKey
                      ? 'Linking Incident...'
                      : 'Stage 2: Link as Major Incident'}
                  </button>
                </div>

                <div className="incident-ticket-chips">
                  {cluster.tickets.map((t) => (
                    <Link
                      key={t._id}
                      to={`/tickets/${t._id}`}
                      className="incident-ticket-chip"
                    >
                      <span className="ticket-num">{t.ticketNumber}</span>
                      <span>{t.customerName}</span>
                      <span style={{ color: '#64748b' }}>({t.customerEmail})</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* STAGES 2, 3 & 4: Active Master Incidents */}
      <div className="surface-card" style={{ marginBottom: '20px' }}>
        <div className="card-head-row">
          <h3 className="detail-section-title" style={{ marginBottom: 0 }}>
            <Megaphone size={16} color="#4f46e5" />
            Stages 2–4: Active Master Incidents ({activeIncidents.length})
          </h3>
        </div>

        {activeIncidents.length === 0 ? (
          <p style={{ fontSize: '0.88rem', color: '#64748b' }}>
            No active master incidents right now. Link a detected cluster above
            to manage root cause and broadcast resolution.
          </p>
        ) : (
          <div className="incident-list">
            {activeIncidents.map((inc) => (
              <div key={inc._id} className="incident-active-card">
                <div className="incident-cluster-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="ticket-num-lg">{inc.incidentNumber}</span>
                      <span className="badge badge-priority-urgent">
                        P1 Critical
                      </span>
                      {inc.isRegression && (
                        <span className="badge badge-duplicate">
                          <Flame size={11} /> REGRESSION #{inc.recurrenceCount} of{' '}
                          {inc.previousIncidentNumber || 'Prior Incident'}
                        </span>
                      )}
                      <span className="badge badge-status-in_progress">
                        {INCIDENT_STATUS_LABELS[inc.status] || inc.status}
                      </span>
                      <span className="badge badge-channel">
                        <Users size={11} /> {inc.affectedCustomersCount} Customers
                        Linked ({inc.linkedTickets?.length || 0} private tickets)
                      </span>
                    </div>
                    <h4 style={{ marginTop: '8px', fontSize: '1.1rem' }}>
                      {inc.title}
                    </h4>
                  </div>
                </div>

                {/* Linked Private Customer Tickets */}
                <div className="incident-ticket-chips" style={{ marginTop: '10px' }}>
                  {(inc.linkedTickets || []).map((t) => (
                    <Link
                      key={t._id}
                      to={`/tickets/${t._id}`}
                      className="incident-ticket-chip"
                    >
                      <span className="ticket-num">{t.ticketNumber}</span>
                      <span>{t.customerName}</span>
                      <PriorityBadge
                        priority={t.priority}
                        priorityLevel={t.priorityLevel}
                      />
                      <StatusBadge status={t.status} />
                    </Link>
                  ))}
                </div>

                {/* Stage 3: Rectify Root Cause Once */}
                <div className="incident-stage-box">
                  <div className="ai-sub-heading">
                    Stage 3: Rectify Root Cause Once
                  </div>
                  <div className="form-row">
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Investigation Stage</label>
                      <select
                        className="form-select"
                        value={statusDrafts[inc._id] || inc.status}
                        onChange={(e) =>
                          setStatusDrafts((prev) => ({
                            ...prev,
                            [inc._id]: e.target.value,
                          }))
                        }
                      >
                        <option value="investigating">Investigating</option>
                        <option value="identified">Root Cause Identified</option>
                        <option value="monitoring">Monitoring Fix</option>
                      </select>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        Root Cause / Fix Notes
                      </label>
                      <input
                        type="text"
                        className="form-input form-input-plain"
                        value={summaryDrafts[inc._id] ?? inc.summary}
                        onChange={(e) =>
                          setSummaryDrafts((prev) => ({
                            ...prev,
                            [inc._id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busyId === inc._id}
                      onClick={() => handleUpdateIncident(inc._id)}
                    >
                      <Save size={14} />
                      Save Investigation Progress
                    </button>
                  </div>
                </div>

                {/* Stage 4: 1-Click Broadcast Reply & Bulk Close All Linked Tickets */}
                <div className="incident-stage-box incident-broadcast-box">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginBottom: '8px',
                    }}
                  >
                    <div className="ai-sub-heading" style={{ marginBottom: 0 }}>
                      Stage 4: 1-Click Private Broadcast &amp; Bulk Resolve All{' '}
                      {inc.linkedTickets?.length || 0} Tickets
                    </div>
                    <button
                      type="button"
                      className="demo-fill-btn"
                      disabled={busyId === `draft-${inc._id}`}
                      onClick={() => handleAiDraftBroadcast(inc._id)}
                    >
                      <Sparkles size={12} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
                      {busyId === `draft-${inc._id}`
                        ? 'Drafting with Gemini AI...'
                        : 'AI Draft Resolution Broadcast'}
                    </button>
                  </div>

                  <textarea
                    rows={4}
                    className="form-textarea"
                    placeholder="Write the approved resolution message to deliver privately to every affected customer and auto-resolve all linked tickets..."
                    value={broadcastDrafts[inc._id] || ''}
                    onChange={(e) =>
                      setBroadcastDrafts((prev) => ({
                        ...prev,
                        [inc._id]: e.target.value,
                      }))
                    }
                  />

                  <div
                    style={{
                      marginTop: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                      Delivers privately into each customer&apos;s own thread
                      (zero cross-customer data leak) &amp; marks all{' '}
                      {inc.linkedTickets?.length || 0} tickets Resolved.
                    </span>
                    <button
                      type="button"
                      className="btn-approve"
                      disabled={busyId === `resolve-${inc._id}`}
                      onClick={() => handleResolveAndBroadcast(inc._id)}
                    >
                      <CheckCircle2 size={15} />
                      {busyId === `resolve-${inc._id}`
                        ? 'Broadcasting & Closing...'
                        : `Resolve ${inc.incidentNumber} & Notify All ${inc.affectedCustomersCount} Customers`}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Resolved Incidents History */}
      {resolvedIncidents.length > 0 && (
        <div className="surface-card">
          <h3 className="detail-section-title">
            <CheckCircle2 size={15} color="#059669" />
            Resolved Major Incidents ({resolvedIncidents.length})
          </h3>
          <div className="incident-list">
            {resolvedIncidents.map((inc) => (
              <div key={inc._id} className="radar-item" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="ticket-num">{inc.incidentNumber}</span>
                    <strong>{inc.title}</strong>
                    <span className="badge badge-status-resolved">
                      Resolved &bull; {inc.linkedTickets?.length || 0} tickets
                      closed ({inc.affectedCustomersCount} customers notified)
                    </span>
                  </div>
                  <p style={{ fontSize: '0.82rem', color: '#475569', marginTop: '6px' }}>
                    Broadcast sent by {inc.resolvedByName} at{' '}
                    {formatDateTime(inc.resolvedAt)}: &ldquo;
                    {inc.resolutionMessage}&rdquo;
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default IncidentsPage;
