const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const jwt = require('jsonwebtoken');
const { createConnectedDuplicate } = require('../config/redis');
const { ORDER_EVENTS_CHANNEL } = require('../services/socketEvents');

const app = require('./app');

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.set('io', io);

async function initRedisAdapter() {
  const pubClient = await createConnectedDuplicate();
  const subClient = await createConnectedDuplicate();
  const eventSubClient = await createConnectedDuplicate();

  io.adapter(createAdapter(pubClient, subClient));
  console.log('[orders-socket] Redis adapter connected');

  await eventSubClient.subscribe(ORDER_EVENTS_CHANNEL, (message) => {
    try {
      const parsed = JSON.parse(message);
      if (parsed.type !== 'new-order' || !parsed.restaurantId) return;

      const room = `restaurant_${parsed.restaurantId}`;
      io.to(room).emit('new-order', parsed.payload);
      // Keep existing mobile/dashboard compatibility with previous event naming.
      io.to(room).emit('newOrder', parsed.payload);
    } catch (error) {
      console.error('[orders-socket] invalid event message', error);
    }
  });
}

io.use((socket, next) => {
  try {
    const authToken = socket.handshake.auth?.token;
    const headerToken = socket.handshake.headers?.authorization?.split(' ')[1];
    const token = authToken || headerToken;

    if (!token) {
      return next(new Error('Unauthorized: missing token'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.data.auth = decoded;
    return next();
  } catch (error) {
    return next(new Error('Unauthorized: invalid token'));
  }
});

// Dashboard-ul se conectează la același Socket.IO ca aici (vezi nginx /socket.io → orders backend).
// Comenzile sunt create pe acest serviciu; emit-ul newOrder trebuie să lovească aceleași camere ca joinRestaurant.
io.on('connection', (socket) => {
  console.log('[orders-socket] client connected:', socket.id);

  socket.on('joinRestaurant', (restaurantId) => {
    if (restaurantId == null || restaurantId === '') return;
    const tokenRestaurantId = socket.data?.auth?.restaurantId;
    if (!tokenRestaurantId || String(tokenRestaurantId) !== String(restaurantId)) {
      console.log('[orders-socket]', socket.id, 'blocked join for', restaurantId);
      return;
    }
    const room = `restaurant_${restaurantId}`;
    socket.join(room);
    console.log('[orders-socket]', socket.id, 'joined', room);
  });

  socket.on('disconnect', () => {
    console.log('[orders-socket] client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 5001;

async function start() {
  await initRedisAdapter();

  server.listen(PORT, () => {
    console.log(`Orders service listening on port ${PORT}`);
  });
}

start().catch((error) => {
  console.error('[orders-socket] Failed to start server:', error);
  process.exit(1);
});

