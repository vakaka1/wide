export function normalizePermissions(permissions) {
  if (Array.isArray(permissions)) {
    return permissions.map(String).map(p => p.trim()).filter(Boolean);
  }

  if (typeof permissions === 'string') {
    return permissions.split(',').map(p => p.trim()).filter(Boolean);
  }

  return [];
}

export function hasPermission(user, required) {
  if (!required) return true;
  if (!user) return false;
  if (user.role === 'admin') return true;

  const permissions = normalizePermissions(user.permissions);
  if (permissions.includes('*') || permissions.includes('all')) return true;

  const requiredArray = Array.isArray(required) ? required : [required];
  return requiredArray.some(permission => permissions.includes(permission));
}
