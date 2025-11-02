const router = require('express').Router();
const {WebhookResponse} = require('@jambonz/node-client');

router.post('/', async (req, res) => {
  const {logger, queueManager} = req.app.locals;
  logger.info({payload: req.body}, 'POST /echo - Full request body');

  try {
    const app = new WebhookResponse();
    const callSid = req.body.call_sid;

    // Enable call recording for post-processing transcription using config verb
    app.config({
      record: {
        action: 'startCallRecording'
      }
    });

    const initialText = 'আসসালামু আলাইকুম স্যার, আমি রকমারি ডট কম থেকে রাকিব বলছি। আপনার একটা অর্ডার ছিল, সেটি কি কনফার্ম করবো?';

    // Queue TTS logging (non-blocking)
    if (queueManager && callSid) {
      queueManager.queueTTSLog(
        callSid,
        initialText,
        'bn-IN',
        'bn-IN-Standard-B',
        'custom'
      ).catch(error => {
        logger.error('❌ Failed to queue initial TTS:', error);
      });
    }

    app
      .gather({
        say: {
          text: initialText,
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
  const {logger, queueManager} = req.app.locals;
  const {reason, speech} = req.body;
  const callSid = req.body.call_sid;
  logger.info({payload: req.body}, 'POST /echo/transcript - Full request body');

  // Queue STT logging (non-blocking) if speech was detected
  if (reason === 'speechDetected' && speech && queueManager && callSid) {
    const {transcript, confidence} = speech.alternatives[0];
    queueManager.queueSTTLog(
      callSid,
      transcript,
      confidence,
      'bn-BD',
      speech.vendor?.name || 'google'
    ).catch(error => {
      logger.error('❌ Failed to queue STT:', error);
    });
  }

  try {
    const app = new WebhookResponse();
    if (reason === 'speechDetected') {
      const {transcript, confidence} = speech.alternatives[0];

      const responseText = `আপনি বলেছেন: ${transcript}.`;

      // Queue TTS response logging (non-blocking)
      if (queueManager && callSid) {
        queueManager.queueTTSLog(
          callSid,
          responseText,
          'bn-IN',
          'bn-IN-Standard-B',
          'custom'
        ).catch(error => {
          logger.error('❌ Failed to queue response TTS:', error);
        });
      }

      app.say({
        text: responseText,
        synthesizer: {
          vendor: 'custom:Custom',
          language: 'bn-IN',
          voice: 'bn-IN-Standard-B'
        }
      });

      if (speech.vendor?.name) {
        const vendorText = `স্পিচ সার্ভিস প্রদান করেছে ${speech.vendor.name}`;

        // Queue vendor announcement TTS logging (non-blocking)
        if (queueManager && callSid) {
          queueManager.queueTTSLog(
            callSid,
            vendorText,
            'bn-IN',
            'bn-IN-Standard-B',
            'custom'
          ).catch(error => {
            logger.error('❌ Failed to queue vendor TTS:', error);
          });
        }

        app.say({
          text: vendorText,
          synthesizer: {
            vendor: 'custom:Custom',
            language: 'bn-IN',
            voice: 'bn-IN-Standard-B'
          }
        });
      }

      const promptText = 'আরো কিছু বলুন।';

      // Queue prompt TTS logging (non-blocking)
      if (queueManager && callSid) {
        queueManager.queueTTSLog(
          callSid,
          promptText,
          'bn-IN',
          'bn-IN-Standard-B',
          'custom'
        ).catch(error => {
          logger.error('❌ Failed to queue prompt TTS:', error);
        });
      }

      app.gather({
        say: {
          text: promptText,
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
      const noSpeechText = 'আপনি কি এখনও আছেন? আমি কিছু শুনতে পাইনি।';

      // Log no-speech TTS
      if (dbManager && callSid) {
        try {
          await dbManager.insertTTSLog(
            callSid,
            noSpeechText,
            'bn-IN',
            'bn-IN-Standard-B',
            'custom'
          );
        } catch (error) {
          logger.error('❌ Failed to log no-speech TTS:', error);
        }
      }

      app.gather({
        say: {
          text: noSpeechText,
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
