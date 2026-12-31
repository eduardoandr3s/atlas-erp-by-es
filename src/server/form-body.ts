// Lectura acotada de formularios, sin dependencias de Next.js para poder probarla con node:test (SR-D-09).

// Devuelve los campos, o null si el tipo de contenido no es el de un formulario simple o el cuerpo supera el límite.
// Content-Length es una declaración del cliente: evita leer, pero el límite se aplica también a lo leído.
export async function readUrlEncodedForm(request: Request, maxBytes: number): Promise<URLSearchParams | null> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") return null;
  const declared = request.headers.get("content-length");
  if (declared !== null && !(Number(declared) <= maxBytes)) return null;
  if (!request.body) return new URLSearchParams();

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > maxBytes) return null;
      chunks.push(chunk);
    }
  } catch {
    return null;
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}
