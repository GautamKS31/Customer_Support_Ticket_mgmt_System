const {
  PRIORITY_LEVEL_MAP,
  TICKET_PRIORITIES,
} = require('../../models/Ticket.model');
const { evaluateUrgencySignals } = require('../../services/ticket.service');
const { callGeminiJson } = require('../../utils/geminiClient');

/**
 * Agent 2: Classifier, Sentiment & Deterministic Priority Router Agent
 * - Uses pretrained Gemini LLM (strict JSON, temperature 0.1) when GEMINI_API_KEY is configured
 * - Enforces one-way priority safety floor so urgent issues are never missed
 * - Falls back cleanly to deterministic rules when offline
 */

const QUEUE_BY_CATEGORY = {
  'Login & Access': 'Identity & Access Team',
  Billing: 'Billing & Finance Ops',
  'Bug / Crash': 'Engineering Reliability',
  'Submission Error': 'Platform Intake Engineering',
  'Account Settings': 'Customer Success Desk',
  'Feature Request': 'Product Feedback Queue',
};

const VALID_SENTIMENTS = ['Calm', 'Frustrated', 'Escalation Risk'];

const runDeterministicClassifier = (ticket, globalContext) => {
  const text = `${ticket.subject || ''} ${ticket.description || ''}`.toLowerCase();
  const urgencySignal = evaluateUrgencySignals(
    ticket.subject,
    ticket.description
  );

  let intent = 'General Support Inquiry';
  if (/(login|sign in|signin|401|otp|password|locked)/.test(text)) {
    intent = 'Authentication & Access Restoration';
  } else if (/(billing|invoice|payment|charge|refund)/.test(text)) {
    intent = 'Billing / Payment Resolution';
  } else if (/(submission|submit|upload|422|form)/.test(text)) {
    intent = 'Submission / Payload Failure';
  } else if (/(crash|freeze|500|blank|bug|outage)/.test(text)) {
    intent = 'Defect / Reliability Incident';
  } else if (/(update|status|waiting|eta|follow up)/.test(text)) {
    intent = 'Ticket Status Follow-Up';
  }

  let sentiment = 'Calm';
  if (
    /(angry|unacceptable|furious|worst|cancel|immediately|locked out|charged twice)/.test(
      text
    )
  ) {
    sentiment = 'Escalation Risk';
  } else if (
    /(twice|again|second time|still|frustrated|stuck|urgent|unable)/.test(text)
  ) {
    sentiment = 'Frustrated';
  }

  const category =
    ticket.category ||
    globalContext.splitAnalysis?.detectedIssues?.[0]?.category ||
    'Login & Access';

  const routingQueue = QUEUE_BY_CATEGORY[category] || 'General Support Desk';
  const currentLevel =
    PRIORITY_LEVEL_MAP[ticket.priority] || ticket.priorityLevel || 3;
  let recommendedPriority = ticket.priority || 'medium';
  let recommendedLevel = currentLevel;
  let needsAutoEscalation = false;
  let reason = `Confirmed Priority ${currentLevel} (${recommendedPriority.toUpperCase()}) for ${routingQueue}.`;

  if (urgencySignal && urgencySignal.recommendedLevel < recommendedLevel) {
    recommendedPriority = urgencySignal.recommendedPriority;
    recommendedLevel = urgencySignal.recommendedLevel;
    needsAutoEscalation = true;
    reason = urgencySignal.reason;
  } else if (sentiment === 'Escalation Risk' && recommendedLevel > 1) {
    recommendedPriority = 'urgent';
    recommendedLevel = 1;
    needsAutoEscalation = true;
    reason = 'Escalated to Priority 1 due to high customer escalation risk.';
  }

  return {
    classification: {
      intent,
      sentiment,
      category,
      routingQueue,
      recommendedPriority,
      recommendedLevel,
      needsAutoEscalation,
      reason,
    },
    traceSummary: `[Rule Fallback] Intent: "${intent}" | Sentiment: ${sentiment} | Queue: ${routingQueue} | Priority: ${recommendedLevel} (${recommendedPriority.toUpperCase()}).`,
  };
};

const runClassifierAgent = async (ticket, globalContext) => {
  const currentLevel =
    PRIORITY_LEVEL_MAP[ticket.priority] || ticket.priorityLevel || 3;

  const llmResult = await callGeminiJson({
    systemPrompt: `You are Agent 2 (Classifier, Sentiment & Priority Router) in a deterministic Customer Support pipeline.
Analyze the ticket's true business urgency and sentiment (do NOT rely only on exact keywords).
Priority scale:
- urgent (level 1): Account lockout, login failure, payment double-charge, outage, security issue, team blocked
- high (level 2): Major feature broken, recurring failure, submission/upload blocker
- medium (level 3): Standard issue with workaround
- low (level 4): General question, profile tweak, feature request

Return ONLY valid JSON matching this exact schema:
{
  "intent": "concise 3-5 word intent",
  "sentiment": "Calm | Frustrated | Escalation Risk",
  "category": "best matching category",
  "routingQueue": "Identity & Access Team | Billing & Finance Ops | Engineering Reliability | Platform Intake Engineering | Customer Success Desk | Product Feedback Queue | General Support Desk",
  "recommendedPriority": "urgent | high | medium | low",
  "reason": "1 concise sentence explaining why this priority and queue were chosen"
}`,
    userPrompt: `Subject: ${ticket.subject}
Description: ${ticket.description}
Customer Selected Priority: ${ticket.priority} (level ${currentLevel})
Customer Selected Category: ${ticket.category}
Agent 1 Summary: ${globalContext.ticketSummary?.oneLineSummary || ''}`,
    temperature: 0.1,
    maxOutputTokens: 350,
  });

  if (llmResult?.data?.recommendedPriority) {
    const d = llmResult.data;
    const rawPri = String(d.recommendedPriority).toLowerCase().trim();
    const recommendedPriority = TICKET_PRIORITIES.includes(rawPri)
      ? rawPri
      : ticket.priority || 'medium';
    const recommendedLevel = PRIORITY_LEVEL_MAP[recommendedPriority] || 3;
    const sentiment = VALID_SENTIMENTS.includes(d.sentiment)
      ? d.sentiment
      : 'Calm';
    const category = String(d.category || ticket.category || 'Login & Access').trim();
    const routingQueue =
      String(d.routingQueue || QUEUE_BY_CATEGORY[category] || 'General Support Desk').trim();

    // One-way escalation check (LLM can escalate upward, never silently downgrade a customer's Urgent ticket)
    const needsAutoEscalation = recommendedLevel < currentLevel;
    const finalPriority = needsAutoEscalation
      ? recommendedPriority
      : ticket.priority || recommendedPriority;
    const finalLevel = PRIORITY_LEVEL_MAP[finalPriority] || currentLevel;

    const classification = {
      intent: String(d.intent || 'General Support Inquiry'),
      sentiment,
      category,
      routingQueue,
      recommendedPriority: finalPriority,
      recommendedLevel: finalLevel,
      needsAutoEscalation,
      reason: `[${llmResult.model}] ${String(d.reason || 'Classified via pretrained Gemini model.')}`,
    };

    return {
      classification,
      traceSummary: `[${llmResult.model}] Intent: "${classification.intent}" | Sentiment: ${sentiment} | Queue: ${routingQueue} | Priority: ${finalLevel} (${finalPriority.toUpperCase()}).`,
    };
  }

  return runDeterministicClassifier(ticket, globalContext);
};

module.exports = { runClassifierAgent };
