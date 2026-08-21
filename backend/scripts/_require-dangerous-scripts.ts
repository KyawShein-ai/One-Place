/**
 * Ops scripts that mutate live data must opt in explicitly.
 * Usage: import './_require-dangerous-scripts.js' as first import.
 */
if (process.env.ALLOW_DANGEROUS_SCRIPTS !== '1') {
  console.error(
    'Refusing to run: set ALLOW_DANGEROUS_SCRIPTS=1 to acknowledge live-data mutation risk.',
  );
  process.exit(1);
}

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run dangerous scripts when NODE_ENV=production.');
  process.exit(1);
}
