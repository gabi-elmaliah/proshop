import 'dotenv/config';
import connectDB from './config/db.js';
import { createApp } from './app.js';

const port = process.env.PORT || 5000;
await connectDB();
const app = createApp();

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
