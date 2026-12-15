const ActivityLog = require('../models/activityLog.model');

const getActivityLogs = async (request, reply) => {
  try {
    const { entityType, action, page = 1, limit = 30 } = request.query;
    const query = {};
    if (entityType) query.entityType = entityType;
    if (action) query.action = action;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 30));
    const skip = (pageNum - 1) * limitNum;

    const [logs, total] = await Promise.all([
      ActivityLog.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      ActivityLog.countDocuments(query),
    ]);

    return reply.status(200).send({
      data: logs,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch activity logs.' });
  }
};

module.exports = { getActivityLogs };
