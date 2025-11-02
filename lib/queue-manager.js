const Queue = require('bull');
const DatabaseManager = require('./database');

class QueueManager {
  constructor(logger) {
    this.logger = logger;
    this.dbManager = new DatabaseManager(logger);
    
    // Initialize Redis connection for Bull Queue
    const redisConfig = {
      host: process.env.REDIS_HOST || '172.10.0.3',
      port: process.env.REDIS_PORT || 6379,
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 100,
      enableReadyCheck: false,
      maxRetriesPerRequest: null,
    };

    // Create transcript logging queue
    this.transcriptQueue = new Queue('transcript-logging', {
      redis: redisConfig,
      defaultJobOptions: {
        removeOnComplete: 100, // Keep last 100 completed jobs
        removeOnFail: 50,      // Keep last 50 failed jobs
        attempts: 3,           // Retry failed jobs 3 times
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      },
    });

    this.initialized = false;
  }

  async initialize() {
    try {
      // Initialize database manager
      const dbSuccess = await this.dbManager.initialize();
      if (!dbSuccess) {
        this.logger.warn('⚠️ Database manager failed to initialize - transcript logging will be disabled');
        return false;
      }

      // Set up queue processors
      this.setupQueueProcessors();

      // Test Redis connection
      await this.transcriptQueue.isReady();
      
      this.initialized = true;
      this.logger.info('✅ Queue Manager initialized successfully');
      return true;
    } catch (error) {
      this.logger.error('❌ Failed to initialize Queue Manager:', error);
      return false;
    }
  }

  setupQueueProcessors() {
    // Process TTS logging jobs
    this.transcriptQueue.process('tts-log', 5, async (job) => {
      const { callSid, text, language, voice, vendor } = job.data;
      
      try {
        await this.dbManager.insertTTSLog(callSid, text, language, voice, vendor);
        this.logger.debug('✅ TTS logged via queue:', { callSid, textLength: text.length });
        return { success: true, callSid };
      } catch (error) {
        this.logger.error('❌ Failed to process TTS log job:', error);
        throw error; // This will mark the job as failed and trigger retry
      }
    });

    // Process STT logging jobs
    this.transcriptQueue.process('stt-log', 5, async (job) => {
      const { callSid, transcript, confidence, language, vendor } = job.data;
      
      try {
        await this.dbManager.insertSTTLog(callSid, transcript, confidence, language, vendor);
        this.logger.debug('✅ STT logged via queue:', { callSid, transcript: transcript.substring(0, 50) });
        return { success: true, callSid };
      } catch (error) {
        this.logger.error('❌ Failed to process STT log job:', error);
        throw error; // This will mark the job as failed and trigger retry
      }
    });

    // Set up event listeners for monitoring
    this.transcriptQueue.on('completed', (job, result) => {
      this.logger.debug(`🎯 Queue job completed: ${job.id} (${job.name})`);
    });

    this.transcriptQueue.on('failed', (job, err) => {
      this.logger.error(`❌ Queue job failed: ${job.id} (${job.name})`, err);
    });

    this.transcriptQueue.on('stalled', (job) => {
      this.logger.warn(`⚠️ Queue job stalled: ${job.id} (${job.name})`);
    });
  }

  // Queue TTS logging (non-blocking)
  async queueTTSLog(callSid, text, language, voice, vendor) {
    if (!this.initialized) {
      this.logger.warn('⚠️ Queue not initialized, skipping TTS log');
      return false;
    }

    try {
      const job = await this.transcriptQueue.add('tts-log', {
        callSid,
        text,
        language,
        voice,
        vendor,
        timestamp: new Date().toISOString()
      }, {
        priority: 10, // Higher priority for TTS (system responses)
      });

      this.logger.debug('📤 TTS log queued:', { jobId: job.id, callSid });
      return true;
    } catch (error) {
      this.logger.error('❌ Failed to queue TTS log:', error);
      return false;
    }
  }

  // Queue STT logging (non-blocking)
  async queueSTTLog(callSid, transcript, confidence, language, vendor) {
    if (!this.initialized) {
      this.logger.warn('⚠️ Queue not initialized, skipping STT log');
      return false;
    }

    try {
      const job = await this.transcriptQueue.add('stt-log', {
        callSid,
        transcript,
        confidence,
        language,
        vendor,
        timestamp: new Date().toISOString()
      }, {
        priority: 5, // Normal priority for STT (customer speech)
      });

      this.logger.debug('📤 STT log queued:', { jobId: job.id, callSid });
      return true;
    } catch (error) {
      this.logger.error('❌ Failed to queue STT log:', error);
      return false;
    }
  }

  // Get queue statistics
  async getQueueStats() {
    if (!this.initialized) {
      return { error: 'Queue not initialized' };
    }

    try {
      const waiting = await this.transcriptQueue.getWaiting();
      const active = await this.transcriptQueue.getActive();
      const completed = await this.transcriptQueue.getCompleted();
      const failed = await this.transcriptQueue.getFailed();

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        total: waiting.length + active.length + completed.length + failed.length
      };
    } catch (error) {
      this.logger.error('❌ Failed to get queue stats:', error);
      return { error: error.message };
    }
  }

  // Graceful shutdown
  async shutdown() {
    if (this.transcriptQueue) {
      await this.transcriptQueue.close();
      this.logger.info('🔄 Queue Manager shut down gracefully');
    }
  }
}

module.exports = QueueManager;
