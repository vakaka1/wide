const prisma = require('../db');

/**
 * Middleware to check if the user has a specific permission.
 * Admins implicitly have all permissions.
 */
function requirePermission(requiredPermission) {
  return async (req, res, next) => {
    try {
      // 1. Admins have all permissions
      if (req.user && req.user.role === 'admin') {
        return next();
      }

      // 2. Fetch user's direct roles
      const directRoles = await prisma.roleMember.findMany({
        where: { userId: req.user.id },
        include: { role: true }
      });

      // 3. Fetch user's group-based roles
      const groupRoles = await prisma.groupMember.findMany({
        where: { userId: req.user.id },
        include: {
          group: {
            include: {
              roles: {
                include: {
                  role: true
                }
              }
            }
          }
        }
      });

      const allRoles = [...directRoles.map(dr => dr.role)];
      groupRoles.forEach(gm => {
        gm.group.roles.forEach(gr => {
          if (!allRoles.some(r => r.id === gr.role.id)) {
            allRoles.push(gr.role);
          }
        });
      });

      // 4. Check if any of the roles have the required permission or a wildcard
      for (const role of allRoles) {
        const permissions = role.permissions || '';
        const permsArray = permissions.split(',').map(p => p.trim());
        
        if (permsArray.includes('*') || permsArray.includes('all') || permsArray.includes(requiredPermission)) {
          return next();
        }
      }

      // If we reach here, permission denied
      return res.status(403).json({ error: `Permission denied. Requires: ${requiredPermission}` });
    } catch (err) {
      console.error('Permission check error:', err);
      return res.status(500).json({ error: 'Internal server error during permission check' });
    }
  };
}

/**
 * Fetches all unique permissions for a given user, including inherited ones.
 */
async function getPermissions(userId, userRole) {
  if (userRole === 'admin') {
    return ['*'];
  }

  const directRoles = await prisma.roleMember.findMany({
    where: { userId },
    include: { role: true }
  });

  const groupRoles = await prisma.groupMember.findMany({
    where: { userId },
    include: {
      group: {
        include: {
          roles: {
            include: {
              role: true
            }
          }
        }
      }
    }
  });

  const allRoles = [...directRoles.map(dr => dr.role)];
  groupRoles.forEach(gm => {
    gm.group.roles.forEach(gr => {
      if (!allRoles.some(r => r.id === gr.role.id)) {
        allRoles.push(gr.role);
      }
    });
  });

  const allPerms = new Set();
  allRoles.forEach(role => {
    const permissions = role.permissions || '';
    permissions.split(',').forEach(p => {
      const trimmed = p.trim();
      if (trimmed) allPerms.add(trimmed);
    });
  });

  return Array.from(allPerms);
}

module.exports = { requirePermission, getPermissions };
