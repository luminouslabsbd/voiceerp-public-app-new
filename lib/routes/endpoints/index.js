const router = require('express').Router();

// Simple request logging middleware
router.use((req, res, next) => {
  console.log(`\n🟢 PUBLIC-APPS REQUEST: ${req.method} ${req.url}`);
  console.log('📋 Headers:', JSON.stringify(req.headers, null, 2));
  if (req.body && Object.keys(req.body).length > 0) {
    console.log('📦 Body:', JSON.stringify(req.body, null, 2));
  }
  if (req.query && Object.keys(req.query).length > 0) {
    console.log('🔍 Query:', JSON.stringify(req.query, null, 2));
  }
  console.log('🌐 IP:', req.ip);
  console.log('⏰ Time:', new Date().toISOString());
  next();
});

router.use('/call-status', require('./call-status'));
router.use('/hello-world', require('./hello-world'));
router.use('/dial-time', require('./dial-time'));
router.use('/dial', require('./dial'));
router.use('/echo', require('./echo'));
router.use('/make-call', require('./make-call'));
router.use('/transcripts', require('./transcripts'));

module.exports = router;
