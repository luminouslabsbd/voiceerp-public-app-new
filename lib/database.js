const mysql = require('mysql2/promise');

class DatabaseManager {
  constructor(logger) {
    this.logger = logger;
    this.pool = null;
  }

  async initialize() {
    try {
      this.logger.info('🔄 Initializing Database Manager...');
      
      const config = {
        host: process.env.MYSQL_HOST || '172.10.0.2',
        port: process.env.MYSQL_PORT || 3306,
        user: process.env.MYSQL_USER || 'jambones',
        password: process.env.MYSQL_PASSWORD || 'jambones',
        database: process.env.MYSQL_DATABASE || 'jambones',
        charset: 'utf8mb4',
        connectionLimit: 10,
        acquireTimeout: 60000,
        timeout: 60000,
        reconnect: true
      };

      this.pool = mysql.createPool(config);
      
      // Test the connection
      const connection = await this.pool.getConnection();
      await connection.ping();
      connection.release();
      
      this.logger.info('✅ Database Manager initialized successfully');
      return true;
    } catch (error) {
      this.logger.error('❌ Failed to initialize Database Manager:', error);
      return false;
    }
  }

  async insertTranscript(callSid) {
    try {
      const query = `
        INSERT INTO transcripts (call_sid, status, created_at, updated_at)
        VALUES (?, 'processing', NOW(), NOW())
        ON DUPLICATE KEY UPDATE updated_at = NOW()
      `;
      
      const [result] = await this.pool.execute(query, [callSid]);
      
      // Get the transcript ID (either newly inserted or existing)
      const selectQuery = 'SELECT id FROM transcripts WHERE call_sid = ?';
      const [rows] = await this.pool.execute(selectQuery, [callSid]);
      
      const transcriptId = rows[0]?.id;
      
      this.logger.info('✅ Transcript record ensured:', {
        callSid,
        transcriptId,
        insertId: result.insertId
      });
      
      return transcriptId;
    } catch (error) {
      this.logger.error('❌ Failed to insert transcript:', {
        error: error.message,
        stack: error.stack,
        callSid
      });
      console.error('❌ Transcript Insert Error Details:', error);
      throw error;
    }
  }

  async insertTranscriptSegment(segmentData) {
    try {
      this.logger.info('🎤 SEGMENT LOG:', {
        callSid: segmentData.call_sid,
        speaker: segmentData.speaker,
        text: segmentData.text.substring(0, 100) + (segmentData.text.length > 100 ? '...' : ''),
        confidence: segmentData.confidence,
        language: segmentData.language,
        vendor: segmentData.vendor,
        processingType: segmentData.processing_type || 'real_time'
      });

      const query = `
        INSERT INTO transcript_segments (
          transcript_id, call_sid, segment_type, speaker, text,
          start_time, end_time, confidence, language, vendor,
          processing_type, word_count, is_final
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        segmentData.transcript_id,
        segmentData.call_sid,
        segmentData.segment_type || 'speech',
        segmentData.speaker || 'customer',
        segmentData.text,
        segmentData.start_time || null,
        segmentData.end_time || null,
        segmentData.confidence || null,
        segmentData.language || 'bn-BD',
        segmentData.vendor || 'google',
        segmentData.processing_type || 'real_time',
        segmentData.word_count || segmentData.text.split(' ').length,
        segmentData.is_final !== undefined ? segmentData.is_final : true
      ];

      const [result] = await this.pool.execute(query, values);

      this.logger.info('✅ Transcript segment inserted:', {
        insertId: result.insertId,
        affectedRows: result.affectedRows,
        callSid: segmentData.call_sid
      });

      return { insertId: result.insertId, affectedRows: result.affectedRows };
    } catch (error) {
      this.logger.error('❌ Failed to insert transcript segment:', error);
      throw error;
    }
  }

  async insertTTSLog(callSid, text, language, voice, vendor) {
    try {
      // Ensure transcript exists
      const transcriptId = await this.insertTranscript(callSid);
      
      // Insert TTS segment
      const segmentData = {
        transcript_id: transcriptId,
        call_sid: callSid,
        segment_type: 'tts',
        speaker: 'agent',
        text: text,
        language: language || 'bn-IN',
        vendor: vendor || 'custom',
        processing_type: 'real_time',
        confidence: 1.0,
        is_final: true
      };
      
      const result = await this.insertTranscriptSegment(segmentData);
      
      this.logger.info('🔊 TTS logged:', {
        callSid,
        text: text.substring(0, 50) + (text.length > 50 ? '...' : ''),
        language,
        voice,
        vendor
      });
      
      return result;
    } catch (error) {
      this.logger.error('❌ Failed to log TTS:', {
        error: error.message,
        stack: error.stack,
        callSid,
        text: text.substring(0, 50) + (text.length > 50 ? '...' : '')
      });
      console.error('❌ TTS Error Details:', error);
      throw error;
    }
  }

  async insertSTTLog(callSid, transcript, confidence, language, vendor) {
    try {
      // Ensure transcript exists
      const transcriptId = await this.insertTranscript(callSid);
      
      // Insert STT segment
      const segmentData = {
        transcript_id: transcriptId,
        call_sid: callSid,
        segment_type: 'speech',
        speaker: 'customer',
        text: transcript,
        language: language || 'bn-BD',
        vendor: vendor || 'google',
        processing_type: 'real_time',
        confidence: confidence || null,
        is_final: true
      };
      
      const result = await this.insertTranscriptSegment(segmentData);
      
      this.logger.info('🎙️ STT logged:', {
        callSid,
        transcript: transcript.substring(0, 50) + (transcript.length > 50 ? '...' : ''),
        confidence,
        language,
        vendor
      });
      
      return result;
    } catch (error) {
      this.logger.error('❌ Failed to log STT:', error);
      throw error;
    }
  }

  async getTranscriptSegments(callSid) {
    try {
      const query = `
        SELECT
          id,
          segment_type,
          speaker,
          text,
          start_time,
          end_time,
          confidence,
          language,
          vendor,
          processing_type,
          word_count,
          is_final,
          created_at
        FROM transcript_segments
        WHERE call_sid = ?
        ORDER BY created_at ASC
      `;

      const [rows] = await this.pool.execute(query, [callSid]);

      this.logger.info(`📋 Retrieved ${rows.length} transcript segments for call ${callSid}`);

      return rows;
    } catch (error) {
      this.logger.error('❌ Failed to get transcript segments:', error);
      throw error;
    }
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.logger.info('🔌 Database connection pool closed');
    }
  }
}

module.exports = DatabaseManager;
