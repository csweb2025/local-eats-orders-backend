FROM node:20-alpine

WORKDIR /usr/src/app

COPY package.json package-lock.json* ./

RUN npm install --production

COPY . .

ENV PORT=5001

EXPOSE 5001

CMD ["npm", "start"]
