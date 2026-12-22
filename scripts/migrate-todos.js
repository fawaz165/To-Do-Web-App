import mongoose from 'mongoose';
import { getMongoUri } from '../config/env.js';
import {
  isLegacyMigrationRequired,
  migrateLegacyEmbeddedTodos,
  restoreFromBackup,
} from '../services/migrationService.js';

function parseArgs(argv) {
  const args = {
    dryRun: argv.includes('--dry-run'),
    apply: argv.includes('--apply'),
    confirmMigration: argv.includes('--confirm-migration'),
    confirmRollback: argv.includes('--confirm-rollback'),
    backupDir: null,
    restoreDir: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--backup-dir' && argv[i + 1]) {
      args.backupDir = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--restore' && argv[i + 1]) {
      args.restoreDir = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function printUsage() {
  console.error(
    'Usage:\n' +
      '  node scripts/migrate-todos.js --dry-run\n' +
      '  node scripts/migrate-todos.js --apply --confirm-migration --backup-dir ./backups/migration\n' +
      '  node scripts/migrate-todos.js --restore ./backups/migration --confirm-rollback'
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.dryRun && !args.apply && !args.restoreDir) {
    printUsage();
    process.exit(1);
  }

  if (args.apply && (!args.confirmMigration || !args.backupDir)) {
    console.error(
      'Refusing to run mutating migration without explicit authorization (--confirm-migration) and a backup directory (--backup-dir <path>).'
    );
    printUsage();
    process.exit(1);
  }

  if (args.restoreDir && !args.confirmRollback) {
    console.error(
      'Refusing to restore database state without explicit authorization (--confirm-rollback).'
    );
    printUsage();
    process.exit(1);
  }

  await mongoose.connect(getMongoUri(), { serverSelectionTimeoutMS: 10000 });
  try {
    if (args.restoreDir) {
      const result = await restoreFromBackup(args.restoreDir);
      console.log('Restore complete:', JSON.stringify(result, null, 2));
      return;
    }

    const report = await migrateLegacyEmbeddedTodos({
      dryRun: args.dryRun,
      backupDir: args.backupDir,
    });
    const migrationStillRequired = await isLegacyMigrationRequired();
    console.log(
      'Migration report:',
      JSON.stringify({ ...report, migrationStillRequired }, null, 2)
    );
    if (report.errors.length > 0 || (!args.dryRun && migrationStillRequired)) {
      process.exitCode = 1;
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Migration command failed:', err.message);
  process.exit(1);
});
