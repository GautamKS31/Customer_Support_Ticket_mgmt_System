/**
 * Seed Script: Inserts 10 duplicate spam tickets cloned from TKT-1011 ("Invoice is missing")
 * for the exact same customer (Gautam / gautam.k.s313@gmail.com) so you can test
 * the Support Staff 1-click "Merge Spam Duplicates" consolidation into ONE ticket!
 *
 * Run from backend/:
 *   node src/seed/seedData.js
 */
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { Ticket } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { ActivityLog } = require('../models/ActivityLog.model');

const DUPLICATE_COUNT = 10;

const runSeed = async () => {
  const ok = await connectDB();
  if (!ok) {
    console.error('Cannot seed: MongoDB Atlas connection failed. Check backend/.env.');
    process.exit(1);
  }

  try {
    // Use existing TKT-1011 as the base ticket, or fallback to the exact fields from Atlas
    const baseTicket = await Ticket.findOne({ ticketNumber: 'TKT-1011' }).lean();

    const customerId = baseTicket
      ? baseTicket.customer
      : new mongoose.Types.ObjectId('6b14eae629a09ae71edc3296');
    const customerName = baseTicket?.customerName || 'Gautam';
    const customerEmail = baseTicket?.customerEmail || 'gautam.k.s313@gmail.com';
    const subject = baseTicket?.subject || 'Invoice is missing';
    const description = baseTicket?.description || 'The billing invoice is missing..';
    const category = baseTicket?.category || 'Missing category';
    const channel = baseTicket?.channel || 'email';
    const priority = baseTicket?.priority || 'medium';
    const priorityLevel = baseTicket?.priorityLevel || 3;

    // Find highest current ticketNumber so we never hit a unique key error
    const allNumbers = await Ticket.find({}).select('ticketNumber').lean();
    let maxNum = 1011;
    for (const item of allNumbers) {
      const m = (item.ticketNumber || '').match(/TKT-(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }

    const createdNumbers = [];
    for (let i = 1; i <= DUPLICATE_COUNT; i += 1) {
      const nextNum = maxNum + i;
      const ticketNumber = `TKT-${nextNum}`;
      const now = new Date();
      const slaDueAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const ticket = await Ticket.create({
        ticketNumber,
        subject,
        description,
        category,
        channel,
        priority,
        priorityLevel,
        autoEscalated: false,
        escalationReason: '',
        status: 'open',
        resolution: 'none',
        customer: customerId,
        customerName,
        customerEmail,
        assignedTo: null,
        isPossibleDuplicate: Boolean(baseTicket),
        duplicateOf: baseTicket ? baseTicket._id : null,
        duplicateScore: baseTicket ? 100 : 0,
        duplicateReason: baseTicket
          ? `100% spam duplicate of ${baseTicket.ticketNumber} ("${subject}") from ${customerName} (${customerEmail}).`
          : '',
        slaDueAt,
        embedding: baseTicket?.embedding || [],
        embeddingProvider: baseTicket?.embeddingProvider || '',
      });

      await Message.create({
        ticket: ticket._id,
        sender: customerId,
        senderName: customerName,
        senderRole: 'customer',
        body: description,
        isInternalNote: false,
        isAiDraft: false,
        approvalStatus: 'none',
      });

      await ActivityLog.create({
        ticket: ticket._id,
        actor: customerId,
        actorName: customerName,
        actorRole: 'customer',
        action: 'TICKET_CREATED',
        details: `Seeded spam duplicate #${i} via Email ("${subject}").`,
      });

      createdNumbers.push(ticketNumber);
    }

    console.log(
      `Inserted ${createdNumbers.length} duplicate spam tickets for ${customerName} (${customerEmail}): ${createdNumbers.join(', ')}`
    );
    console.log(
      'Now open Support Agent -> Ticket Inbox and click "Merge Spam Duplicates" to consolidate all of them into ONE ticket!'
    );
  } catch (err) {
    console.error('Seed error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

runSeed();
