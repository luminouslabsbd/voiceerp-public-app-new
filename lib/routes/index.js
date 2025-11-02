const express = require('express');
const endpoints = require('./endpoints');

const routes = express.Router();

// Health check endpoint for Docker
routes.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'jambonz-public-apps' });
});

routes.use('/', endpoints);

module.exports = routes;
