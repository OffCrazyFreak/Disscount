type Fields = Record<string, unknown>;

function write(
  level: "info" | "warn" | "error",
  message: string,
  fields: Fields,
) {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    message,
    ...fields,
  });

  if (level === "info") {
    console.log(line);
  } else {
    console.error(line);
  }
}

function info(message: string, fields: Fields = {}) {
  write("info", message, fields);
}

function warn(message: string, fields: Fields = {}) {
  write("warn", message, fields);
}

function error(message: string, fields: Fields = {}) {
  write("error", message, fields);
}

export const log = { info, warn, error };
