export function connect(url, onNotification, onClose) {
  const endpoint = new URL(url, document.baseURI);
  if (endpoint.protocol === 'http:') endpoint.protocol = 'ws:';
  if (endpoint.protocol === 'https:') endpoint.protocol = 'wss:';
  const socket = new WebSocket(endpoint);
  socket.binaryType = 'arraybuffer';
  const pending = new Map();
  let nextId = 0;

  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => socket.close(), 15000);
    socket.addEventListener('open', () => {
      clearTimeout(timeout);
      resolve();
    }, { once: true });
    socket.addEventListener('close', () => {
      clearTimeout(timeout);
      reject(new Error('Could not connect to the CgScript language server.'));
    }, { once: true });
  });

  function send(message) {
    socket.send(JSON.stringify({ jsonrpc: '2.0', ...message }));
  }

  socket.addEventListener('message', event => {
    const message = JSON.parse(typeof event.data === 'string'
      ? event.data : new TextDecoder().decode(event.data));
    if (message.method) {
      if (message.id != null) {
        send({ id: message.id, error: { code: -32601, message: 'Method not supported' } });
      } else {
        onNotification(message.method, message.params);
      }
      return;
    }
    pending.get(message.id)?.finish(message.error, message.result);
  });

  socket.addEventListener('close', () => {
    for (const entry of pending.values()) entry.finish({ message: 'CgScript language server disconnected.' });
    onClose();
  });

  return {
    ready,
    notify(method, params) {
      if (socket.readyState === WebSocket.OPEN) send({ method, params });
    },
    request(method, params, token) {
      if (token?.isCancellationRequested || socket.readyState !== WebSocket.OPEN) return Promise.resolve(null);
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const finish = (error, result) => {
          pending.delete(id);
          clearTimeout(timer);
          subscription?.dispose();
          if (error) reject(new Error(error.message));
          else resolve(result);
        };
        const cancel = () => {
          if (socket.readyState === WebSocket.OPEN) send({ method: '$/cancelRequest', params: { id } });
        };
        const timer = setTimeout(() => {
          cancel();
          finish({ message: `CgScript request timed out: ${method}` });
        }, 15000);
        const subscription = token?.onCancellationRequested(() => {
          cancel();
          finish(null, null);
        });
        pending.set(id, { finish });
        send({ id, method, params });
      });
    },
    close: () => socket.close()
  };
}
