# Postgres with a Croatian dictionary for product search (price platform plan, step 5 D; docs/SEARCH.md). Every compose
# file builds it, so the database, the tests and the backup (backup/Dockerfile, kept in step) share one dictionary.
FROM postgres:17-alpine@sha256:3540c0362c809df084ffac0ae69fe794515f9de92692f02178bcdce0ef0302ac

# LibreOffice's hr_HR Hunspell dictionary (GPL 2.0, LGPL 2.1 or MPL 1.1), pinned to a commit and checked by hash.
ARG DICTIONARIES=https://raw.githubusercontent.com/LibreOffice/dictionaries/6c85a19c887b6147ec7d3a600b51cb2a44284fa2/hr_HR

# Search folds diacritics on both sides, so the dictionary is folded the same way: "cokolade" finds its lemma "cokolada".
# Written straight into its folder with fixed times, so a build without cache gives the same layer and the database
# is not restarted by a deploy.
RUN cd /usr/local/share/postgresql/tsearch_data \
    && wget -q "$DICTIONARIES/hr_HR.dic" "$DICTIONARIES/hr_HR.aff" "$DICTIONARIES/README_hr_HR.txt" \
    && printf '%s  %s\n' \
        9c517653968a69389ee240b658b12c9db3ea00ce5415086ab76ade5a725e469d hr_HR.dic \
        b33461b41ec30851f901af70dc44a2be6d3ad90196ff2d5b01e60695d8182465 hr_HR.aff | sha256sum -c - \
    && for part in dic:dict aff:affix; do \
        sed -e 's/č/c/g; s/ć/c/g; s/đ/d/g; s/š/s/g; s/Č/C/g; s/Ć/C/g; s/Đ/D/g; s/Š/S/g; s/ž/z/g; s/Ž/Z/g' \
            "hr_HR.${part%%:*}" > "hr_folded.${part#*:}"; \
    done \
    && mv README_hr_HR.txt hr_folded.README \
    && rm hr_HR.dic hr_HR.aff \
    && touch -d @0 hr_folded.dict hr_folded.affix hr_folded.README .
