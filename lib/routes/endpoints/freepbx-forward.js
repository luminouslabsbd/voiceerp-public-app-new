const router = require('express').Router();
const {WebhookResponse} = require('@jambonz/node-client');

// FreePBX Configuration
const FREEPBX_CONFIG = {
  enabled: true,
  sip_server: '64.23.146.69',
  sip_port: 5060,
  username: '01521206630',
  password: '01521206630',
  from_number: '01521206630'
};

/**
 * POST /freepbx-forward
 * This webhook forwards calls to FreePBX server which then routes through ChanSIP trunk
 */
router.post('/', async (req, res) => {
  const {logger} = req.app.locals;
  logger.info({payload: req.body}, 'POST /freepbx-forward - Forwarding call to FreePBX');

  try {
    const app = new WebhookResponse();
    const callSid = req.body.call_sid;
    const originalTo = req.body.to;
    const originalFrom = req.body.from;

    logger.info({
      callSid,
      originalTo,
      originalFrom,
      freepbx_server: `${FREEPBX_CONFIG.sip_server}:${FREEPBX_CONFIG.sip_port}`
    }, 'Forwarding call to FreePBX');

    if (!FREEPBX_CONFIG.enabled) {
      logger.error('FreePBX forwarding is disabled');
      app.say({
        text: 'Call forwarding service is currently unavailable. Please try again later.',
        synthesizer: {
          vendor: 'custom:Custom',
          language: 'en-US',
          voice: 'en-US-Standard-A'
        }
      });
      return res.status(200).json(app);
    }

    // Forward the call to FreePBX using SIP dial
    app.dial({
      answerOnBridge: true,
      callerId: originalFrom || FREEPBX_CONFIG.from_number,
      target: [
        {
          type: 'sip',
          sipUri: `sip:${originalTo}@${FREEPBX_CONFIG.sip_server}:${FREEPBX_CONFIG.sip_port}`,
          auth: {
            username: FREEPBX_CONFIG.username,
            password: FREEPBX_CONFIG.password
          }
        }
      ],
      timeout: 30,
      actionHook: '/freepbx-forward/status'
    });

    logger.info({
      callSid,
      sipUri: `sip:${originalTo}@${FREEPBX_CONFIG.sip_server}:${FREEPBX_CONFIG.sip_port}`,
      auth_username: FREEPBX_CONFIG.username
    }, 'Created SIP dial to FreePBX');

    res.status(200).json(app);
  } catch (err) {
    logger.error({err}, 'Error in /freepbx-forward');
    
    // Return error response to caller
    const app = new WebhookResponse();
    app.say({
      text: 'Sorry, there was an error processing your call. Please try again later.',
      synthesizer: {
        vendor: 'custom:Custom',
        language: 'en-US',
        voice: 'en-US-Standard-A'
      }
    });
    
    res.status(200).json(app);
  }
});

/**
 * POST /freepbx-forward/status
 * Handle the status of the FreePBX forwarded call
 */
router.post('/status', async (req, res) => {
  const {logger} = req.app.locals;
  logger.info({payload: req.body}, 'POST /freepbx-forward/status - FreePBX call status');

  try {
    const app = new WebhookResponse();
    const {dial_call_status, dial_sip_status} = req.body;
    const callSid = req.body.call_sid;

    logger.info({
      callSid,
      dial_call_status,
      dial_sip_status
    }, 'FreePBX call status update');

    // Handle different call outcomes
    switch (dial_call_status) {
      case 'completed':
        logger.info({callSid}, 'FreePBX call completed successfully');
        // Call was successful, no additional action needed
        break;
        
      case 'failed':
        logger.error({callSid, dial_sip_status}, 'FreePBX call failed');
        app.say({
          text: 'Sorry, the call could not be completed. Please check the number and try again.',
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'en-US',
            voice: 'en-US-Standard-A'
          }
        });
        break;
        
      case 'no-answer':
        logger.info({callSid}, 'FreePBX call - no answer');
        app.say({
          text: 'The number you called did not answer. Please try again later.',
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'en-US',
            voice: 'en-US-Standard-A'
          }
        });
        break;
        
      case 'busy':
        logger.info({callSid}, 'FreePBX call - busy');
        app.say({
          text: 'The number you called is busy. Please try again later.',
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'en-US',
            voice: 'en-US-Standard-A'
          }
        });
        break;
        
      default:
        logger.info({callSid, dial_call_status}, 'FreePBX call - unknown status');
        break;
    }

    res.status(200).json(app);
  } catch (err) {
    logger.error({err}, 'Error in /freepbx-forward/status');
    res.sendStatus(503);
  }
});

/**
 * GET /freepbx-forward/config
 * Get current FreePBX configuration (for debugging)
 */
router.get('/config', (req, res) => {
  const {logger} = req.app.locals;
  logger.info('GET /freepbx-forward/config - Configuration requested');
  
  // Return config without sensitive password
  const safeConfig = {
    ...FREEPBX_CONFIG,
    password: '***hidden***'
  };
  
  res.status(200).json({
    success: true,
    config: safeConfig
  });
});

module.exports = router;
