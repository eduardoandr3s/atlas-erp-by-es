# Imagen oficial de Node 24.22.1 con npm 11.19.1 sobre Debian 13, fijada por el digest de su índice multiplataforma.
# La referencia se repite literal en cada etapa para que ningún argumento de compilación pueda sustituirla.
# Al actualizarla, cambiar ambas líneas junto con .nvmrc y packageManager.

FROM node:24.22.1-trixie-slim@sha256:89c5244bc22a9bc3287d89ebc7e49b9cb5bb84cd40e6175ac3421d5a9f68b95a AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    npm_config_fund=false \
    npm_config_update_notifier=false
COPY package.json package-lock.json ./
# Ninguna entrada del bloqueo declara scripts de instalación. --ignore-scripts impide ejecutarlos si apareciera alguno.
RUN npm ci --ignore-scripts --no-audit --prefer-online --registry=https://registry.npmjs.org/
COPY next.config.ts postcss.config.mjs tsconfig.json ./
COPY src ./src
RUN npm run build && rm -rf .next/cache

FROM node:24.22.1-trixie-slim@sha256:89c5244bc22a9bc3287d89ebc7e49b9cb5bb84cd40e6175ac3421d5a9f68b95a AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    npm_config_fund=false \
    npm_config_update_notifier=false
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --prefer-online --registry=https://registry.npmjs.org/ \
    && npm cache clean --force
# Los archivos copiados pertenecen a root. El proceso, sin privilegios, no puede modificarlos.
COPY --from=build /app/.next ./.next
COPY next.config.ts ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Dentro del contenedor escucha en todas sus interfaces para que Docker pueda reenviar el puerto. compose.yaml lo publica solo en 127.0.0.1.
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
