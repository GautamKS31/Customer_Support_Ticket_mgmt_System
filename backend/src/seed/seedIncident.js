/**
 * Seed Script: Simulates 4 DIFFERENT customers reporting ANY widespread outage.
 * Automatically runs the real-time Incident & Regression Spike Engine!
 *
 * Usage (from backend/):
 *   node src/seed/seedIncident.js
 *   node src/seed/seedIncident.js "Payment checkout failing with 502 error" "Billing"
 *   node src/seed/seedIncident.js "OTP verification emails not arriving on login" "Login & Access"
 */
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { User } = require('../models/User.model');
const { Ticket } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { ActivityLog } = require('../models/ActivityLog.model');
const { generateEmbedding } = require('../utils/embedding');
const incidentService = require('../services/incident.service');

const customSubject = process.argv[2] || 'Payment checkout failing with 502 error';
const customCategory = process.argv[3] || 'Billing';

const DEMO_CUSTOMERS = [
  {
    fullName: 'Priya Sharma',
    username: 'priya_cust',
    email: 'priya.sharma@demo.local',
    suffix: 'Happening for me since morning whenever I try to complete this action.',
  },
  {
    fullName: 'Arjun Nair',
    username: 'arjun_cust',
    email: 'arjun.nair@demo.local',
    suffix: 'Getting blocked right now — please check if the service is down.',
  },
  {
    fullName: 'Sneha Reddy',
    username: 'sneha_cust',
    email: 'sneha.reddy@demo.local',
    suffix: 'Tried on two browsers and still failing repeatedly.',
  },
  {
    fullName: 'Rohan Verma',
    username: 'rohan_cust',
    email: 'rohan.verma@demo.local',
    suffix: 'Urgent blocker for our team — needs immediate engineering fix.',
  },
];

const runSeedIncident = async () => {
  const ok = await connectDB();
  if (!ok) {
    console.error('MongoDB Atlas connection failed. Check IP whitelist & backend/.env.');
    process.exit(1);
  }

  try {
    const allNumbers = await Ticket.find({}).select('ticketNumber').lean();
    let maxNum = 1000;
    for (const item of allNumbers) {
      const m = (item.ticketNumber || '').match(/TKT-(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }

    const createdNumbers = [];

    for (let i = 0; i < DEMO_CUSTOMERS.length; i += 1) {
      const c = DEMO_CUSTOMERS[i];
      let userDoc = await User.findOne({ email: c.email });
      if (!userDoc) {
        userDoc = await User.create({
          fullName: c.fullName,
          username: c.username,
          email: c.email,
          password: 'Password123',
          role: 'customer',
        });
      }

      const ticketNumber = `TKT-${maxNum + i + 1}`;
      const description = `${customSubject}. ${c.suffix}`;
      const { embedding, provider } = await generateEmbedding(
        `${customSubject} ${customCategory} ${description}`
      );

      const ticket = await Ticket.create({
        ticketNumber,
        subject: customSubject,
        description,
        category: customCategory,
        channel: i % 2 === 0 ? 'web_portal' : 'email',
        priority: 'high',
        priorityLevel: 2,
        status: 'open',
        customer: userDoc._id,
        customerName: userDoc.fullName,
        customerEmail: userDoc.email,
        slaDueAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
        embedding,
        embeddingProvider: provider,
      });

      await Message.create({
        ticket: ticket._id,
        sender: userDoc._id,
        senderName: userDoc.fullName,
        senderRole: 'customer',
        body: description,
        isInternalNote: false,
        isAiDraft: false,
        approvalStatus: 'none',
      });

      await ActivityLog.create({
        ticket: ticket._id,
        actor: userDoc._id,
        actorName: userDoc.fullName,
        actorRole: 'customer',
        action: 'TICKET_CREATED',
        details: `Reported "${customSubject}" from distinct customer ${userDoc.email}.`,
      });

      const incResult = await incidentService.checkAndHandleIncidentOnTicketArrival(
        ticket._id
      );
      const tag = incResult
        ? ` -> [${incResult.action}: ${incResult.incident.incidentNumber}${
            incResult.incident.isRegression
              ? ` REGRESSION #${incResult.incident.recurrenceCount} of ${incResult.incident.previousIncidentNumber}`
              : ''
          }]`
        : ' -> [1st report — waiting for 2nd distinct customer]';

      createdNumbers.push(`${ticketNumber} (${userDoc.fullName})${tag}`);
    }

    console.log(`Seeded 4 cross-customer tickets for "${customSubject}" (${customCategory}):`);
    createdNumbers.forEach((line) => console.log(`  - ${line}`));
  } catch (err) {
    console.error('Seed incident error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

runSeedIncident();
