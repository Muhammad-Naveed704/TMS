import "server-only";

/** Sends a stored file (PDF / photo) as a download. */
export function fileResponse(file: { file_name: string; mime_type: string; file_data: Buffer }) {
  return new Response(new Uint8Array(file.file_data), {
    headers: {
      "Content-Type": file.mime_type,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      "Content-Length": String(file.file_data.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
