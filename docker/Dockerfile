FROM node:18-alpine
WORKDIR /app

# Copy everything and let the container entrypoint run `npm install` so the image build
# does not fail due to environment-specific package issues.
COPY . .

RUN chmod +x ./docker/entrypoint.sh || true

ENV RPC_URL=http://blockchain:8545

CMD ["sh", "./docker/entrypoint.sh"]
