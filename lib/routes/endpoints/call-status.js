const router = require('express').Router();
const axios = require('axios');

router.post('/', async (req, res) => {
  const {logger} = req.app.locals;
  logger.info({payload: req.body}, 'POST /call-status - Full request body');

  try {
    const callData = req.body;

    // Log call status for monitoring
    logger.info('📞 Call status update:', {
      callSid: callData.call_sid,
      callStatus: callData.call_status,
      direction: callData.direction,
      from: callData.from,
      to: callData.to,
      duration: callData.duration,
      recordingUrl: callData.recording_url
    });

    // If call is completed with duration > 0, trigger post-processing
    // (recording_url might not be immediately available, let transcript listener find the recording)
    if (callData.call_status === 'completed' && callData.duration && callData.duration > 0) {
      logger.info('🎬 Call completed with duration, forwarding to transcript listener for recording check');

      try {
        const transcriptListenerUrl = 'http://172.10.0.82:3012/webhooks/call-status';

        await axios.post(transcriptListenerUrl, callData, {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 5000
        });

        logger.info('✅ Call status forwarded to transcript listener successfully');
      } catch (error) {
        logger.error({error: error.message}, '❌ Failed to forward call status to transcript listener');
      }
    }

    res.status(200).json({
      success: true,
      message: 'Call status processed',
      callSid: callData.call_sid,
      status: callData.call_status
    });

  } catch (error) {
    logger.error({error: error.message}, '❌ Error processing call status');
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

module.exports = router;
