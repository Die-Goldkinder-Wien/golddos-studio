import { openWorkspace } from './workspace.js';
import { serve } from './http.js';
import { diagnostic } from './diagnostics.js';

if (process.argv.length !== 3) {
  console.error('Usage: node local/start.js "/path/to/Content Project"');
  process.exitCode = 2;
} else {
  try {
    const workspace = await openWorkspace(process.argv[2]);
    const server = await serve(workspace);
    console.log(`GoldDOS Studio · ${workspace.name}\n${server.url}\nPress Ctrl+C to close the workspace.`);
    const stop = async () => { await server.close(); await workspace.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    const { code, message } = diagnostic(error);
    console.error(`${code}: ${message}`);
    process.exitCode = 1;
  }
}
