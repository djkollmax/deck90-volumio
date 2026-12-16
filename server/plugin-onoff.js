// node plugin-onoff.js <categoria> <nombre> enable|disable
const [cat, name, action] = process.argv.slice(2);
const s = require('/volumio/node_modules/socket.io-client').connect('http://127.0.0.1:3000');
s.on('connect', () => { s.emit('pluginManager', { category: cat, name, action }); setTimeout(() => process.exit(0), 8000); });
setTimeout(() => process.exit(1), 15000);
