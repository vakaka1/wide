const API_BASE = '/api';

function getHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('wide_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function request(method, path, body = null) {
  const options = {
    method,
    headers: getHeaders(),
  };
  if (body) {
    options.body = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${path}`, options);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed with status ${res.status}`);
  }
  return data;
}

// Status
export function checkStatus() {
  return request('GET', '/status');
}

// Init
export function initCompany({ companyName, adminName, adminEmail, adminPassword }) {
  return request('POST', '/init', { companyName, adminName, adminEmail, adminPassword });
}

// Auth
export function login({ email, password }) {
  return request('POST', '/auth/login', { email, password });
}

export function getMe() {
  return request('GET', '/auth/me');
}

export function changePassword({ currentPassword, newPassword }) {
  return request('POST', '/auth/change-password', { currentPassword, newPassword });
}

// Users
export function getUsers() {
  return request('GET', '/users');
}

export function createUser(data) {
  return request('POST', '/users', data);
}

export function updateUser(id, data) {
  return request('PUT', `/users/${id}`, data);
}

export function deleteUser(id) {
  return request('DELETE', `/users/${id}`);
}

// Groups
export function getGroups() {
  return request('GET', '/groups');
}

export function createGroup({ name, description }) {
  return request('POST', '/groups', { name, description });
}

export function updateGroup(id, data) {
  return request('PUT', `/groups/${id}`, data);
}

export function deleteGroup(id) {
  return request('DELETE', `/groups/${id}`);
}

export function addGroupMember(groupId, userId) {
  return request('POST', `/groups/${groupId}/members`, { userId });
}

export function removeGroupMember(groupId, userId) {
  return request('DELETE', `/groups/${groupId}/members/${userId}`);
}

// Roles
export function getRoles() {
  return request('GET', '/roles');
}

export function createRole({ name, description }) {
  return request('POST', '/roles', { name, description });
}

export function updateRole(id, data) {
  return request('PUT', `/roles/${id}`, data);
}

export function deleteRole(id) {
  return request('DELETE', `/roles/${id}`);
}

export function addRoleMember(roleId, userId) {
  return request('POST', `/roles/${roleId}/members`, { userId });
}

export function removeRoleMember(roleId, userId) {
  return request('DELETE', `/roles/${roleId}/members/${userId}`);
}

// Projects
export function getProjects() {
  return request('GET', '/projects');
}

export function getProjectContent(id) {
  return request('GET', `/projects/${id}/content`);
}

export function getProjectLogs(id) {
  return request('GET', `/projects/${id}/logs`);
}

export function createProject(data) {
  return request('POST', '/projects', data);
}

export function updateProject(id, data) {
  return request('PUT', `/projects/${id}`, data);
}

export function deleteProject(id) {
  return request('DELETE', `/projects/${id}`);
}

export function addProjectMember(projectId, userId) {
  return request('POST', `/projects/${projectId}/members`, { userId });
}

export function removeProjectMember(projectId, userId) {
  return request('DELETE', `/projects/${projectId}/members/${userId}`);
}

// Editor extensions
export function searchOpenVsxExtensions(hashedId, query) {
  return request('GET', `/editor/${hashedId}/extensions/search?q=${encodeURIComponent(query)}`);
}

export function getInstalledExtensions(hashedId) {
  return request('GET', `/editor/${hashedId}/extensions/installed`);
}

export function installOpenVsxExtension(hashedId, extension) {
  return request('POST', `/editor/${hashedId}/extensions/install`, extension);
}

export function uninstallEditorExtension(hashedId, extensionId) {
  return request('DELETE', `/editor/${hashedId}/extensions/${encodeURIComponent(extensionId)}`);
}

export function getEditorExtensionDetails(hashedId, extensionId) {
  return request('GET', `/editor/${hashedId}/extensions/${encodeURIComponent(extensionId)}/details`);
}

export function getEditorExtensionWebview(hashedId, extensionId, viewId) {
  return request('GET', `/editor/${hashedId}/extensions/${encodeURIComponent(extensionId)}/webview/${encodeURIComponent(viewId)}`);
}

// Filesystem browser (server-side, admin only)
export function browseFilesystem(dirPath) {
  return request('GET', `/filesystem/browse?path=${encodeURIComponent(dirPath)}`);
}

// Settings
export function getSettings() {
  return request('GET', '/settings');
}

export function updateSettings(data) {
  return request('POST', '/settings', data);
}
