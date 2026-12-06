const { callGeminiJson } = require('../../utils/geminiClient');

/**
 * Agent 1: Intake & Ticket Splitter Agent
 * - Uses pretrained Gemini LLM (strict JSON, temperature 0.1) when GEMINI_API_KEY is configured
 * - Falls back cleanly to deterministic rule-based extraction when offline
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

const runDeterministicIntake = (ticket) => {
  const combined = `${ticket.subject || ''} ${ticket.description || ''}`;
  const lower = combined.toLowerCase();

  const errorCodes = [
    ...new Set(
      combined.match(/\b(400|401|403|404|408|422|429|500|502|503|504)\b/g) || []
    ),
  ];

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
  if (errorCodes.length > 0) keySignals.push(`Error Code: ${errorCodes.join(', ')}`);
  keySignals.push(ticket.channel === 'email' ? 'Email Channel' : 'Web Portal Channel');
  if (isMultiIssue) keySignals.push(`Multi-Issue (${detectedIssues.length} topics)`);

  const primaryTopic = detectedIssues[0]?.topic || ticket.category || 'Support Request';
  const oneLineSummary = `${ticket.customerName} reports ${primaryTopic.toLowerCase()}${
    errorCodes.length ? ` (HTTP ${errorCodes.join('/')})` : ''
  }${keySignals.includes('Repeat Occurrence') ? ' occurring repeatedly' : ''} via ${
    ticket.channel === 'email' ? 'Email' : 'Web Portal'
  }.`;

  return {
    ticketSummary: { oneLineSummary, extractedErrorCodes: errorCodes, keySignals },
    splitAnalysis: {
      isMultiIssue,
      detectedIssues,
      recommendation: isMultiIssue
        ? `Customer bundled ${detectedIssues.length} distinct issues (${detectedIssues
            .map((d) => d.category)
            .join(' + ')}). Recommend splitting into linked sub-tickets for separate team queues.`
        : 'Single focused issue detected — no ticket split required.',
    },
    traceSummary: `[Rule Fallback] ${
      isMultiIssue
        ? `Detected ${detectedIssues.length} bundled issues (${detectedIssues
            .map((d) => d.category)
            .join(', ')}).`
        : `Parsed single-issue ticket (${primaryTopic}).`
    }`,
  };
};

const runIntakeSplitterAgent = async (ticket) => {
  const llmResult = await callGeminiJson({
    systemPrompt: `You are Agent 1 (Intake & Ticket Splitter) in a deterministic Customer Support pipeline.
Return ONLY valid JSON matching this exact schema:
{
  "oneLineSummary": "1 concise sentence summarizing the customer's issue",
  "extractedErrorCodes": ["401"],
  "keySignals": ["Repeat Occurrence", "Web Portal Channel"],
  "isMultiIssue": true or false,
  "detectedIssues": [
    { "topic": "short topic name", "category": "Login & Access | Billing | Bug / Crash | Submission Error | Account Settings | Feature Request | Other", "urgencyHint": "1 · Urgent | 2 · High | 3 · Medium | 4 · Low" }
  ],
  "recommendation": "clear recommendation on whether to split into linked sub-tickets"
}`,
    userPrompt: `Customer: ${ticket.customerName}
Channel: ${ticket.channel}
Category: ${ticket.category}
Subject: ${ticket.subject}
Description: ${ticket.description}`,
    temperature: 0.1,
    maxOutputTokens: 450,
  });

  if (llmResult?.data?.oneLineSummary) {
    const d = llmResult.data;
    const detectedIssues = Array.isArray(d.detectedIssues)
      ? d.detectedIssues.slice(0, 4).map((i) => ({
          topic: String(i.topic || 'Support Issue'),
          category: String(i.category || ticket.category || 'Other'),
          urgencyHint: String(i.urgencyHint || '3 · Medium'),
        }))
      : [];
    const isMultiIssue = Boolean(d.isMultiIssue) && detectedIssues.length >= 2;

    return {
      ticketSummary: {
        oneLineSummary: String(d.oneLineSummary),
        extractedErrorCodes: Array.isArray(d.extractedErrorCodes)
          ? d.extractedErrorCodes.map(String)
          : [],
        keySignals: Array.isArray(d.keySignals) ? d.keySignals.map(String) : [],
      },
      splitAnalysis: {
        isMultiIssue,
        detectedIssues,
        recommendation:
          String(d.recommendation || '') ||
          (isMultiIssue
            ? `Customer bundled ${detectedIssues.length} distinct issues. Recommend splitting into linked sub-tickets.`
            : 'Single focused issue detected — no split required.'),
      },
      traceSummary: `[${llmResult.model}] ${
        isMultiIssue
          ? `Detected ${detectedIssues.length} bundled issues (${detectedIssues
              .map((i) => i.category)
              .join(', ')}) for potential split.`
          : `Summarized single-issue ticket via pretrained LLM.`
      }`,
    };
  }

  return runDeterministicIntake(ticket);
};

module.exports = { runIntakeSplitterAgent };
