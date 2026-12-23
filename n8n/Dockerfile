# n8n with Counterhand's workflows inside, so it runs the same on a laptop and on a server.
FROM n8nio/n8n:2.50.18
COPY --chown=node:node workflows /workflows
COPY --chown=node:node start.sh /start.sh
ENTRYPOINT ["/bin/sh", "/start.sh"]
