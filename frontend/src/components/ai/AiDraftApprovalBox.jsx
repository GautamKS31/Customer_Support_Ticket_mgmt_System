import { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  XCircle,
  BookOpen,
  Wrench,
  Sparkles,
} from 'lucide-react';

const AiDraftApprovalBox = ({
  ticket,
  pendingDraft,
  busy = false,
  onRunTriage,
  onApprove,
  onReject,
}) => {
  const [draftText, setDraftText] = useState(pendingDraft?.body || '');

  useEffect(() => {
    setDraftText(pendingDraft?.body || '');
  }, [pendingDraft?._id, pendingDraft?.body]);

  const aiTriage = ticket?.aiTriage;
  const hasTrace = Boolean(aiTriage?.toolTrace?.length);
  const matchedArticles = aiTriage?.matchedArticles || [];

  return (
    <div className="ai-panel">
      <div className="ai-panel-header">
        <div className="ai-panel-title">
          <div className="ai-icon-badge">
            <Bot size={18} />
          </div>
          <div>
            <h3>Agentic AI Support Assistant</h3>
            <p>
              Checks ticket history, searches Knowledge Base articles, evaluates
              SLA urgency, and drafts replies for your approval.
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
            ? 'Running AI Tools...'
            : aiTriage?.ranAt
              ? 'Re-Run AI Triage'
              : 'Run AI Support Agent'}
        </button>
      </div>

      {/* Tool Execution Trace */}
      {hasTrace && (
        <div className="ai-trace-box">
          <div className="ai-sub-heading">
            <Wrench size={13} />
            AI Agent Tool Execution Trace ({aiTriage.provider || 'Agent'})
          </div>
          <ul className="ai-trace-list">
            {aiTriage.toolTrace.map((step, index) => (
              <li key={`${step.tool}-${index}`}>
                <code>{step.tool}()</code>
                <span>{step.summary}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Matched Knowledge Base Articles */}
      {matchedArticles.length > 0 && (
        <div className="ai-kb-box">
          <div className="ai-sub-heading">
            <BookOpen size={13} />
            Referenced Knowledge Base Articles
          </div>
          <div className="ai-kb-chips">
            {matchedArticles.map((art, idx) => (
              <span key={`${art.articleCode}-${idx}`} className="ai-kb-chip">
                <strong>{art.articleCode}</strong>: {art.title} (
                {art.relevanceScore}%)
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Human-in-the-Loop Pending Draft Approval */}
      {pendingDraft ? (
        <div className="ai-draft-card">
          <div className="ai-draft-header">
            <span className="ai-pending-pill">
              Pending Support Employee Approval
            </span>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Edit if needed before sending to the customer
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
      ) : (
        !hasTrace && (
          <div className="ai-empty-hint">
            Click <strong>Run AI Support Agent</strong> to automatically inspect
            this customer&apos;s ticket history for duplicates, look up relevant
            help articles, and draft a reply for your review.
          </div>
        )
      )}
    </div>
  );
};

export default AiDraftApprovalBox;
