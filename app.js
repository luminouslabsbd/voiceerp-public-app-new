const express = require('express');
const app = express();
const opts = Object.assign({
  timestamp: () => `, "time": "${new Date().toISOString()}"`,
  level: process.env.LOGLEVEL || 'info'
});
const logger = require('pino')(opts);
const port = process.env.HTTP_PORT || 3010;
const routes = require('./lib/routes');
const DatabaseManager = require('./lib/database');

// Initialize database manager directly for transcript API
const dbManager = new DatabaseManager(logger);
dbManager.initialize().then(success => {
  if (success) {
    logger.info('✅ Database Manager ready - transcript API enabled');
  } else {
    logger.warn('⚠️ Database Manager failed to initialize - transcript API disabled');
  }
});

app.locals = {
  ...app.locals,
  logger,
  dbManager
};

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Add comprehensive logging middleware for all requests
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  const requestId = Math.random().toString(36).substring(7);

  logger.info({
    requestId,
    method: req.method,
    url: req.url,
    fullUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    headers: req.headers,
    body: req.body,
    query: req.query,
    params: req.params,
    contentType: req.get('content-type'),
    contentLength: req.get('content-length'),
    userAgent: req.get('user-agent'),
    ip: req.ip,
    ips: req.ips,
    timestamp,
    service: 'voiceerp-public-apps'
  }, `🟢 PUBLIC-APPS HTTP REQUEST: ${req.method} ${req.url}`);

  req.requestId = requestId;

  // Override res.json and res.send to log responses
  const originalJson = res.json;
  res.json = function(data) {
    logger.info({
      requestId: req.requestId,
      method: req.method,
      url: req.url,
      fullUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
      statusCode: res.statusCode,
      data: data,
      responseHeaders: res.getHeaders(),
      timestamp: new Date().toISOString(),
      service: 'voiceerp-public-apps'
    }, `🟢 PUBLIC-APPS HTTP RESPONSE: ${req.method} ${req.url} - ${res.statusCode}`);
    return originalJson.call(this, data);
  };

  const originalSend = res.send;
  res.send = function(data) {
    logger.info({
      requestId: req.requestId,
      method: req.method,
      url: req.url,
      fullUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
      statusCode: res.statusCode,
      dataType: typeof data,
      dataLength: data ? data.length : 0,
      responseHeaders: res.getHeaders(),
      timestamp: new Date().toISOString(),
      service: 'voiceerp-public-apps'
    }, `🟢 PUBLIC-APPS HTTP RESPONSE: ${req.method} ${req.url} - ${res.statusCode}`);
    return originalSend.call(this, data);
  };

  next();
});

app.use('/static', express.static('static'))
app.use('/', routes);
app.use((err, req, res, next) => {
  logger.error(err, 'burped error');
  res.status(err.status || 500).json({msg: err.message});
});

app.listen(port, () => {
  logger.info(`jambonz public-apps listening at http://localhost:${port}`);
});
