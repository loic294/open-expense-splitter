FROM node:20-alpine

WORKDIR /app/client

ARG VITE_LOGIN_VARIANT=login
ENV VITE_LOGIN_VARIANT=${VITE_LOGIN_VARIANT}

COPY client/package*.json ./

RUN npm install --include=optional

COPY client/ .
COPY server/src/app/utils/themes.ts /app/server/src/app/utils/themes.ts
COPY server/src/app/utils/expenseSummary.ts /app/server/src/app/utils/expenseSummary.ts

EXPOSE 5173

CMD ["npm", "run", "dev"]
