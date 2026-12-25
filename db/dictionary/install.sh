#!/bin/sh
set -eu

cd /tmp
tar -xzf /dictionary/hr_HR.tar.gz
sha256sum -c /dictionary/SHA256SUMS

# Search folds accents in queries too, so "cokolade" finds "cokolada".
mkdir -p /folded
for part in dic:dict aff:affix; do
    sed -e 's/č/c/g; s/ć/c/g; s/đ/d/g; s/š/s/g; s/Č/C/g; s/Ć/C/g; s/Đ/D/g; s/Š/S/g; s/ž/z/g; s/Ž/Z/g' \
        "hr_HR.${part%%:*}" > "/folded/hr_folded.${part#*:}"
done
cp README_hr_HR.txt /folded/hr_folded.README
mv /dictionary /folded/hr_HR
touch -d @0 /folded/hr_HR/* /folded/hr_HR /folded/hr_folded.* /folded
