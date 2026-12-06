const { PRIORITY_LEVEL_MAP } = require('../../models/Ticket.model');
const { evaluateUrgencySignals } = require('../../services/ticket.service');

/**
 * Agent 2: Classifier, Sentiment & Deterministic Routing Agent
 * Uses Global Context (ticketSummary + splitAnalysis) to deterministically assign:
 * - Intent
 * - Sentiment (Calm / Frustrated / Escalation Risk)
 * - Category & Routing Queue
 * - Priority Level (1..4) & Auto-Escalation flag
 */

const QUEUE_BY_CATEGORY = {
  'Login & Access': 'Identity & Access Team',
  Billing: 'Billing & Finance Ops',
  'Bug / Crash': 'Engineering Reliability',
  'Submission Error': 'Platform Intake Engineering',
  'Account Settings': 'Customer Success Desk',
  'Feature Request': 'Product Feedback Queue',
};

const runClassifierAgent = async (ticket, globalContext) => {
  const text = `${ticket.subject || ''} ${ticket.description || ''}`.toLowerCase();
  const urgencySignal = evaluateUrgencySignals(
    ticket.subject,
    ticket.description
  );

  // Determine Intent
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

  // Determine Sentiment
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

  const classification = {
    intent,
    sentiment,
    category,
    routingQueue,
    recommendedPriority,
    recommendedLevel,
    needsAutoEscalation,
    reason,
  };

  return {
    classification,
    traceSummary: `Intent: "${intent}" | Sentiment: ${sentiment} | Routed to: ${routingQueue} | Priority: ${recommendedLevel} (${recommendedPriority.toUpperCase()}).`,
  };
};

module.exports = { runClassifierAgent };
