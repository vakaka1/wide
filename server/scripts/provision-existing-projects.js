const { execFile } = require('child_process');
const util = require('util');
const prisma = require('../db');
const { BASE_ALPINE_PACKAGES } = require('../projectEnvironment');

const execFileAsync = util.promisify(execFile);

async function dockerExec(containerName, args) {
  return execFileAsync('docker', ['exec', containerName, ...args], {
    maxBuffer: 1024 * 1024
  });
}

async function main() {
  const projects = await prisma.project.findMany({
    where: {
      status: 'running',
      containerName: { not: null },
      type: { in: ['empty', 'git'] }
    },
    select: {
      id: true,
      name: true,
      containerName: true
    },
    orderBy: { id: 'asc' }
  });

  if (projects.length === 0) {
    console.log('No existing Alpine project containers found.');
    return;
  }

  for (const project of projects) {
    const label = `${project.name} (${project.containerName})`;
    try {
      console.log(`Provisioning ${label}...`);
      await dockerExec(project.containerName, [
        'sh',
        '-c',
        `apk update && apk add --no-cache ${BASE_ALPINE_PACKAGES.join(' ')}`
      ]);
      console.log(`Provisioned ${label}.`);
    } catch (err) {
      const message = err.stderr || err.stdout || err.message;
      console.error(`Failed to provision ${label}: ${message.trim()}`);
    }
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
