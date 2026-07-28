import { cp, mkdir, writeFile } from "node:fs/promises";

await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai", { recursive: true });

await writeFile(
  "dist/server/index.js",
  `export default {
  async fetch(request, env) {
    if (!env.ASSETS) {
      return new Response("Lunar Launch assets are unavailable.", { status: 503 });
    }

    const direct = await env.ASSETS.fetch(request);
    if (direct.status !== 404 || new URL(request.url).pathname.includes(".")) {
      return direct;
    }

    const fallbackUrl = new URL(request.url);
    fallbackUrl.pathname = "/";
    return env.ASSETS.fetch(new Request(fallbackUrl, request));
  }
};
`,
  "utf8"
);

await cp(".openai/hosting.json", "dist/.openai/hosting.json");
