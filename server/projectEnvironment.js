const EMPTY_PROJECT_IMAGE = 'alpine:3.20';
const WIDE_PROJECT_IMAGE = 'node:20-alpine';

const BASE_ALPINE_PACKAGES = [
  'bash',
  'ca-certificates',
  'coreutils',
  'curl',
  'findutils',
  'git',
  'grep',
  'gzip',
  'jq',
  'nano',
  'ncurses',
  'ncurses-terminfo-base',
  'nodejs',
  'npm',
  'openssh-client',
  'sed',
  'tar',
  'unzip',
  'vim',
  'wget',
  'zip'
];

const getProjectDockerImage = (type) => type === 'wide' ? WIDE_PROJECT_IMAGE : EMPTY_PROJECT_IMAGE;

const buildReadmeContent = (name, readme) => {
  const content = readme || '';
  return content.trim() ? content : `# ${name}\n`;
};

module.exports = {
  BASE_ALPINE_PACKAGES,
  EMPTY_PROJECT_IMAGE,
  WIDE_PROJECT_IMAGE,
  buildReadmeContent,
  getProjectDockerImage
};
