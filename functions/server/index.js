import { HOST, PORT } from './config.js';
import { app } from './app.js';

app.listen(PORT, HOST, () => {
  console.log(`[PROMPTIQ] Server running at http://${HOST}:${PORT}`);
});
