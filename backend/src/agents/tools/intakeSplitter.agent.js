/**
 * Agent 1: Intake & Ticket Splitter Agent (Deterministic)
 * - Reads raw ticket fields from MongoDB
 * - Extracts error codes & key operational signals
 * - Detects if customer bundled multiple unrelated issues in one ticket
 *   (JSM / Jira-style ticket splitting recommendation)
 */

const ISSUE_DETECTORS = [
  {
    topic: 'Authentication / Login Failure',
    category: 'Login & Access',
    urgencyHint: '1 · Urgent',
    keywords: ['login', 'sign in', 'signin', '401', 'otp', 'password', 'locked out', 'session'],
  },
  {
    topic: 'Billing / Payment Charge',
    category: 'Billing',
    urgencyHint: '2 · High',
    keywords: ['billing', 'invoice', 'payment', 'charged', 'refund', 'card', 'subscription'],
  },
  {
    topic: 'Form Submission / Upload Error',
    category: 'Submission Error',
    urgencyHint: '2 · High',
    keywords: ['submission', 'submit', 'upload', 'attachment', '422', 'form error'],
  },
  {
    topic: 'Application Crash / Server Error',
    category: 'Bug / Crash',
    urgencyHint: '1 · Urgent',
    keywords: ['crash', 'freeze', 'blank screen', '500', 'outage', 'down'],
  },
  {
    topic: 'Account Settings / Profile Change',
    category: 'Account Settings',
    urgencyHint: '4 · Low',
    keywords: ['profile', 'settings', 'change email', 'update photo', 'preferences'],
  },
];

const runIntakeSplitterAgent = async (ticket) => {
  const combined = `${ticket.subject || ''} ${ticket.description || ''}`;
  const lower = combined.toLowerCase();

  // Extract explicit HTTP/error codes (e.g., 401, 403, 404, 422, 500, 502, 503)
  const errorCodes = [
    ...new Set(combined.match(/\b(400|401|403|404|408|422|429|500|502|503|504)\b/g) || []),
  ];

  // Detect distinct issue domains inside the single message
  const detectedIssues = ISSUE_DETECTORS.filter((detector) =>
    detector.keywords.some((kw) => lower.includes(kw))
  ).map((d) => ({
    topic: d.topic,
    category: d.category,
    urgencyHint: d.urgencyHint,
  }));

  const isMultiIssue = detectedIssues.length >= 2;

  const keySignals = [];
  if (lower.includes('twice') || lower.includes('again') || lower.includes('second time')) {
    keySignals.push('Repeat Occurrence');
  }
  if (errorCodes.length > 0) {
    keySignals.push(`Error Code: ${errorCodes.join(', ')}`);
  }
  if (ticket.channel === 'email') {
    keySignals.push('Email Channel');
  } else {
    keySignals.push('Web Portal Channel');
  }
  if (isMultiIssue) {
    keySignals.push(`Multi-Issue (${detectedIssues.length} topics)`);
  }

  const primaryTopic = detectedIssues[0]?.topic || ticket.category || 'Support Request';
  const oneLineSummary = `${ticket.customerName} reports ${primaryTopic.toLowerCase()}${
    errorCodes.length ? ` (HTTP ${errorCodes.join('/')})` : ''
  }${keySignals.includes('Repeat Occurrence') ? ' occurring repeatedly' : ''} via ${
    ticket.channel === 'email' ? 'Email' : 'Web Portal'
  }.`;

  const splitAnalysis = {
    isMultiIssue,
    detectedIssues,
    recommendation: isMultiIssue
      ? `Customer bundled ${detectedIssues.length} distinct issues (${detectedIssues
          .map((d) => d.category)
          .join(' + ')}). Recommend splitting into linked sub-tickets for separate team queues.`
      : 'Single focused issue detected — no ticket split required.',
  };

  return {
    ticketSummary: {
      oneLineSummary,
      extractedErrorCodes: errorCodes,
      keySignals,
    },
    splitAnalysis,
    traceSummary: isMultiIssue
      ? `Parsed ticket & detected ${detectedIssues.length} bundled issues (${detectedIssues
          .map((d) => d.category)
          .join(', ')}) for potential split.`
      : `Parsed single-issue ticket (${primaryTopic})${
          errorCodes.length ? ` with error code ${errorCodes.join(', ')}` : ''
        }.`,
  };
};

module.exports = { runIntakeSplitterAgent };
