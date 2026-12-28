/** Inside the build's static folder, so the Docker image, the cache headers and a plain 404 come along on their own. */
export const COPIES_FOLDER = "br";

/** Every file of these folders and types has a copy, because the rules below never check that one exists. */
export const COPIED_FOLDERS = ["chunks", "media"];
export const COPIED_FILE = /^[^/]+\.(?:js|mjs|css)$/;

const FROM_A_COPY = {
  source: `/_next/static/:folder(${COPIED_FOLDERS.join("|")})/:file([^/]+\\.(?:js|mjs|css))`,
  has: [
    { type: "header" as const, key: "accept-encoding", value: ".*\\bbr\\b.*" },
  ],
};

export const COPY_REWRITE = {
  ...FROM_A_COPY,
  destination: `/_next/static/${COPIES_FOLDER}/:folder/:file`,
};

export const COPY_HEADERS = {
  ...FROM_A_COPY,
  headers: [{ key: "Content-Encoding", value: "br" }],
};
