import { spawn } from 'child_process';
import axios from 'axios';

const PORT = process.env.PORT || 3002;
const SERVER_CMD = 'node';
const SERVER_ARGS = ['src/server.js'];

function waitForServer(url, timeout = 10000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    (function ping() {
      axios.get(url).then(() => resolve()).catch(() => {
        if (Date.now() - start > timeout) return reject(new Error('Server did not start in time'));
        setTimeout(ping, 200);
      });
    })();
  });
}

async function run() {
  const wantMock = process.env.MOCK_OPENAI === 'true';
  console.log(`Starting server on port ${PORT} (mock mode=${wantMock})`);
  const env = { ...process.env, PORT: String(PORT) };
  if (wantMock) env.MOCK_OPENAI = 'true';
  if (process.env.FORCE_OPENAI_FAIL === 'true') env.FORCE_OPENAI_FAIL = 'true';
  const child = spawn(SERVER_CMD, SERVER_ARGS, { env, stdio: ['ignore', 'pipe', 'pipe'] });

  child.stdout.on('data', d => process.stdout.write(`[server] ${d}`));
  child.stderr.on('data', d => process.stderr.write(`[server:err] ${d}`));

  try {
    await waitForServer(`http://localhost:${PORT}/`, 10000);
    console.log('Server is up — running smoke tests...');

    const root = await axios.get(`http://localhost:${PORT}/`);
    console.log('GET / ->', JSON.stringify(root.data, null, 2));

    const evalBody = { text: 'Candidate says: I would normalize the database and add indexes for performance.' };
    const evalRes = await axios.post(`http://localhost:${PORT}/evaluate-answer`, evalBody);
    console.log('POST /evaluate-answer ->', JSON.stringify(evalRes.data, null, 2));

    if (process.env.FORCE_OPENAI_FAIL === 'true') {
      const e = evalRes.data;
      if (e && e.fallback) console.log('Fallback verified for /evaluate-answer');
      else console.error('Expected fallback for /evaluate-answer but did not receive it');
    }

    const rankBody = { candidates: ['Candidate says: A clear answer with examples.', 'Candidate says: Vague answer.'] };
    const rankRes = await axios.post(`http://localhost:${PORT}/rank-candidates`, rankBody);
    console.log('POST /rank-candidates ->', JSON.stringify(rankRes.data, null, 2));

    if (process.env.FORCE_OPENAI_FAIL === 'true') {
      const anyFallback = rankRes.data.results.some(r => r.fallback === true);
      if (anyFallback) console.log('Fallback verified for /rank-candidates');
      else console.error('Expected fallback in /rank-candidates but none found');
    }

  } catch (err) {
    console.error('Smoke tests failed:', err.message || err);
  } finally {
    console.log('Stopping server...');
    child.kill();
    process.exit(0);
  }
}

run();
