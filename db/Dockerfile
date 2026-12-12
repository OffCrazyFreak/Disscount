# Postgres with a Croatian dictionary for product search (price platform plan, step 5 D; docs/SEARCH.md). Every compose
# file builds it, so the database, the backup's scratch restore and the tests share one dictionary.
FROM postgres:17-alpine@sha256:3540c0362c809df084ffac0ae69fe794515f9de92692f02178bcdce0ef0302ac

# LibreOffice's hr_HR Hunspell dictionary (GPL 2.0, LGPL 2.1 or MPL 1.1), pinned to a commit and checked by hash.
ARG DICTIONARIES=https://raw.githubusercontent.com/LibreOffice/dictionaries/6c85a19c887b6147ec7d3a600b51cb2a44284fa2/hr_HR

COPY fold-dictionary.sh /tmp/fold-dictionary.sh

# Search folds diacritics on both sides, so the dictionary is folded the same way: "cokolade" finds its lemma "cokolada".
RUN cd /tmp \
    && wget -q "$DICTIONARIES/hr_HR.dic" "$DICTIONARIES/hr_HR.aff" "$DICTIONARIES/README_hr_HR.txt" \
    && printf '%s  %s\n' \
        9c517653968a69389ee240b658b12c9db3ea00ce5415086ab76ade5a725e469d hr_HR.dic \
        b33461b41ec30851f901af70dc44a2be6d3ad90196ff2d5b01e60695d8182465 hr_HR.aff | sha256sum -c - \
    && sh fold-dictionary.sh hr_HR.dic > /usr/local/share/postgresql/tsearch_data/hr_folded.dict \
    && sh fold-dictionary.sh hr_HR.aff > /usr/local/share/postgresql/tsearch_data/hr_folded.affix \
    && mv README_hr_HR.txt /usr/local/share/postgresql/tsearch_data/hr_folded.README \
    && rm hr_HR.dic hr_HR.aff fold-dictionary.sh
