FROM node:26.7.0-trixie-slim@sha256:4ebb5ace66f15a24c14c492e01a8beeed4fddf970a856109f5126e703e5fe503 AS dependencies
WORKDIR /srv/chuggy
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:26.7.0-trixie@sha256:40fd8249a701dab7431d15074ac4cf4f1c18eecd713807599cd76a7a6caad48b AS certificates

FROM node:26.7.0-trixie-slim@sha256:4ebb5ace66f15a24c14c492e01a8beeed4fddf970a856109f5126e703e5fe503

ENV NODE_ENV=production \
	CHUG_API_HOST=0.0.0.0

COPY --from=certificates /etc/ssl/certs/ca-certificates.crt /tmp/seed-ca-certificates.crt
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' \
		/etc/apt/sources.list.d/debian.sources \
	&& apt-get -o Acquire::https::CAInfo=/tmp/seed-ca-certificates.crt update \
	&& apt-get -o Acquire::https::CAInfo=/tmp/seed-ca-certificates.crt \
		install -y --no-install-recommends git ca-certificates \
	&& rm -rf /var/lib/apt/lists/* /tmp/seed-ca-certificates.crt

WORKDIR /srv/chuggy
COPY --from=dependencies /srv/chuggy/node_modules ./node_modules
COPY package.json ./
COPY src ./src

USER 1000:1000
EXPOSE 3000

CMD ["node", "--experimental-strip-types", "src/roots/nativeHttp.ts"]
