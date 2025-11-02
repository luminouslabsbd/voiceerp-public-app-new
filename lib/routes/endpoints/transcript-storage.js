const router = require('express').Router();
const {WebhookResponse} = require('@jambonz/node-client');
const mysql = require('mysql2/promise');

// Generate UUID without external dependency
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Database connection configuration
const dbConfig = {
  host: process.env.JAMBONES_MYSQL_HOST || 'localhost',
  user: process.env.JAMBONES_MYSQL_USER || 'jambones',
  password: process.env.JAMBONES_MYSQL_PASSWORD || 'jambones',
  database: process.env.JAMBONES_MYSQL_DATABASE || 'jambones',
  port: process.env.JAMBONES_MYSQL_PORT || 3306
};

// Store transcript in database
async function storeTranscript(callSid, accountSid, transcriptData) {
  const connection = await mysql.createConnection(dbConfig);
  
  try {
    const transcriptId = generateUUID();
    const {
      transcript,
      confidence,
      is_final,
      language_code,
      vendor = 'google',
      speaker_label = 'caller',
      timestamp_ms = Date.now()
    } = transcriptData;

    // Insert individual transcript segment
    await connection.execute(
      `INSERT INTO call_transcripts 
       (transcript_id, call_sid, account_sid, transcript_text, confidence, 
        language_code, vendor, is_final, speaker_label, timestamp_ms) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [transcriptId, callSid, accountSid, transcript, confidence, 
       language_code, vendor, is_final, speaker_label, timestamp_ms]
    );

    // Update summary if this is a final transcript
    if (is_final) {
      await updateTranscriptSummary(connection, callSid, accountSid);
    }

  } finally {
    await connection.end();
  }
}

// Update transcript summary
async function updateTranscriptSummary(connection, callSid, accountSid) {
  // Get all final transcripts for this call
  const [rows] = await connection.execute(
    `SELECT transcript_text, confidence, language_code 
     FROM call_transcripts 
     WHERE call_sid = ? AND is_final = true 
     ORDER BY timestamp_ms`,
    [callSid]
  );

  if (rows.length > 0) {
    const fullTranscript = rows.map(row => row.transcript_text).join(' ');
    const avgConfidence = rows.reduce((sum, row) => sum + (row.confidence || 0), 0) / rows.length;
    const wordCount = fullTranscript.split(' ').length;
    const languageCode = rows[0].language_code;

    // Insert or update summary
    await connection.execute(
      `INSERT INTO call_transcript_summary 
       (call_sid, account_sid, full_transcript, word_count, average_confidence, language_code)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE 
       full_transcript = VALUES(full_transcript),
       word_count = VALUES(word_count),
       average_confidence = VALUES(average_confidence),
       updated_at = CURRENT_TIMESTAMP`,
      [callSid, accountSid, fullTranscript, wordCount, avgConfidence, languageCode]
    );
  }
}

// Webhook endpoint for real-time transcription with storage
router.post('/realtime-transcript', async (req, res) => {
  const {logger} = req.app.locals;
  const {call_sid, account_sid, reason, speech} = req.body;
  
  logger.info({payload: req.body}, 'POST /transcript-storage/realtime-transcript');
  
  try {
    const app = new WebhookResponse();
    
    if (reason === 'speechDetected' && speech) {
      const {transcript, confidence} = speech.alternatives[0];
      const vendor = speech.vendor?.name || 'google';
      
      // Store transcript in database
      await storeTranscript(call_sid, account_sid, {
        transcript,
        confidence,
        is_final: true,
        language_code: speech.language_code || 'bn-BD',
        vendor,
        speaker_label: 'caller',
        timestamp_ms: Date.now()
      });
      
      logger.info({
        call_sid,
        transcript,
        confidence,
        vendor
      }, 'Transcript stored successfully');
      
      // Continue with call flow - echo back or continue gathering
      app
        .say({text: `আপনি বলেছেন: ${transcript}`}) // "You said" in Bengali
        .gather({
          say: {text: 'আরো কিছু বলুন।'}, // "Say something more" in Bengali
          input: ['speech'],
          actionHook: '/transcript-storage/realtime-transcript',
          timeout: 10
        });
    } else {
      // No speech detected
      app
        .gather({
          say: {text: 'আপনি কি এখনো আছেন? আমি কিছু শুনতে পাইনি।'}, // "Are you still there? I didn't hear anything" in Bengali
          input: ['speech'],
          actionHook: '/transcript-storage/realtime-transcript',
          timeout: 10
        });
    }
    
    res.status(200).json(app);
  } catch (err) {
    logger.error({err, call_sid, account_sid}, 'Error storing transcript');
    res.sendStatus(503);
  }
});

// API endpoint to retrieve call transcripts
router.get('/call/:call_sid', async (req, res) => {
  const {logger} = req.app.locals;
  const {call_sid} = req.params;
  
  try {
    const connection = await mysql.createConnection(dbConfig);
    
    // Get transcript summary
    const [summaryRows] = await connection.execute(
      'SELECT * FROM call_transcript_summary WHERE call_sid = ?',
      [call_sid]
    );
    
    // Get detailed transcripts
    const [detailRows] = await connection.execute(
      `SELECT transcript_text, confidence, is_final, speaker_label, 
              timestamp_ms, created_at 
       FROM call_transcripts 
       WHERE call_sid = ? 
       ORDER BY timestamp_ms`,
      [call_sid]
    );
    
    await connection.end();
    
    res.json({
      call_sid,
      summary: summaryRows[0] || null,
      segments: detailRows
    });
    
  } catch (err) {
    logger.error({err, call_sid}, 'Error retrieving transcript');
    res.status(500).json({error: 'Failed to retrieve transcript'});
  }
});

module.exports = router;
