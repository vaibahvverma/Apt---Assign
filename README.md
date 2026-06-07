# Real-Time Database Event Propagation System

This repository contains a lightweight, real-time database event propagation system. It listens for changes (`INSERT`, `UPDATE`, `DELETE`) on an `orders` table in PostgreSQL and pushes updates instantly to connected clients (both browser-based and CLI) using WebSockets.

The implementation is written in Node.js (ES Modules) using PostgreSQL triggers and native `LISTEN` / `NOTIFY` mechanisms, avoiding any client-side or backend polling.

---

## Architecture & Design Decisions

### 1. Database Triggers & `LISTEN` / `NOTIFY` vs. Alternatives
Instead of polling the database from the backend server (which is inefficient and doesn't scale) or relying on application-level hook events, this system uses native PostgreSQL Triggers combined with the `LISTEN` / `NOTIFY` protocol.

* **Why Triggers over Application hooks?** 
  If we were to publish WebSocket events only inside the Express route handlers (e.g., `app.post('/api/orders', ...)`), we would fail to capture data changes that happen outside the application context. If an administrator runs an SQL query in a database CLI, or if a separate cron job, microservice, or serverless function updates an order, the clients would not receive updates. Database triggers run at the engine level, guaranteeing that **100% of data mutations are captured**, regardless of what service or client initiated the write.
* **Why `LISTEN` / `NOTIFY`?**
  PostgreSQL has a built-in pub/sub communication channel. A PL/pgSQL trigger function converts the modified row data (both `NEW` and `OLD` values depending on the operation) to a JSON string and fires `pg_notify('order_changes', payload)`. The backend keeps a single open connection to `LISTEN order_changes`. When the event fires, PostgreSQL instantly pushes the payload to the backend server. The database overhead is extremely low, latency is sub-millisecond, and the backend does not waste CPU cycles running queries on a timer.

### 2. Live Propagation via WebSockets
* WebSockets are used to maintain a persistent, bidirectional connection between the clients and the Node.js server. 
* When the Node.js server receives a notification from PostgreSQL, it iterates through all active WebSocket connections and broadcasts the parsed JSON payload.
* The system is unidirectional for updates (DB -> Server -> Clients) but provides REST API endpoints (`GET`, `POST`, `PUT`, `DELETE`) for mutations, separating concerns clean and logically.

---

## Horizontal Scalability Considerations

In a real production environment, as user traffic and database size grow, we must design the system to scale horizontally:

1. **Horizontal Scaling of WebSocket Servers (Multiple Backend Nodes):**
   * If we run multiple instances of the Node.js backend behind a load balancer, a client will be connected to only one instance.
   * If Instance A receives a DB change notification, only its local clients would get notified.
   * **Solution (Redis Pub/Sub):** To scale, we can introduce a lightweight Redis service. A dedicated daemon listens to PostgreSQL's `LISTEN/NOTIFY` stream once, and publishes the event to a Redis channel. Every Node.js WebSocket instance subscribes to that Redis channel. When Redis broadcasts the event, all Node.js instances receive it and forward it to their respective connected WebSocket clients.

2. **Database Connection Limits:**
   * PostgreSQL has a hard connection limit. Having every client open a direct connection to Postgres is impossible.
   * In this architecture, **only one** persistent connection is dedicated to listening for database notifications (`pgClient.query('LISTEN ...')`), regardless of how many thousands of WebSocket clients are connected to the Node.js server. Other queries use a connection pool, maximizing connection efficiency.

3. **Event Payload Size Limits:**
   * PostgreSQL's `NOTIFY` payload has a size limit of 8000 bytes. For tables with very large rows (or binary data), encoding the entire row to JSON will fail if it exceeds this threshold.
   * **Solution:** Instead of sending the full row data in the payload, the trigger can notify only the operation type and the row `id` (e.g., `{"operation": "UPDATE", "id": 42}`). The backend server can then query the database or a cache (like Redis) for the current state of that row before broadcasting it. (For our `orders` table, the schema is small enough that the payload is well below the limit, making direct payload transmission appropriate).

---

## Setup & Running the Solution

### Prerequisites
* **Node.js** (v18+)
* **PostgreSQL** (running locally or remotely)

### 1. Environment Configuration
Create a `.env` file in the root directory (one is pre-configured with local defaults):
```env
PORT=3000
DB_USER=vaibhavverma
DB_HOST=localhost
DB_DATABASE=postgres
DB_PASSWORD=
DB_PORT=5432
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Start the Server
Run the startup script:
```bash
npm start
```
On boot, the backend automatically connects to PostgreSQL, ensures the `orders` table exists, creates the trigger functions, registers the trigger on the table, and starts listening.

### 4. Running the Clients

#### Web Dashboard Client
Once the server is running, open your web browser to:
`http://localhost:3000`

The dashboard includes a user interface to place dummy orders, update order status (e.g. Pending -> Shipped -> Delivered), and delete orders. Doing so sends an API request to the backend, modifies the PostgreSQL database, fires the Postgres trigger, notifies Node.js, and pushes the visual update back to the UI in real-time.

#### CLI Client
You can also launch a command-line client that displays real-time updates directly in the terminal:
```bash
npm run client
```

---

## Folder Structure

```
├── db.js          # PostgreSQL pool setup & schema/trigger migrations
├── server.js      # Express + WebSockets server & PG listen client
├── client.js      # Live CLI client
├── package.json   # Script commands & package dependencies
├── .env           # Environment credentials configuration
└── public/        # Browser dashboard asset files
    ├── index.html # Main dashboard structure
    ├── app.css    # Premium dashboard styling
    └── app.js     # Browser WebSocket listener & API logic
```
