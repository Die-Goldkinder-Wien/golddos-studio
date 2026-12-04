import { openWorkspace } from './workspace.js';
import { serve } from './http.js';
import { diagnostic } from './diagnostics.js';
import { loadEngine } from './engine.js';

if (process.argv.length !== 3) {
  console.error('Usage: [GOLDDOS_ENGINE=/path/to/engine-release] node local/start.js "/path/to/Content Project"');
  process.exitCode = 2;
} else {
  try {
    const engine = process.env.GOLDDOS_ENGINE ? await loadEngine(process.env.GOLDDOS_ENGINE) : null;
    const workspace = await openWorkspace(process.argv[2]);
    const server = await serve(workspace, engine, {
      exportDirectory: process.env.GOLDDOS_EXPORT_DIR, host: process.env.GOLDDOS_HOST, port: process.env.GOLDDOS_PORT
    });
    console.log(`GoldDOS Studio · ${workspace.name}\nListening on ${server.binding}\n${server.url}\nPress Ctrl+C to close the workspace.`);
    const stop = async () => { await server.close(); await workspace.close(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    const { code, message } = diagnostic(error);
    console.error(`${code}: ${message}`);
    process.exitCode = 1;
  }
}
