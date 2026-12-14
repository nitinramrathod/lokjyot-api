const ROLE_ALIASES = {
  publisher: 'writer',
};

const normalizeRole = (role) => ROLE_ALIASES[role] || role;

/**
 * RBAC preHandler factory.
 * Usage: { preHandler: [fastify.authenticate, requireRoles('admin', 'editor')] }
 */
const requireRoles = (...allowedRoles) => {
  const normalizedAllowed = new Set(allowedRoles.map(normalizeRole));

  return async (request, reply) => {
    const user = request.user;
    if (!user || !user.role) {
      return reply.status(401).send({ message: 'Unauthorized access' });
    }

    const userRole = normalizeRole(user.role);
    if (!normalizedAllowed.has(userRole)) {
      return reply.status(403).send({
        message: 'Forbidden: insufficient permissions for this action.',
      });
    }
  };
};

module.exports = {
  requireRoles,
  normalizeRole,
};
