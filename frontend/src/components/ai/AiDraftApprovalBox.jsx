import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  XCircle,
  BookOpen,
  Wrench,
  Sparkles,
  FileText,
  Copy,
  ShieldCheck,
  GitBranch,
  Database,
} from 'lucide-react';

const STAGE_ORDER = [
  { key: 'SPLIT_COMPLETE', label: '1. Intake & Split' },
  { key: 'CLASSIFIED', label: '2. Classify & Route' },
  { key: 'RAG_HISTORY_DONE', label: '3. RAG History' },
  { key: 'RAG_KB_DONE', label: '4. RAG Knowledge' },
  { key: 'PENDING_APPROVAL', label: '5. Draft & Verify' },
  { key: 'APPROVED', label: '6. Human Approval' },
];

const STAGE_RANK = {
  INTAKE: 0,
  SPLIT_COMPLETE: 1,
  CLASSIFIED: 2,
  RAG_HISTORY_DONE: 3,
  RAG_KB_DONE: 4,
  DRAFT_VERIFIED: 5,
  PENDING_APPROVAL: 5,
  APPROVED: 6,
  REJECTED: 6,
};

const AiDraftApprovalBox = ({
  ticket,
  agentContext,
  pendingDraft,
  busy = false,
  onRunTriage,
  onApprove,
  onReject,
  onSplitTicket,
}) => {
  const [draftText, setDraftText] = useState(pendingDraft?.body || '');

  useEffect(() => {
    setDraftText(pendingDraft?.body || '');
  }, [pendingDraft?._id, pendingDraft?.body]);

  const currentRank = agentContext
    ? STAGE_RANK[agentContext.currentStage] ?? 0
    : 0;

  const summary = agentContext?.ticketSummary;
  const splitAnalysis = agentContext?.splitAnalysis;
  const classification = agentContext?.classification;
  const ragHistory = agentContext?.ragHistory;
  const ragKnowledge = agentContext?.ragKnowledge;
  const draftVerification = agentContext?.draftVerification;
  const trace = agentContext?.executionTrace || [];

  const hasContext = Boolean(agentContext && trace.length > 0);

  return (
    <div className="ai-panel">
      {/* Header */}
      <div className="ai-panel-header">
        <div className="ai-panel-title">
          <div className="ai-icon-badge">
            <Bot size={18} />
          </div>
          <div>
            <h3>Deterministic Multi-Agent + MongoDB Vector RAG</h3>
            <p>
              5 specialized agents share one MongoDB{' '}
              <code>AgentContext</code> document, run vector RAG over tickets
              &amp; help articles, and stop at Human Approval.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn-ai-run"
          onClick={onRunTriage}
          disabled={busy}
        >
          <Sparkles size={15} />
          {busy
            ? 'Running 5-Agent Pipeline...'
            : hasContext
              ? 'Re-Run Deterministic Pipeline'
              : 'Run AI Support Agents'}
        </button>
      </div>

      {/* Deterministic 6-Stage Global Context Stepper */}
      {hasContext && (
        <div className="stage-stepper">
          {STAGE_ORDER.map((st, idx) => {
            const stepNum = idx + 1;
            const isCompleted =
              stepNum < currentRank ||
              (stepNum === currentRank &&
                (agentContext.currentStage === 'APPROVED' || stepNum <= 5));
            const isActiveGate =
              stepNum === 6 && agentContext.currentStage === 'PENDING_APPROVAL';
            const isRejected =
              stepNum === 6 && agentContext.currentStage === 'REJECTED';

            return (
              <div
                key={st.key}
                className={`stage-pill ${
                  isRejected
                    ? 'stage-rejected'
                    : isActiveGate
                      ? 'stage-pending'
                      : isCompleted
                        ? 'stage-done'
                        : ''
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 size={12} />
                ) : isRejected ? (
                  <XCircle size={12} />
                ) : (
                  <span className="stage-dot" />
                )}
                <span>{st.label}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* 4-Box AI Assistance Grid (matching your 5-stage architecture diagram) */}
      {hasContext ? (
        <>
          <div className="ai-four-grid">
            {/* Box 1: Ticket Summary + Split Analysis + Classification */}
            <div className="ai-quad-card">
              <div className="ai-sub-heading">
                <FileText size={13} />
                1. Ticket Summary &amp; Classification
              </div>
              <p className="ai-quad-lead">{summary?.oneLineSummary}</p>

              <div className="ai-meta-tags">
                <span className="ai-meta-chip">
                  <strong>Intent:</strong> {classification?.intent}
                </span>
                <span className="ai-meta-chip">
                  <strong>Sentiment:</strong> {classification?.sentiment}
                </span>
                <span className="ai-meta-chip">
                  <strong>Queue:</strong> {classification?.routingQueue}
                </span>
              </div>

              {splitAnalysis?.isMultiIssue && (
                <div className="ai-split-alert">
                  <GitBranch size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div style={{ flex: 1 }}>
                    {ticket?.subTickets?.length > 0 ? (
                      <>
                        <div>
                          <strong>Split Completed — Linked Sub-Tickets Created:</strong>
                        </div>
                        <div className="split-chips-row">
                          {ticket.subTickets.map((sub) => (
                            <Link
                              key={sub._id}
                              to={`/tickets/${sub._id}`}
                              className="split-chip"
                            >
                              {sub.ticketNumber} · {sub.category}
                            </Link>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <strong>Multi-Issue Split Detected:</strong>{' '}
                          {splitAnalysis.recommendation}
                        </div>
                        {onSplitTicket && (
                          <button
                            type="button"
                            className="btn-split-now"
                            onClick={onSplitTicket}
                            disabled={busy}
                          >
                            <GitBranch size={12} />
                            {busy
                              ? 'Splitting...'
                              : `Split into ${splitAnalysis.detectedIssues?.length || 2} Linked Sub-Tickets`}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Box 2: Similar Requests (Vector RAG Ticket History) */}
            <div className="ai-quad-card">
              <div className="ai-sub-heading">
                <Copy size={13} />
                2. Similar Requests (Vector RAG)
              </div>
              {ragHistory?.isDuplicate ? (
                <div>
                  <div className="ai-rag-score-row">
                    <span className="badge badge-duplicate">
                      {ragHistory.similarityScore}% Hybrid Match
                    </span>
                    <span className="ai-vec-tag">
                      Vector: {ragHistory.vectorScore}%
                    </span>
                    <span className="ai-vec-tag">
                      Lexical: {ragHistory.lexicalScore}%
                    </span>
                  </div>
                  <p className="ai-quad-text">
                    Matches{' '}
                    {ragHistory.duplicateOfTicketId ? (
                      <Link
                        to={`/tickets/${ragHistory.duplicateOfTicketId}`}
                        className="ticket-num"
                        style={{ textDecoration: 'underline' }}
                      >
                        {ragHistory.duplicateOfTicketNumber}
                      </Link>
                    ) : (
                      <strong>{ragHistory.duplicateOfTicketNumber}</strong>
                    )}
                    : &ldquo;{ragHistory.duplicateOfSubject}&rdquo;
                  </p>
                </div>
              ) : (
                <p className="ai-quad-text">
                  No duplicate match found across {ragHistory?.searchedCount || 0}{' '}
                  past ticket(s).
                </p>
              )}
              <div className="ai-db-footnote">
                <Database size={11} />
                MongoDB Vector Index: <code>{ragHistory?.embeddingProvider}</code>
              </div>
            </div>

            {/* Box 3: Knowledge Search (Vector RAG KB) */}
            <div className="ai-quad-card">
              <div className="ai-sub-heading">
                <BookOpen size={13} />
                3. Knowledge Search (Vector RAG)
              </div>
              {ragKnowledge?.articles?.length > 0 ? (
                <div className="ai-kb-list">
                  {ragKnowledge.articles.slice(0, 2).map((art, i) => (
                    <div key={`${art.articleCode}-${i}`} className="ai-kb-row">
                      <div className="ai-kb-row-top">
                        <strong>
                          {art.articleCode}: {art.title}
                        </strong>
                        <span className="ai-vec-tag">
                          {art.relevanceScore}% (Vec {art.vectorScore}%)
                        </span>
                      </div>
                      <p>{art.summary}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="ai-quad-text">
                  No high-confidence Knowledge Base article matched.
                </p>
              )}
            </div>

            {/* Box 4: Deterministic Verifier Gate Status */}
            <div className="ai-quad-card">
              <div className="ai-sub-heading">
                <ShieldCheck size={13} />
                4. Draft Verifier &amp; Guardrails
              </div>
              <div className="ai-verifier-list">
                {(draftVerification?.checks || []).map((c, idx) => (
                  <div key={idx} className="ai-verifier-item">
                    {c.passed ? (
                      <CheckCircle2 size={14} color="#059669" />
                    ) : (
                      <XCircle size={14} color="#dc2626" />
                    )}
                    <div>
                      <strong>{c.check}</strong>
                      <span> — {c.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="ai-db-footnote">
                Synthesizer: <code>{draftVerification?.provider}</code> &bull;
                Stage: <code>{agentContext.currentStage}</code>
              </div>
            </div>
          </div>

          {/* Human-in-the-Loop Pending Draft Approval Box */}
          {pendingDraft && (
            <div className="ai-draft-card" style={{ marginTop: '14px' }}>
              <div className="ai-draft-header">
                <span className="ai-pending-pill">
                  Stage 6: Pending Support Employee Approval
                </span>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Edit if needed — customer sees nothing until you approve
                </span>
              </div>

              <textarea
                rows={7}
                className="form-textarea"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
              />

              <div className="ai-draft-actions">
                <button
                  type="button"
                  className="btn-danger-outline"
                  onClick={() => onReject(pendingDraft._id)}
                  disabled={busy}
                >
                  <XCircle size={15} />
                  Reject Draft
                </button>
                <button
                  type="button"
                  className="btn-approve"
                  onClick={() => onApprove(pendingDraft._id, draftText)}
                  disabled={busy || !draftText.trim()}
                >
                  <CheckCircle2 size={15} />
                  {busy ? 'Sending...' : 'Approve & Send to Customer'}
                </button>
              </div>
            </div>
          )}

          {/* Persisted Global Context Execution Trace */}
          <div className="ai-trace-box" style={{ marginTop: '14px', marginBottom: 0 }}>
            <div className="ai-sub-heading">
              <Wrench size={13} />
              Persisted Global Context Trace (MongoDB `agentcontexts`)
            </div>
            <ul className="ai-trace-list">
              {trace.map((step, index) => (
                <li key={`${step.agentName}-${index}`}>
                  <code>
                    #{step.stepNumber} {step.agentName}
                  </code>
                  <span>
                    {step.summary}{' '}
                    {typeof step.durationMs === 'number' && (
                      <em style={{ color: '#94a3b8' }}>({step.durationMs}ms)</em>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <div className="ai-empty-hint">
          Click <strong>Run AI Support Agents</strong> to execute the 5-agent
          deterministic pipeline (<strong>Intake &amp; Split</strong> →{' '}
          <strong>Classify &amp; Route</strong> →{' '}
          <strong>Vector RAG History</strong> →{' '}
          <strong>Vector RAG Knowledge Base</strong> →{' '}
          <strong>Draft &amp; Verify</strong>) persisted in MongoDB{' '}
          <code>AgentContext</code>.
        </div>
      )}
    </div>
  );
};

export default AiDraftApprovalBox;
