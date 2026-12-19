import { NextRequest } from "next/server";

export const runtime = "nodejs";

// Same-origin proxy so desktop Kokoro can load when the browser is blocked
// from fetching Hugging Face directly, and so COEP never depends on HF CORS.
export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!path.length || path.some((part) => part === ".." || part.includes("\\"))) {
    return new Response("Bad model path.", { status: 400 });
  }

  const upstreamUrl = `https://huggingface.co/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const upstream = await fetch(upstreamUrl, {
    redirect: "follow",
    headers: { Accept: request.headers.get("accept") || "*/*" },
  });

  const headers = new Headers();
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Content-Type", upstream.headers.get("content-type") || "application/octet-stream");
  // Forward length only when the body was not decoded. A compressed length
  // would truncate the model; a missing length makes the browser copy the
  // download buffer over and over.
  const length = upstream.headers.get("content-length");
  if (length && !upstream.headers.get("content-encoding")) {
    headers.set("Content-Length", length);
  }
  headers.set("Cache-Control", "public, max-age=31536000, immutable");

  return new Response(upstream.body, { status: upstream.status, headers });
}
