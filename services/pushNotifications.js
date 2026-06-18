const fetch = (...args) => import('node-fetch').then(({ default: fetch }) => fetch(...args));

async function sendPushNotifications(tokens, title, body, data = {}) {
  if (!tokens || tokens.length === 0) return;

  const messages = tokens.map(token => ({
    to: token,
    sound: 'default',
    title,
    body,
    data,
    priority: 'high'
  }));

  const chunks = [];
  for (let i = 0; i < messages.length; i += 100) {
    chunks.push(messages.slice(i, i + 100));
  }

  for (const chunk of chunks) {
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(chunk)
      });

      const result = await response.json();

      if (!response.ok) {
        console.error('Expo push failed:', result);
      }
    } catch (error) {
      console.error('Push notification error:', error);
    }
  }
}

module.exports = { sendPushNotifications };
