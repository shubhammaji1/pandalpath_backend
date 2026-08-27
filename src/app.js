const express = require('express');
const cors = require('cors');
const pandalRoutes = require('./routes/pandalRoutes');
const routeRoutes = require('./routes/routeRoutes');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/pandals', pandalRoutes);
app.use('/api/routes', routeRoutes);

app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`PandalPath API running on :${PORT}`));

module.exports = app;
