const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const jwt = require('jsonwebtoken');
const { createConnectedDuplicate } = require('../config/redis');
const { getCorsOrigins } = require('../config/cors');

const app = require('./app');

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: getCorsOrigins(),
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.set('io', io);

async function initRedisAdapter() {
  const pubClient = await createConnectedDuplicate();
  const subClient = await createConnectedDuplicate();

  io.adapter(createAdapter(pubClient, subClient));
  console.log('[orders-socket] Redis adapter connected');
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
