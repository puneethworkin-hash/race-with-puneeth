const test = require('node:test');
const assert = require('node:assert/strict');
const { server, io } = require('../server');

function connect(url) {
  const ws = new WebSocket(url);
  const packets = [];
  const waiters = [];
  ws.addEventListener('message', event => {
    const packet = String(event.data);
    if (packet === '2') { ws.send('3'); return; }
    const index = waiters.findIndex(waiter => waiter.predicate(packet));
    if (index >= 0) waiters.splice(index, 1)[0].resolve(packet);
    else packets.push(packet);
  });
  const waitFor = (predicate, timeout = 5000) => {
    const index = packets.findIndex(predicate);
    if (index >= 0) return Promise.resolve(packets.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for Socket.IO packet')), timeout);
      waiters.push({ predicate, resolve: packet => { clearTimeout(timer); resolve(packet); } });
    });
  };
  const ready = waitFor(packet => packet.startsWith('0')).then(() => {
    ws.send('40');
    return waitFor(packet => packet.startsWith('40'));
  });
  return { ws, ready, waitFor, emit: (event, payload) => ws.send(`42${JSON.stringify([event, payload])}`) };
}

test('serves health and the page, then creates and joins a host-controlled Socket.IO race', async t => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => io.close(resolve)); });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const health = await fetch(`${baseUrl}/health`);
  assert.deepEqual(await health.json(), { ok: true });
  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /RACE WITH PUNEETH/);

  const host = connect(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  const guest = connect(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  t.after(() => { host.ws.close(); guest.ws.close(); });
  await Promise.all([host.ready, guest.ready]);

  host.emit('room:create', { name: 'Host', track: 'forest', car: 'ocean', laps: 2 });
  const created = JSON.parse((await host.waitFor(p => p.startsWith('42["room:created"'))).slice(2));
  const code = created[1].code;
  assert.equal(created[1].track, 'forest');

  guest.emit('room:join', { name: 'Guest', car: 'scarlet', code: code.toLowerCase() });
  const joined = JSON.parse((await guest.waitFor(p => p.startsWith('42["room:joined"'))).slice(2));
  assert.equal(joined[1].code, code);

  guest.emit('race:start', { code });
  const denied = JSON.parse((await guest.waitFor(p => p.startsWith('42["room:error"'))).slice(2));
  assert.match(denied[1], /Only the room host/);
  host.emit('race:start', { code });
  const started = JSON.parse((await host.waitFor(p => p.startsWith('42["race:started"'))).slice(2));
  assert.equal(started[0], 'race:started');
});
