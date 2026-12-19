# Backup sidecar: scheduled, encrypted copies of the database, photos and Dokploy config to R2.
# Same Postgres major as the db service, so pg_dump and the nightly scratch restore match it.
FROM postgres:17-alpine@sha256:3540c0362c809df084ffac0ae69fe794515f9de92692f02178bcdce0ef0302ac

# apk still installs the newest rclone, age and openssl inside each ~ range on every rebuild; the ranges stop a minor jump.
# Renovate cannot see supercronic, so bump its version and SHA1 together by hand.
ARG SUPERCRONIC_VERSION=v0.2.51
ARG SUPERCRONIC_SHA1SUM=1692066e350a88ff4d7d6474fe3c7a6c41ec5e89

RUN apk add --no-cache bash curl 'rclone~1.75' 'age~1.3' 'openssl~3.5' tar util-linux \
    && curl -fsSLo /usr/local/bin/supercronic \
       "https://github.com/aptible/supercronic/releases/download/${SUPERCRONIC_VERSION}/supercronic-linux-amd64" \
    && echo "${SUPERCRONIC_SHA1SUM}  /usr/local/bin/supercronic" | sha1sum -c - \
    && chmod 755 /usr/local/bin/supercronic

# The nightly scratch restore recreates the search dictionary, which needs its files: the same pinned files and folding
# as db/Dockerfile, kept in step with it.
ARG DICTIONARIES=https://raw.githubusercontent.com/LibreOffice/dictionaries/6c85a19c887b6147ec7d3a600b51cb2a44284fa2/hr_HR

RUN cd /tmp \
    && wget -q "$DICTIONARIES/hr_HR.dic" "$DICTIONARIES/hr_HR.aff" \
    && printf '%s  %s\n' \
        9c517653968a69389ee240b658b12c9db3ea00ce5415086ab76ade5a725e469d hr_HR.dic \
        b33461b41ec30851f901af70dc44a2be6d3ad90196ff2d5b01e60695d8182465 hr_HR.aff | sha256sum -c - \
    && for part in dic:dict aff:affix; do \
        sed -e 's/č/c/g; s/ć/c/g; s/đ/d/g; s/š/s/g; s/ž/z/g; s/Č/C/g; s/Ć/C/g; s/Đ/D/g; s/Š/S/g; s/Ž/Z/g' \
            "hr_HR.${part%%:*}" > "/usr/local/share/postgresql/tsearch_data/hr_folded.${part#*:}"; \
    done \
    && rm hr_HR.dic hr_HR.aff

COPY bin/ /usr/local/bin/
COPY crontab /etc/backup/crontab

# Root only to read the Dokploy config (root-owned SSH keys); the scratch restore drops to postgres.
ENTRYPOINT ["/usr/local/bin/backup-entrypoint"]
CMD ["supercronic", "-passthrough-logs", "/etc/backup/crontab"]
