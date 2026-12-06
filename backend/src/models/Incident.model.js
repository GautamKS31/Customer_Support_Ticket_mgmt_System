const mongoose = require('mongoose');

const INCIDENT_STATUSES = [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
];

const incidentSchema = new mongoose.Schema(
  {
    incidentNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Incident title is required'],
      trim: true,
      maxlength: [180, 'Title cannot exceed 180 characters'],
    },
    summary: {
      type: String,
      default: '',
      trim: true,
    },
    category: {
      type: String,
      default: 'Bug / Crash',
      trim: true,
    },
    severity: {
      type: String,
      enum: ['P1_CRITICAL', 'P2_HIGH'],
      default: 'P1_CRITICAL',
    },
    status: {
      type: String,
      enum: INCIDENT_STATUSES,
      default: 'investigating',
      index: true,
    },
    linkedTickets: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Ticket',
      },
    ],
    affectedCustomersCount: {
      type: Number,
      default: 0,
    },
    affectedCustomerEmails: {
      type: [String],
      default: [],
    },
    // Regression / Recurrence tracking (when a resolved outage comes back hours later)
    isRegression: {
      type: Boolean,
      default: false,
    },
    recurrenceCount: {
      type: Number,
      default: 1,
    },
    previousIncident: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
    },
    previousIncidentNumber: {
      type: String,
      default: '',
    },
    resolutionMessage: {
      type: String,
      default: '',
      trim: true,
    },
    createdByName: {
      type: String,
      default: 'Support Operations',
    },
    resolvedByName: {
      type: String,
      default: '',
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const Incident = mongoose.model('Incident', incidentSchema);

module.exports = { Incident, INCIDENT_STATUSES };
