# ── Build Stage ───────────────────────────────────────────────────────────────
FROM node:20-alpine as builder

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* yarn.lock* ./

# Install dependencies
RUN npm ci || npm install

# Copy source code
COPY . .

# Build the extension
RUN npm run build

# ── Runtime Stage ─────────────────────────────────────────────────────────────
FROM node:20-alpine

WORKDIR /app

# Install only production dependencies
COPY package.json package-lock.json* yarn.lock* ./
RUN npm ci --only=production || npm install --production

# Copy built files from builder
COPY --from=builder /app/dist ./dist

# Create a non-root user for security
RUN addgroup -g 1000 appuser && adduser -D -u 1000 -G appuser appuser
USER appuser

# Expose port (serves built files via HTTP if needed)
EXPOSE 3000

# Default command - serves the dist files
CMD ["npx", "http-server", "dist", "-p", "3000", "-c-1"]
