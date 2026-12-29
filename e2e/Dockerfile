# The image and the package in package.json must be the same version.
FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /e2e
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY *.js ./
CMD ["npx", "playwright", "test"]
