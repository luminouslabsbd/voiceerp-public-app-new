# Multi-stage build for Jambonz Public Apps
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production --silent

# Production stage
FROM node:18-alpine AS production

# Install curl for health checks
RUN apk add --no-cache curl

WORKDIR /opt/app

# Copy package files
COPY package*.json ./

# Install production dependencies
RUN npm ci --only=production --silent && \
    npm cache clean --force

# Copy application code
COPY . .

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S jambonz -u 1001

# Change ownership
RUN chown -R jambonz:nodejs /opt/app

USER jambonz

# Expose port
EXPOSE 3010

# Environment variables
ENV NODE_ENV=production
ENV HTTP_PORT=3010
ENV LOGLEVEL=info

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:${HTTP_PORT:-3010}/health || exit 1

# Start the application
CMD ["npm", "start"]
