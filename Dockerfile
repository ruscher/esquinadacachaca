# Local production preview: the same Vercel build output the platform runs,
# served by scripts/serve-build.mjs. Started through compose.yaml (profile "site").

FROM node:24-slim AS build
WORKDIR /app
RUN npm install --global pnpm@12.20.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Canonical URLs, order links and e-mail links are fixed at build time.
ARG SITE_URL=http://localhost
RUN SITE_URL="$SITE_URL" pnpm build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY --from=build /app/.vercel/output .vercel/output
COPY scripts/serve-build.mjs scripts/
USER node
EXPOSE 4321
CMD ["node", "scripts/serve-build.mjs", "4321"]
