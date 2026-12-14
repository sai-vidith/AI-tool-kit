# The deploy runner as a container, so it starts with Docker and restarts by itself.
#   docker build -t aitk-runner -f runner/Dockerfile runner
#   docker network create aitk-net ; docker volume create aitk-sites
#   docker run -d --name aitk-runner --restart unless-stopped \
#     -e TOOLKIT_URL=https://ai-business-toolkit.onrender.com -e RUNNER_TOKEN=aitk_rn_... \
#     -v /var/run/docker.sock:/var/run/docker.sock -v aitk-sites:/sites --network aitk-net aitk-runner
FROM node:22-alpine
RUN apk add --no-cache docker-cli ca-certificates curl \
 && ARCH=$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/') \
 && curl -fsSL -o /usr/local/bin/cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$ARCH \
 && chmod +x /usr/local/bin/cloudflared
WORKDIR /app
COPY agent.js .
ENV RUNNER_NETWORK=aitk-net RUNNER_VOLUME=aitk-sites RUNNER_WORK=/sites MAX_SITES=4
CMD ["node", "agent.js"]
