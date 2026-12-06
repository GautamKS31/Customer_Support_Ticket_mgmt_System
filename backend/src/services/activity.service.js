const mongoose = require('mongoose');
const { ActivityLog } = require('../models/ActivityLog.model');

const logActivity = async ({
  ticketId,
  actor = null,
  actorName = 'System',
  actorRole = 'system',
  action,
  details = '',
}) => {
  const actorId =
    actor && mongoose.Types.ObjectId.isValid(actor) ? actor : null;

  return ActivityLog.create({
    ticket: ticketId,
    actor: actorId,
    actorName,
    actorRole,
    action,
    details,
  });
};

const getTicketActivities = async (ticketId) =>
  ActivityLog.find({ ticket: ticketId }).sort({ createdAt: -1 }).lean();

module.exports = {
  logActivity,
  getTicketActivities,
};
