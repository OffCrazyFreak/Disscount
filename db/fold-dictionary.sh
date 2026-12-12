#!/bin/sh
# Lower-case Croatian letters without diacritics, as SearchFolding and the worker fold product names.
sed -e 's/č/c/g; s/ć/c/g; s/đ/d/g; s/š/s/g; s/ž/z/g; s/Č/C/g; s/Ć/C/g; s/Đ/D/g; s/Š/S/g; s/Ž/Z/g' "$1"
