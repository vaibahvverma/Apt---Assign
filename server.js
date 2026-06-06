import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import pool, { initDb } from './db.js';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static('public'));

// REST API Endpoints
app.get('/api/orders', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM orders ORDER BY id DESC');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/orders', async (req, res) => {
  const { customer_name, product_name, status } = req.body;
  if (!customer_name || !product_name || !status) {
    return res.status(400).json({ error: 'Missing customer_name, product_name, or status' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO orders (customer_name, product_name, status) VALUES ($1, $2, $3) RETURNING *',
      [customer_name, product_name, status]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!status) {
    return res.status(400).json({ error: 'Missing status' });
  }
  try {
    const result = await pool.query(
      'UPDATE orders SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('DELETE FROM orders WHERE id = $1 RETURNING *', [id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json({ message: 'Order deleted successfully', order: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Broadcast changes to all WebSocket clients
function broadcast(payload) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

// PostgreSQL Notification Listener
async function startPgListener() {
  let client;
  try {
    client = await pool.connect();
    
    client.on('error', (err) => {
      console.error('Database connection error in listener:', err);
      client.release();
      setTimeout(startPgListener, 5000);
    });

    client.on('notification', (msg) => {
      if (msg.channel === 'order_changes') {
        broadcast(msg.payload);
      }
    });

    await client.query('LISTEN order_changes');
    console.log('Successfully listening to PostgreSQL order_changes channel.');
  } catch (error) {
    console.error('Failed to connect PG listener client, retrying...', error);
    if (client) client.release();
    setTimeout(startPgListener, 5000);
  }
}

// Startup
const PORT = process.env.PORT || 3000;

async function bootstrap() {
  try {
    await initDb();
    
    // Start listening to PG triggers
    await startPgListener();

    // Start HTTP/WS Server
    server.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

bootstrap();
