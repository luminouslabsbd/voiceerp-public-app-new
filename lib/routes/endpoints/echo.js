const router = require('express').Router();
const {WebhookResponse} = require('@jambonz/node-client');

router.post('/', (req, res) => {
  const {logger} = req.app.locals;
  logger.info({payload: req.body}, 'POST /echo - Full request body');
  try {
    const app = new WebhookResponse();
    app
      .gather({
        say: {
          text: 'আসসালামু আলাইকুম স্যার, আমি রকমারি ডট কম থেকে রাকিব বলছি। আপনার একটা অর্ডার ছিল, সেটি কি কনফার্ম করবো?',
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'bn-IN',
            voice: 'bn-IN-Standard-B'
          }
        },
        input: ['speech'],
        recognizer: {
          vendor: 'google',
          language: 'bn-BD',
          hints: [],
          altLanguages: [],
          punctuation: false,
          enhancedModel: false,
          words: false,
          separateRecognitionPerChannel: false
        },
        actionHook: '/echo/transcript',
        timeout: 15,
        listenDuringPrompt: true,
        bargein: true
      })
    res.status(200).json(app);
  } catch (err) {
    logger.error({err}, 'Error in /echo');
    res.sendStatus(503);
  }
});

router.post('/transcript', async (req, res) => {
  const {logger} = req.app.locals;
  const {reason, speech} = req.body;
  logger.info({payload: req.body}, 'POST /echo/transcript - Full request body');

  // Forward transcript data to transcript listener service
  if (reason === 'speechDetected' && speech) {
    try {
      const axios = require('axios');
      const transcriptListenerUrl = 'http://172.10.0.1:3012/webhooks/transcript';

      logger.info('📤 Forwarding transcript to transcript listener service');
      await axios.post(transcriptListenerUrl, req.body, {
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 5000
      });
      logger.info('✅ Transcript forwarded successfully');
    } catch (error) {
      logger.error({error: error.message}, '❌ Failed to forward transcript to transcript listener');
    }
  }

  try {
    const app = new WebhookResponse();
    if (reason === 'speechDetected') {
      const {transcript, confidence} = speech.alternatives[0];
      app
        .say({
          text: `আপনি বলেছেন: ${transcript}.`,
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'bn-IN',
            voice: 'bn-IN-Standard-B'
          }
        });
      if (speech.vendor?.name) {
        app.say({
          text: `স্পিচ সার্ভিস প্রদান করেছে ${speech.vendor.name}`,
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'bn-IN',
            voice: 'bn-IN-Standard-B'
          }
        });
      }
      app
        .gather({
          say: {
            text: 'আরো কিছু বলুন।',
            synthesizer: {
              vendor: 'custom:Custom',
              language: 'bn-IN',
              voice: 'bn-IN-Standard-B'
            }
          },
          input: ['speech'],
          recognizer: {
            vendor: 'google',
            language: 'bn-BD'
          },
          actionHook: '/echo/transcript',
          timeout: 15,
          listenDuringPrompt: true,
          bargein: true
        });
    }
    else {
      app
      .gather({
        say: {
          text: 'আপনি কি এখনও আছেন? আমি কিছু শুনতে পাইনি।',
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'bn-IN',
            voice: 'bn-IN-Standard-B'
          }
        },
        input: ['speech'],
        recognizer: {
          vendor: 'google',
          language: 'bn-BD'
        },
        actionHook: '/echo/transcript',
        timeout: 15,
        listenDuringPrompt: true,
        bargein: true
      });
    }
    res.status(200).json(app);
  } catch (err) {
    logger.error({err}, 'Error handling /echo/transcript');
    res.sendStatus(503);
  }
});

module.exports = router;
