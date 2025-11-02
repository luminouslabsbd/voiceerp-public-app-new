const router = require('express').Router();
const axios = require('axios');

// Jambonz API configuration
const JAMBONZ_API_URL = 'https://api.voiceerp.com/v1';
const JAMBONZ_ACCOUNT_SID = '9351f46a-678c-43f5-b8a6-d4eb58d131af';
const JAMBONZ_USERNAME = 'admin';
const JAMBONZ_PASSWORD = 'admin';

// Default call configuration
const DEFAULT_FROM = '01521206630';
const DEFAULT_CALL_HOOK = 'https://public-app.voiceerp.com/echo';
const DEFAULT_CALL_STATUS_HOOK = 'https://public-app.voiceerp.com/call-status';

/**
 * GET /make-call?to=01757158044
 * Optional parameters:
 * - from: caller number (default: 01521206630)
 * - webhook: custom webhook URL (default: /echo)
 */
router.get('/', async (req, res) => {
  const {logger} = req.app.locals;
  
  try {
    // Get phone number from query parameter
    const toNumber = req.query.to;
    const fromNumber = req.query.from || DEFAULT_FROM;
    const webhook = req.query.webhook || DEFAULT_CALL_HOOK;
    
    if (!toNumber) {
      return res.status(400).json({
        error: 'Missing required parameter: to',
        usage: 'GET /make-call?to=01757158044',
        optional: {
          from: 'Caller number (default: 01521206630)',
          webhook: 'Custom webhook URL (default: /freepbx-forward)'
        }
      });
    }

    logger.info({toNumber, fromNumber, webhook}, 'Making call via URL');

    // Step 1: Login to Jambonz API
    const loginResponse = await axios.post(`${JAMBONZ_API_URL}/login`, {
      username: JAMBONZ_USERNAME,
      password: JAMBONZ_PASSWORD
    });

    const token = loginResponse.data.token;

    if (!token) {
      throw new Error('Failed to get authentication token');
    }

    // Step 2: Create the call
    const callPayload = {
      call_hook: {
        url: webhook,
        method: 'POST'
      },
      call_status_hook: {
        url: DEFAULT_CALL_STATUS_HOOK,
        method: 'POST'
      },
      from: fromNumber,
      to: {
        type: 'phone',
        number: toNumber
      },
      speech_synthesis_vendor: 'custom:Custom',
      speech_synthesis_language: 'bn-IN',
      speech_synthesis_voice: 'bn-IN-Standard-B',
      speech_recognizer_vendor: 'google',
      speech_recognizer_language: 'bn-BD'
    };

    const callResponse = await axios.post(
      `${JAMBONZ_API_URL}/Accounts/${JAMBONZ_ACCOUNT_SID}/Calls`,
      callPayload,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    logger.info({callSid: callResponse.data.sid}, 'Call created successfully');

    // Return success response
    res.status(200).json({
      success: true,
      message: 'Call initiated successfully',
      call: {
        sid: callResponse.data.sid,
        callId: callResponse.data.callId,
        from: fromNumber,
        to: toNumber,
        webhook: webhook
      }
    });

  } catch (error) {
    logger.error({error: error.message, stack: error.stack}, 'Error making call');
    
    res.status(500).json({
      success: false,
      error: 'Failed to initiate call',
      details: error.response?.data || error.message
    });
  }
});

/**
 * POST /make-call
 * Body: { "to": "01757158044", "from": "01521206630", "webhook": "https://..." }
 */
router.post('/', async (req, res) => {
  const {logger} = req.app.locals;
  
  try {
    const {to: toNumber, from: fromNumber = DEFAULT_FROM, webhook = DEFAULT_CALL_HOOK} = req.body;
    
    if (!toNumber) {
      return res.status(400).json({
        error: 'Missing required field: to',
        usage: 'POST /make-call with body: {"to": "01757158044"}',
        optional: {
          from: 'Caller number (default: 01521206630)',
          webhook: 'Custom webhook URL (default: /echo)'
        }
      });
    }

    logger.info({toNumber, fromNumber, webhook}, 'Making call via POST');

    // Step 1: Login to Jambonz API
    const loginResponse = await axios.post(`${JAMBONZ_API_URL}/login`, {
      username: JAMBONZ_USERNAME,
      password: JAMBONZ_PASSWORD
    });

    const token = loginResponse.data.token;

    if (!token) {
      throw new Error('Failed to get authentication token');
    }

    // Step 2: Create the call
    const callPayload = {
      call_hook: {
        url: webhook,
        method: 'POST'
      },
      call_status_hook: {
        url: DEFAULT_CALL_STATUS_HOOK,
        method: 'POST'
      },
      from: fromNumber,
      to: {
        type: 'phone',
        number: toNumber
      },
      speech_synthesis_vendor: 'custom:Custom',
      speech_synthesis_language: 'bn-IN',
      speech_synthesis_voice: 'bn-IN-Standard-B',
      speech_recognizer_vendor: 'google',
      speech_recognizer_language: 'bn-BD'
    };

    const callResponse = await axios.post(
      `${JAMBONZ_API_URL}/Accounts/${JAMBONZ_ACCOUNT_SID}/Calls`,
      callPayload,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    logger.info({callSid: callResponse.data.sid}, 'Call created successfully');

    // Return success response
    res.status(200).json({
      success: true,
      message: 'Call initiated successfully',
      call: {
        sid: callResponse.data.sid,
        callId: callResponse.data.callId,
        from: fromNumber,
        to: toNumber,
        webhook: webhook
      }
    });

  } catch (error) {
    logger.error({error: error.message, stack: error.stack}, 'Error making call');
    
    res.status(500).json({
      success: false,
      error: 'Failed to initiate call',
      details: error.response?.data || error.message
    });
  }
});

module.exports = router;

