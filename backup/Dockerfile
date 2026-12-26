# Backup sidecar: scheduled, encrypted copies of the database, photos and Dokploy config to R2.
# Same Postgres major as the db service, so pg_dump and the nightly scratch restore match it.
FROM postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325 AS base

FROM base AS dictionary
COPY db/dictionary/ /dictionary/
RUN sh /dictionary/install.sh

FROM base

# apk still installs the newest rclone, age and openssl inside each ~ range on every rebuild; the ranges stop a minor jump.
# Renovate cannot see supercronic, so bump its version and SHA1 together by hand.
ARG SUPERCRONIC_VERSION=v0.2.51
ARG SUPERCRONIC_SHA1SUM=1692066e350a88ff4d7d6474fe3c7a6c41ec5e89

RUN apk add --no-cache bash curl 'rclone~1.76' 'age~1.4' 'openssl~3.5' tar util-linux \
    && curl -fsSLo /usr/local/bin/supercronic \
       "https://github.com/aptible/supercronic/releases/download/${SUPERCRONIC_VERSION}/supercronic-linux-amd64" \
    && echo "${SUPERCRONIC_SHA1SUM}  /usr/local/bin/supercronic" | sha1sum -c - \
    && chmod 755 /usr/local/bin/supercronic

# The nightly restore needs the same search files as the database.
COPY --from=dictionary /folded/ /usr/local/share/postgresql/tsearch_data/

COPY backup/bin/ /usr/local/bin/
COPY backup/crontab /etc/backup/crontab

# Root only to read the Dokploy config (root-owned SSH keys); the scratch restore drops to postgres.
ENTRYPOINT ["/usr/local/bin/backup-entrypoint"]
CMD ["supercronic", "-passthrough-logs", "/etc/backup/crontab"]
