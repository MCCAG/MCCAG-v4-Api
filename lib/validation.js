export class ApiError extends Error {
  constructor(message, status = 400, retryAfter) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}
export function check(ok, field) {
  if (!ok) throw new ApiError('Invalid ' + field)
}

export async function bounded(stream, max) {
  const chunks = []
  let n = 0
  for await (const chunk of stream) {
    n += chunk.length
    if (n > max) throw new ApiError('Payload too large', 413)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
