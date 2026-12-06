const fs = require('fs');
const path = require('path');

function collectFiles(rootDir, extensions) {
  const results = [];
  if (!fs.existsSync(rootDir)) return results;

  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'build') continue;
      results.push(...collectFiles(fullPath, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('RPC contract across Edge Functions, frontend, and SQL migrations', () => {
  test('every .rpc() and /rest/v1/rpc/ call has a matching public SQL function in supabase/migrations/', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const migrationsDir = path.join(repoRoot, 'supabase', 'migrations');
    const functionsDir = path.join(repoRoot, 'supabase', 'functions');
    const srcDir = path.join(repoRoot, 'src');

    const sqlFiles = collectFiles(migrationsDir, ['.sql']).sort();
    expect(sqlFiles.length).toBeGreaterThan(0);

    const definedPublicFunctions = new Set();
    const createFnRegex = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-zA-Z0-9_]+)\s*\(/gi;

    for (const file of sqlFiles) {
      const content = fs.readFileSync(file, 'utf8');
      createFnRegex.lastIndex = 0;
      let match;
      while ((match = createFnRegex.exec(content)) !== null) {
        definedPublicFunctions.add(match[1]);
      }
    }

    const codeFiles = [
      ...collectFiles(functionsDir, ['.ts', '.tsx', '.js', '.jsx']),
      ...collectFiles(srcDir, ['.ts', '.tsx', '.js', '.jsx']).filter(
        (filePath) => !/\.test\.[jt]sx?$/i.test(filePath),
      ),
    ];

    const rpcCalls = new Map();
    const recordCall = (fnName, relLocation) => {
      if (!rpcCalls.has(fnName)) {
        rpcCalls.set(fnName, []);
      }
      rpcCalls.get(fnName).push(relLocation);
    };

    const dotRpcRegex = /\.rpc\(\s*(['"`])([a-zA-Z0-9_]+)\1/g;
    const restRpcRegex = /\/rest\/v1\/rpc\/([a-zA-Z0-9_]+)/g;

    for (const file of codeFiles) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      const relPath = path.relative(repoRoot, file).replace(/\\/g, '/');

      lines.forEach((line, idx) => {
        for (const regex of [dotRpcRegex, restRpcRegex]) {
          regex.lastIndex = 0;
          let match;
          while ((match = regex.exec(line)) !== null) {
            const fnName = regex === dotRpcRegex ? match[2] : match[1];
            recordCall(fnName, `${relPath}:${idx + 1}`);
          }
        }
      });
    }

    expect(rpcCalls.size).toBeGreaterThan(0);

    const missingDefinitions = [];
    for (const [fnName, callers] of rpcCalls.entries()) {
      if (!definedPublicFunctions.has(fnName)) {
        missingDefinitions.push(`${fnName} (called at ${callers.join(', ')})`);
      }
    }

    expect(missingDefinitions).toEqual([]);
  });

  test('migration 023 attach_payment_screenshot_tx stages REJECTED registrations in pending_screenshot_path and preserves REJECTED payments', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const mig023 = fs.readFileSync(
      path.join(
        repoRoot,
        'supabase',
        'migrations',
        '20261207000023_harden_screenshot_tx_and_payment_settings_grants.sql',
      ),
      'utf8',
    );
    expect(mig023).toMatch(/AND\s+status\s+IN\s*\(\s*'PENDING_VERIFICATION'\s*,\s*'VERIFIED'\s*\)/i);
    expect(mig023).toMatch(/SET\s+pending_screenshot_path\s*=\s*v_clean_shot/i);
    expect(mig023).toMatch(/REVOKE\s+ALL\s+ON\s+TABLE\s+public\.payment_settings\s+FROM\s+(?:PUBLIC,\s*)?anon,\s*authenticated/i);
    expect(mig023).toMatch(/GRANT\s+SELECT\s+ON\s+TABLE\s+public\.payment_settings\s+TO\s+authenticated/i);
  });
});
