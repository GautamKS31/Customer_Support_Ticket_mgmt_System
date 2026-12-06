/**
 * Seed Script: Inserts 10 duplicate spam tickets with a custom subject/description
 * for the same customer (Gautam / gautam.k.s313@gmail.com):
 *   - Ticket #1 is the earliest primary Open ticket (stays OPEN after merge)
 *   - Tickets #2..#10 are duplicates of Ticket #1 (auto-merged & closed into #1!)
 *
 * Usage (from backend/):
 *   node src/seed/seedData.js
 *   node src/seed/seedData.js "Laptop problem" "My laptop is not starting and shows a black screen" 10
 */
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { Ticket } = require('../models/Ticket.model');
const { Message } = require('../models/Message.model');
const { ActivityLog } = require('../models/ActivityLog.model');
const { User } = require('../models/User.model');

const subject = process.argv[2] || 'Laptop problem';
const description =
  process.argv[3] ||
  'Laptop problem: my laptop keeps freezing and shutting down unexpectedly during work.';
const TOTAL_TICKETS = Math.max(2, parseInt(process.argv[4] || '10', 10));

const runSeed = async () => {
  const ok = await connectDB();
  if (!ok) {
    console.error('Cannot seed: MongoDB Atlas connection failed. Check backend/.env.');
    process.exit(1);
  }

  try {
    // Find existing customer Gautam in MongoDB
    const customerUser = await User.findOne({
      email: 'gautam.k.s313@gmail.com',
    }).lean();

    const customerId = customerUser
      ? customerUser._id
      : new mongoose.Types.ObjectId('6b14eae629a09ae71edc3296');
    const customerName = customerUser?.fullName || 'Gautam';
    const customerEmail = customerUser?.email || 'gautam.k.s313@gmail.com';

    // Find highest current ticketNumber
    const allNumbers = await Ticket.find({}).select('ticketNumber').lean();
    let maxNum = 1000;
    for (const item of allNumbers) {
      const m = (item.ticketNumber || '').match(/TKT-(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }

    let primaryTicket = null;
    const createdNumbers = [];
    const baseTime = Date.now();

    for (let i = 1; i <= TOTAL_TICKETS; i += 1) {
      const ticketNumber = `TKT-${maxNum + i}`;
      // Stagger createdAt by 1 second each so Ticket #1 is deterministically the earliest master
      const createdAt = new Date(baseTime + i * 1000);
      const slaDueAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);
      const isDup = i > 1;

      const ticket = await Ticket.create({
        ticketNumber,
        subject,
        description,
        category: 'Hardware / Laptop',
        channel: 'email',
        priority: 'medium',
        priorityLevel: 3,
        autoEscalated: false,
        escalationReason: '',
        status: 'open',
        resolution: 'none',
        customer: customerId,
        customerName,
        customerEmail,
        assignedTo: null,
        isPossibleDuplicate: isDup,
        duplicateOf: isDup ? primaryTicket._id : null,
        duplicateScore: isDup ? 100 : 0,
        duplicateReason: isDup
          ? `100% duplicate of ${primaryTicket.ticketNumber} ("${subject}") from ${customerName} (${customerEmail}).`
          : '',
        slaDueAt,
        createdAt,
        updatedAt: createdAt,
      });

      if (i === 1) {
        primaryTicket = ticket;
      }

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
        details: isDup
          ? `Duplicate #${i - 1} of ${primaryTicket.ticketNumber} ("${subject}") via Email.`
          : `Primary ticket raised via Email ("${subject}").`,
      });

      createdNumbers.push(ticketNumber);
    }

    console.log(`Seeded ${TOTAL_TICKETS} "${subject}" tickets for ${customerName} (${customerEmail}):`);
    console.log(`  Primary (will stay OPEN):  ${createdNumbers[0]}`);
    console.log(`  Duplicates (9 to merge):   ${createdNumbers.slice(1).join(', ')}`);
  } catch (err) {
    console.error('Seed error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

runSeed();
