# Keep the database and restore images on the same Croatian dictionary (docs/SEARCH.md).
FROM postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325 AS base

FROM base AS dictionary
COPY dictionary/ /dictionary/
RUN sh /dictionary/install.sh

FROM base
COPY --from=dictionary /folded/ /usr/local/share/postgresql/tsearch_data/
