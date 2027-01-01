# Stage 1: Base image
FROM node:22-alpine AS base

# Install libc6-compat for some Native Modules
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Stage 2: Dependencies
FROM base AS deps
COPY package.json package-lock.json* ./
# Copy Prisma schema early to cache Prisma Client generation if schema hasn't changed
COPY prisma ./prisma/
COPY prisma.config.ts ./prisma.config.ts
RUN npm ci --legacy-peer-deps

# Stage 3: Builder
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# npx prisma generate is usually fast, but we'll run it explicitly here 
# just to be sure the dist build has access to it.
RUN npx prisma generate
RUN npm run build

# Install only runtime dependencies for the production image.
FROM base AS production-deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma/
COPY prisma.config.ts ./prisma.config.ts
RUN npm ci --omit=dev --legacy-peer-deps
RUN npx prisma generate
# Fail the image build if Prisma Client was generated without application enums.
RUN node -e "const { UserRole } = require('@prisma/client'); if (!UserRole || UserRole.BUYER !== 'BUYER') throw new Error('Generated Prisma Client is missing UserRole; verify prisma.config.ts and the modular schema.');"

# Stage 4: Development (HMR / Watch Mode)
FROM deps AS dev
ENV NODE_ENV=development
WORKDIR /app

# In development, we mount the host volume, so we don't need to COPY . .
# but doing it here ensures the image is still usable independently.
COPY . .

# Ensure prisma client is up-to-date and run dev server
EXPOSE 4000
ENV PORT=4000
ENV HOST=0.0.0.0

# Using npm run start:dev for NestJS watch mode
# Using npx prisma migrate dev with auto-naming for smooth Docker dev workflow
CMD ["sh", "-c", "npx prisma migrate dev --name sync_schema --skip-seed && npm run start:dev"]

# Stage 5: Runner (Production). Keep this last so it is the default build target.
FROM base AS runner
ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nestjs
RUN adduser --system --uid 1001 nestjs

COPY --from=builder /app/dist ./dist
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/start.sh ./start.sh

RUN chmod +x ./start.sh && chown -R nestjs:nestjs /app

USER nestjs

EXPOSE 4000
ENV PORT=4000
ENV HOST=0.0.0.0

CMD ["./start.sh"]