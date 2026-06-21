# order-service container image.
FROM node:20-alpine
WORKDIR /app

COPY package.json ./
COPY src ./src

# In a real deployment, USER_SERVICE_URL would point at user-service's cluster DNS
# name rather than localhost. Override at runtime with -e USER_SERVICE_URL=...
EXPOSE 8082
CMD ["node", "src/index.js"]
