import WebSocket from 'ws';
import dotenv from 'dotenv';

dotenv.config();

const PORT = process.env.PORT || 3000;
const WS_URL = `ws://localhost:${PORT}`;

function connect() {
  console.log(`Connecting to WebSocket server at ${WS_URL}...`);
  const ws = new WebSocket(WS_URL);

  ws.on('open', () => {
    console.log('Connected to server. Watching database events in real-time...\n');
  });

  ws.on('message', (data) => {
    try {
      const event = JSON.parse(data.toString());
      const { operation, data: order } = event;

      const timestamp = new Date(order.updated_at || new Date()).toLocaleTimeString();
      let emoji = '🔔';
      
      switch (operation) {
        case 'INSERT':
          emoji = '🟢 [INSERT]';
          break;
        case 'UPDATE':
          emoji = '🟡 [UPDATE]';
          break;
        case 'DELETE':
          emoji = '🔴 [DELETE]';
          break;
      }

      console.log(`[${timestamp}] ${emoji} Order #${order.id}`);
      console.log(`  Customer: ${order.customer_name}`);
      console.log(`  Product:  ${order.product_name}`);
      console.log(`  Status:   ${order.status.toUpperCase()}`);
      console.log('--------------------------------------------------');
    } catch (error) {
      console.error('Failed to parse message:', error.message);
    }
  });

  ws.on('close', () => {
    console.log('Connection closed. Retrying in 3 seconds...');
    setTimeout(connect, 3000);
  });

  ws.on('error', (error) => {
    console.error('WebSocket connection error:', error.message);
    ws.close();
  });
}

connect();
