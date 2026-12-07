import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// Serves local files with HTTP range requests, as api.cijene.dev serves its archives.
export async function serveFiles(files: Record<string, string>) {
  const server: Server = createServer(async (request, response) => {
    const path = files[request.url ?? ""];
    const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? "");

    if (!path || !range) {
      response.writeHead(path ? 200 : 404).end();
      return;
    }

    const body = await readFile(path);
    const start = Number(range[1]);
    const end = Math.min(Number(range[2]), body.length - 1);

    response
      .writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${body.length}`,
      })
      .end(body.subarray(start, end + 1));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const { port } = server.address() as AddressInfo;

  return {
    url: (name: string) => `http://127.0.0.1:${port}${name}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
