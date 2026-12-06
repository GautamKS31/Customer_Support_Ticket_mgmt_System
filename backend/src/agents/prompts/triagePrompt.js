const buildTriagePrompt = ({ ticket, historyResult, kbResult, urgencyAdvice }) => `
Incoming Support Ticket:
- Ticket #: ${ticket.ticketNumber}
- Customer: ${ticket.customerName} (${ticket.customerEmail})
- Subject: ${ticket.subject}
- Category: ${ticket.category}
- Priority: ${ticket.priorityLevel} (${ticket.priority.toUpperCase()})
- Channel: ${ticket.channel}
- Description: ${ticket.description}

Tool Result 1 — Ticket History & Duplicate Check:
${JSON.stringify(historyResult, null, 2)}

Tool Result 2 — Matched Knowledge Base Articles:
${JSON.stringify(kbResult, null, 2)}

Tool Result 3 — Urgency / SLA Signal Evaluation:
${JSON.stringify(urgencyAdvice, null, 2)}

Write a concise, empathetic customer reply (under 180 words) that:
- Acknowledges the customer by name and references ${ticket.ticketNumber}.
- If a prior similar ticket was found, explicitly mentions that ticket number so the customer knows we checked their history.
- Provides numbered resolution steps from the matched Knowledge Base article(s).
- Asks one clear next-step confirmation question.
Return ONLY the plain-text reply body (no markdown code fences).
`.trim();

module.exports = { buildTriagePrompt };
