const ordersList = document.getElementById('orders-list');
const emptyState = document.getElementById('empty-state');
const orderForm = document.getElementById('order-form');
const connectionStatus = document.getElementById('connection-status');
const statusText = connectionStatus.querySelector('.status-text');

let socket;
let reconnectTimer;

// Fetch and render initial orders
async function fetchOrders() {
  try {
    const response = await fetch('/api/orders');
    const orders = await response.json();
    
    ordersList.innerHTML = '';
    
    if (orders.length === 0) {
      emptyState.classList.remove('hidden');
    } else {
      emptyState.classList.add('hidden');
      orders.forEach(order => appendOrderRow(order));
    }
  } catch (error) {
    console.error('Error fetching orders:', error);
  }
}

// Build and insert order row into the DOM
function appendOrderRow(order, insertAtTop = false) {
  const row = document.createElement('tr');
  row.id = `order-${order.id}`;
  row.className = 'order-row';
  
  updateRowContent(row, order);
  
  if (insertAtTop) {
    ordersList.insertBefore(row, ordersList.firstChild);
  } else {
    ordersList.appendChild(row);
  }
  
  emptyState.classList.add('hidden');
  return row;
}

// Update the inner HTML of a row
function updateRowContent(row, order) {
  const timeString = new Date(order.updated_at).toLocaleTimeString();
  
  // Define action buttons based on status
  let actionButtons = '';
  if (order.status === 'pending') {
    actionButtons += `<button class="btn-status" onclick="updateStatus(${order.id}, 'shipped')">Ship</button>`;
  } else if (order.status === 'shipped') {
    actionButtons += `<button class="btn-status" onclick="updateStatus(${order.id}, 'delivered')">Deliver</button>`;
  }
  
  actionButtons += `<button class="btn-delete" onclick="deleteOrder(${order.id})">Delete</button>`;

  row.innerHTML = `
    <td><strong>#${order.id}</strong></td>
    <td>${escapeHtml(order.customer_name)}</td>
    <td>${escapeHtml(order.product_name)}</td>
    <td><span class="badge badge-${order.status}">${order.status}</span></td>
    <td class="time-cell">${timeString}</td>
    <td>
      <div class="actions-cell">
        ${actionButtons}
      </div>
    </td>
  `;
}

// Connect to WebSocket Server
function connectWebSocket() {
  clearTimeout(reconnectTimer);
  
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${protocol}//${window.location.host}`;
  
  socket = new WebSocket(url);
  
  socket.onopen = () => {
    connectionStatus.className = 'status-badge connected';
    statusText.textContent = 'Connected';
  };
  
  socket.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      handleDatabaseEvent(msg);
    } catch (error) {
      console.error('Error parsing WebSocket message:', error);
    }
  };
  
  socket.onclose = () => {
    connectionStatus.className = 'status-badge disconnected';
    statusText.textContent = 'Disconnected (Reconnecting...)';
    reconnectTimer = setTimeout(connectWebSocket, 3000);
  };
  
  socket.onerror = (error) => {
    console.error('WebSocket error:', error);
    socket.close();
  };
}

// Handle incoming DB operations
function handleDatabaseEvent(event) {
  const { operation, data: order } = event;
  
  if (operation === 'INSERT') {
    const row = appendOrderRow(order, true);
    row.classList.add('flash-insert');
    setTimeout(() => row.classList.remove('flash-insert'), 2000);
    
  } else if (operation === 'UPDATE') {
    const row = document.getElementById(`order-${order.id}`);
    if (row) {
      updateRowContent(row, order);
      row.classList.add('flash-update');
      setTimeout(() => row.classList.remove('flash-update'), 2000);
    } else {
      // If the row somehow doesn't exist, create it
      appendOrderRow(order, true);
    }
    
  } else if (operation === 'DELETE') {
    const row = document.getElementById(`order-${order.id}`);
    if (row) {
      row.classList.add('flash-delete');
      setTimeout(() => {
        row.remove();
        if (ordersList.children.length === 0) {
          emptyState.classList.remove('hidden');
        }
      }, 800);
    }
  }
}

// API Interactions
async function updateStatus(id, newStatus) {
  try {
    const response = await fetch(`/api/orders/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    if (!response.ok) {
      const errorData = await response.json();
      alert(`Error updating order: ${errorData.error}`);
    }
  } catch (error) {
    console.error('Failed to update status:', error);
  }
}

async function deleteOrder(id) {
  try {
    const response = await fetch(`/api/orders/${id}`, {
      method: 'DELETE'
    });
    if (!response.ok) {
      const errorData = await response.json();
      alert(`Error deleting order: ${errorData.error}`);
    }
  } catch (error) {
    console.error('Failed to delete order:', error);
  }
}

// Form Submission
orderForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const customerNameInput = document.getElementById('customer_name');
  const productNameInput = document.getElementById('product_name');
  const statusInput = document.getElementById('status');
  
  const payload = {
    customer_name: customerNameInput.value.trim(),
    product_name: productNameInput.value.trim(),
    status: statusInput.value
  };
  
  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    if (response.ok) {
      customerNameInput.value = '';
      productNameInput.value = '';
      statusInput.value = 'pending';
    } else {
      const errorData = await response.json();
      alert(`Error placing order: ${errorData.error}`);
    }
  } catch (error) {
    console.error('Failed to submit order:', error);
  }
});

// Helper to escape HTML tags
function escapeHtml(str) {
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

// Setup
fetchOrders();
connectWebSocket();
