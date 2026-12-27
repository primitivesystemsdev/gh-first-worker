import { parseJobInput, workerRuntimeError } from "../check-job-input.mjs";

export async function readSample() {
  const error = workerRuntimeError();
  if (error) {
    console.error(error);
    throw new Error();
  }
  if (process.stdin.isTTY) throw new Error();
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 262144) throw new Error();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  return { bytes, value: parseJobInput(bytes) };
}

// Match hosted.mjs. Send a fixed issue code alongside the digest, never the returned JSON.
export function trialIssue(answer) {
  if (answer === null) return "null-result";
  if (answer.artifactId) return "artifact-reference";
}

export function trialAdvice(issue) {
  if (issue === "null-result") {
    return "The saved answer is null. Return an explicit value such as { found: false } " +
      "in a separate worker (--name with an unused label). Compare a fresh sample.";
  }
  if (issue === "artifact-reference") {
    return "The SDK treats a top-level artifactId as a file reference. For an ordinary label, " +
      "use a field such as sourceId in a separate worker (--name with an unused label). Compare a fresh sample.";
  }
}
