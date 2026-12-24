import { createApiApp } from '../server/app.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default app;
