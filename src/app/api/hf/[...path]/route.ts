import { NextRequest } from "next/server";

export const runtime = "nodejs";

const ALLOWED_PREFIXES = ["onnx-community/Kokoro-82M-v1.0-ONNX/"];

// Same-origin proxy so desktop Kokoro can load when the browser is blocked
// from fetching Hugging Face directly, and so COEP never depends on HF CORS.
export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!allowedModelPath(path) || !allowedSearch(request.nextUrl.search)) {
    return new Response("Bad model path.", { status: 400 });
  }

  const upstreamUrl = `https://huggingface.co/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const upstream = await fetch(upstreamUrl, {
    redirect: "follow",
    // Ask for the raw bytes so Content-Length matches the body we stream.
    headers: { Accept: request.headers.get("accept") || "*/*", "Accept-Encoding": "identity" },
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

function allowedModelPath(path: string[]) {
  if (!path.length || path.some((part) => !part || part === "." || part === ".." || part.includes("\\") || part.includes("/"))) {
    return false;
  }
  const joined = path.join("/");
  return ALLOWED_PREFIXES.some((prefix) => joined.startsWith(prefix));
}

function allowedSearch(search: string) {
  if (!search) return true;
  return /^\?(download=(true|false)|raw=true)$/.test(search);
}
