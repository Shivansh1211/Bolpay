import SockJS from 'sockjs-client';
import StompModule from 'stompjs/lib/stomp.js';

const Stomp = StompModule.Stomp;
let stopCurrent = null;
let connected = false;

export const connectWebSocket = (onMessage, vendorId, token, onConnection = () => {}) => {
  disconnectWebSocket();
  let stopped = false;
  let timer;
  let client;
  const configured = import.meta.env.VITE_WS_URL;
  const url = configured?.replace(/^wss:/, 'https:') || `${window.location.protocol}//${window.location.host}/ws`;
  const status = value => { connected = value; onConnection(value); };
  const retry = () => {
    if (stopped) return;
    status(false);
    clearTimeout(timer);
    timer = setTimeout(open, 3000);
  };
  const open = () => {
    if (stopped) return;
    try {
      client = Stomp.over(new SockJS(url));
      client.debug = () => {};
      client.connect({ Authorization: `Bearer ${token}` }, () => {
        if (stopped) { client.disconnect(); return; }
        status(true);
        client.subscribe(`/topic/vendor/${vendorId}`, message => {
          try { onMessage(JSON.parse(message.body)); } catch (error) { console.error(error); }
        });
      }, retry);
    } catch {
      retry();
    }
  };
  stopCurrent = () => {
    stopped = true;
    clearTimeout(timer);
    if (client?.connected) client.disconnect();
    connected = false;
  };
  open();
};

export const disconnectWebSocket = () => {
  stopCurrent?.();
  stopCurrent = null;
};
export const getWebSocketStatus = () => connected ? 'CONNECTED' : 'DISCONNECTED';
