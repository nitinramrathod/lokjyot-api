const ActivityLog = require('../../models/activityLog.model');

const logActivity = async ({ user, action, entityType, entityId = null, summary = '' }) => {
  try {
    if (!user?.userId || !action || !entityType) return;
    await ActivityLog.create({
      actor: user.userId,
      actorName: user.name || user.email || 'Staff',
      actorRole: user.role || 'admin',
      action,
      entityType,
      entityId: entityId || undefined,
      summary: String(summary || '').slice(0, 500),
    });
  } catch {
    // Non-blocking audit log
  }
};

module.exports = { logActivity };
